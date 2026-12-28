"""Train PhysNet — SCAMPS pretrain + UBFC-1 LOSO / train-all (scarce-data path)."""

from __future__ import annotations

import argparse
import json
import random
import subprocess
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import numpy as np
import torch
import yaml
from torch.utils.data import DataLoader

from facehealth.deep_learning.losses import HybridRppgLoss
from facehealth.deep_learning.physnet_model import PhysNet, build_physnet
from facehealth.deep_learning.processed_dataset import (
    ProcessedRppgDataset,
    augment_rppg_batch,
    list_npz,
    loso_split,
)
from facehealth.deep_learning.synthetic_dataset import SyntheticRppgDataset
from facehealth.utils.logger import get_logger, setup_logging

log = get_logger("facehealth.train_physnet")
ROOT = Path(__file__).resolve().parents[3]
DEFAULT_CFG = ROOT / "configs" / "physnet_config.yaml"


def _seed_everything(seed: int = 42) -> None:
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)
    torch.cuda.manual_seed_all(seed)
    torch.backends.cudnn.deterministic = True
    torch.backends.cudnn.benchmark = False


def _load_cfg(path: Path) -> dict[str, Any]:
    with path.open(encoding="utf-8") as f:
        cfg: dict[str, Any] = yaml.safe_load(f)
        return cfg


def _device(name: str) -> torch.device:
    if name == "cuda" and torch.cuda.is_available():
        return torch.device("cuda")
    if name == "auto":
        return torch.device("cuda" if torch.cuda.is_available() else "cpu")
    return torch.device("cpu")


def _git_sha() -> str:
    try:
        return (
            subprocess.check_output(["git", "rev-parse", "--short", "HEAD"], cwd=ROOT)
            .decode()
            .strip()
        )
    except Exception:
        return "unknown"


def hr_from_bvp(bvp: np.ndarray, fs: float = 30.0, n_fft: int = 8192) -> float | None:
    """Hann + zero-pad FFT + parabolic peak (< ~0.2 BPM bin error)."""
    x = np.asarray(bvp, dtype=np.float64)
    if x.size < 32:
        return None
    x = x - np.mean(x)
    std = float(np.std(x))
    if std < 1e-8:
        return None
    x = (x / std) * np.hanning(x.size)
    spec = np.abs(np.fft.rfft(x, n=n_fft)) ** 2
    freqs = np.fft.rfftfreq(n_fft, d=1.0 / fs)
    mask = (freqs >= 0.70) & (freqs <= 3.00)
    if not np.any(mask):
        return None
    band_spec = spec[mask]
    band_freqs = freqs[mask]
    k = int(np.argmax(band_spec))
    if 0 < k < len(band_spec) - 1:
        y0, y1, y2 = np.log(band_spec[k - 1 : k + 2] + 1e-12)
        denom = y0 - 2.0 * y1 + y2
        delta = 0.5 * (y0 - y2) / denom if abs(denom) > 1e-12 else 0.0
        df = band_freqs[1] - band_freqs[0]
        peak = float(band_freqs[k]) + delta * df
    else:
        peak = float(band_freqs[k])
    return float(60.0 * peak)


@torch.no_grad()
def evaluate(
    model: PhysNet,
    loader: DataLoader,
    device: torch.device,
    fs: float = 30.0,
) -> dict[str, float]:
    model.eval()
    errs: list[float] = []
    pearsons: list[float] = []
    for video, bvp in loader:
        pred = model(video.to(device)).float().cpu().numpy()
        gt = bvp.float().numpy()
        for i in range(pred.shape[0]):
            pe, ge = hr_from_bvp(pred[i], fs=fs), hr_from_bvp(gt[i], fs=fs)
            if pe is None or ge is None:
                continue
            errs.append(abs(pe - ge))
            p_std, g_std = float(np.std(pred[i])), float(np.std(gt[i]))
            if p_std > 1e-8 and g_std > 1e-8:
                r = float(np.corrcoef(pred[i], gt[i])[0, 1])
                if not np.isnan(r):
                    pearsons.append(r)
    if not errs:
        return {"mae": 999.0, "rmse": 999.0, "pearson": 0.0, "acc_3bpm": 0.0, "acc_5bpm": 0.0}
    err = np.asarray(errs, dtype=np.float64)
    return {
        "mae": float(err.mean()),
        "rmse": float(np.sqrt((err**2).mean())),
        "pearson": float(np.mean(pearsons)) if pearsons else 0.0,
        "acc_3bpm": float(np.mean(err <= 3.0) * 100.0),
        "acc_5bpm": float(np.mean(err <= 5.0) * 100.0),
    }


def _write_profile(cfg: dict[str, Any], ckpt: Path, metrics: dict[str, float]) -> Path:
    out: Path = ROOT / cfg["profile_out"]
    out.parent.mkdir(parents=True, exist_ok=True)
    profile = {
        "arch": "PhysNetV2",
        "frames": cfg["frames"],
        "height": cfg["height"],
        "width": cfg["width"],
        "base_channels": int(cfg.get("base_channels", 32)),
        "gated_tcn": bool(cfg.get("gated_tcn", True)),
        "motion_stem": bool(cfg.get("motion_stem", True)),
        "checkpoint": str(ckpt.as_posix()),
        "mae_val": round(metrics["mae"], 3),
        "rmse_val": round(metrics["rmse"], 3),
        "pearson_val": round(metrics["pearson"], 4),
        "acc_3bpm_pct": round(metrics["acc_3bpm"], 2),
        "acc_5bpm_pct": round(metrics["acc_5bpm"], 2),
        "device": str(_device(cfg.get("device", "auto"))),
        "dataset": "ubfc_dataset1_scamps",
        "intended_use": "wellness_prototype",
        "git_sha": _git_sha(),
        "created_at": datetime.now(UTC).isoformat(),
    }
    with out.open("w", encoding="utf-8") as f:
        yaml.safe_dump(profile, f, sort_keys=False)
    return out


def _make_loaders(
    train_paths: list[Path],
    val_paths: list[Path],
    cfg: dict[str, Any],
    device: torch.device,
) -> tuple[DataLoader, DataLoader]:
    frames = int(cfg["frames"])
    stride = int(cfg.get("stride", 16))
    max_frames = int(cfg.get("max_frames_per_clip", 2000))
    bs = int(cfg["batch_size"])
    train_ds = ProcessedRppgDataset(
        train_paths, frames=frames, stride=stride, max_frames=max_frames
    )
    val_ds = ProcessedRppgDataset(
        val_paths or train_paths,
        frames=frames,
        stride=max(stride, 32),
        max_frames=max_frames,
    )
    if len(train_ds) == 0:
        raise SystemExit("No training windows — run scripts/prepare_rppg_tensors.py first")
    train_loader = DataLoader(
        train_ds,
        batch_size=bs,
        shuffle=True,
        num_workers=0,
        pin_memory=device.type == "cuda",
        drop_last=len(train_ds) > bs,
    )
    val_loader = DataLoader(
        val_ds if len(val_ds) else train_ds,
        batch_size=bs,
        shuffle=False,
        num_workers=0,
        pin_memory=device.type == "cuda",
    )
    return train_loader, val_loader


def _run_epochs(
    *,
    model: PhysNet,
    loader: DataLoader,
    val_loader: DataLoader,
    cfg: dict[str, Any],
    device: torch.device,
    n_epochs: int,
    out: Path,
    split_info: dict[str, Any],
    use_aug: bool,
    early_stop: bool,
) -> tuple[Path, dict[str, float]]:
    lr = float(cfg.get("lr", 3e-4))
    weight_decay = float(cfg.get("weight_decay", 1e-2))
    grad_clip = float(cfg.get("grad_clip", 1.0))
    accum = max(1, int(cfg.get("grad_accum", 1)))
    amp = bool(cfg.get("amp", True)) and device.type == "cuda"
    fs = float(cfg.get("fps", 30.0))
    frames = int(cfg["frames"])

    opt = torch.optim.AdamW(model.parameters(), lr=lr, weight_decay=weight_decay)
    loss_fn = HybridRppgLoss(
        fs=fs,
        alpha=float(cfg.get("freq_loss_weight", 0.5)),
        harmonic=float(cfg.get("harmonic_loss_weight", 0.15)),
    )
    scaler = torch.amp.GradScaler("cuda", enabled=amp)
    warmup = min(3, max(1, n_epochs // 10))
    warmup_sched = torch.optim.lr_scheduler.LinearLR(opt, start_factor=0.1, total_iters=warmup)
    cosine = torch.optim.lr_scheduler.CosineAnnealingLR(
        opt, T_max=max(1, n_epochs - warmup), eta_min=lr * 0.01
    )
    sched = torch.optim.lr_scheduler.SequentialLR(
        opt, schedulers=[warmup_sched, cosine], milestones=[warmup]
    )

    log_path = ROOT / cfg.get("log_jsonl", "artifacts/physnet_train.jsonl")
    log_path.parent.mkdir(parents=True, exist_ok=True)
    ckpt_dir = ROOT / cfg["checkpoint_dir"]
    ckpt_dir.mkdir(parents=True, exist_ok=True)

    best_metrics = {"mae": 999.0, "rmse": 999.0, "pearson": 0.0, "acc_3bpm": 0.0, "acc_5bpm": 0.0}
    best_path = out
    patience = int(cfg.get("early_stop_patience", 12))
    stale = 0

    for ep in range(1, n_epochs + 1):
        model.train()
        total = 0.0
        opt.zero_grad(set_to_none=True)
        for step, (video, bvp) in enumerate(loader, start=1):
            video = video.to(device, non_blocking=True)
            bvp = bvp.to(device, non_blocking=True)
            if use_aug:
                video, bvp = augment_rppg_batch(
                    video, bvp, domain=bool(cfg.get("domain_aug", True))
                )
            with torch.amp.autocast("cuda", enabled=amp):
                pred = model(video)
                loss = loss_fn(pred, bvp) / accum
            scaler.scale(loss).backward()
            if step % accum == 0 or step == len(loader):
                scaler.unscale_(opt)
                torch.nn.utils.clip_grad_norm_(model.parameters(), grad_clip)
                scaler.step(opt)
                scaler.update()
                opt.zero_grad(set_to_none=True)
            total += float(loss.item()) * accum
        sched.step()
        train_loss = total / max(len(loader), 1)
        # Train MAE on a quick pass (overfit gap) — use val_loader's sibling train loader
        train_metrics = evaluate(model, loader, device, fs=fs)
        metrics = evaluate(model, val_loader, device, fs=fs)
        gap = float(metrics["mae"] - train_metrics["mae"])
        gap_alarm = float(cfg.get("overfit_gap_bpm", 1.5))
        if gap > gap_alarm:
            log.warning(
                "OVERFIT ALARM train_MAE=%.2f val_MAE=%.2f gap=%.2f > %.2f",
                train_metrics["mae"],
                metrics["mae"],
                gap,
                gap_alarm,
            )
        row = {
            "epoch": ep,
            "lr": opt.param_groups[0]["lr"],
            "loss": round(train_loss, 5),
            "train_mae": round(train_metrics["mae"], 4),
            "val_mae": round(metrics["mae"], 4),
            "overfit_gap": round(gap, 4),
            **{k: round(v, 4) for k, v in metrics.items()},
            "split": split_info,
            "note": "val metrics are deploy truth; train-all is not accuracy",
        }
        with log_path.open("a", encoding="utf-8") as f:
            f.write(json.dumps(row) + "\n")
        log.info(
            "ep %02d/%02d loss=%.4f train_MAE=%.2f val_MAE=%.2f gap=%.2f r=%.3f Acc@3=%.1f%%",
            ep,
            n_epochs,
            train_loss,
            train_metrics["mae"],
            metrics["mae"],
            gap,
            metrics["pearson"],
            metrics["acc_3bpm"],
        )
        last = ckpt_dir / cfg.get("last_name", "physnet_ubfc_last.pt")
        torch.save(
            {
                "model": model.state_dict(),
                "frames": frames,
                "cfg": cfg,
                "split": split_info,
                "arch": {
                    "base_channels": int(cfg.get("base_channels", 32)),
                    "gated_tcn": bool(cfg.get("gated_tcn", True)),
                    "motion_stem": bool(cfg.get("motion_stem", True)),
                },
                "seed": int(cfg.get("seed", 42)),
                "augment": bool(use_aug),
            },
            last,
        )
        better = (metrics["mae"] < best_metrics["mae"] - 0.05) or (
            abs(metrics["mae"] - best_metrics["mae"]) <= 0.05
            and metrics["pearson"] > best_metrics["pearson"]
        )
        if better:
            best_metrics = metrics
            stale = 0
            torch.save(
                {
                    "model": model.state_dict(),
                    "frames": frames,
                    "cfg": cfg,
                    "split": split_info,
                    "metrics": best_metrics,
                    "arch": {
                        "base_channels": int(cfg.get("base_channels", 32)),
                        "gated_tcn": bool(cfg.get("gated_tcn", True)),
                        "motion_stem": bool(cfg.get("motion_stem", True)),
                    },
                    "seed": int(cfg.get("seed", 42)),
                    "augment": bool(use_aug),
                    "train_mae": train_metrics["mae"],
                    "overfit_gap": gap,
                },
                best_path,
            )
            log.info("saved best %s val_MAE=%.2f", best_path.name, best_metrics["mae"])
        else:
            stale += 1
            if early_stop and stale >= patience:
                log.info("early stop at epoch %d", ep)
                break
    if bool(split_info.get("train_all")):
        log.warning(
            "train-all run finished — do NOT treat MAE as real-world accuracy; require LOSO G1"
        )
    _write_profile(cfg, best_path, best_metrics)
    return best_path, best_metrics


def train_from_cfg(
    cfg: dict[str, Any],
    *,
    mode: str | None = None,
    epochs: int | None = None,
    pretrain_scamps: bool = False,
    val_clip_idx: int | None = None,
    train_all: bool = False,
    init_ckpt: Path | None = None,
) -> Path:
    setup_logging()
    seed = int(cfg.get("seed", 42))
    _seed_everything(seed)
    mode = mode or str(cfg.get("mode", "full"))
    device = _device(str(cfg.get("device", "auto")))
    frames = int(cfg["frames"])
    h, w = int(cfg["height"]), int(cfg["width"])
    ckpt_dir = ROOT / cfg["checkpoint_dir"]
    ckpt_dir.mkdir(parents=True, exist_ok=True)
    log.info("mode=%s device=%s frames=%d", mode, device, frames)

    # Synthetic smoke if no processed data
    ubfc_dir = ROOT / cfg.get("processed_ubfc", "data/processed/ubfc_d1")
    scamps_dir = ROOT / cfg.get("processed_scamps", "data/processed/scamps")
    pure_dir = ROOT / cfg.get("processed_pure", "data/processed/pure")
    ubfc_paths = list_npz(ubfc_dir)
    scamps_paths = list_npz(scamps_dir)
    pure_paths = list_npz(pure_dir) if bool(cfg.get("use_pure", False)) else []
    if pure_paths:
        log.info("use_pure: appending %d PURE npz to UBFC pool", len(pure_paths))
        ubfc_paths = sorted(set(ubfc_paths + pure_paths))

    if mode == "smoke" and not ubfc_paths and not scamps_paths:
        ds = SyntheticRppgDataset(n=24, t=frames, h=h, w=w)
        loader = DataLoader(ds, batch_size=int(cfg["batch_size"]), shuffle=True, num_workers=0)
        model = build_physnet(cfg, frames=frames).to(device)
        out = ckpt_dir / cfg.get("smoke_name", "physnet_ubfc_smoke.pt")
        path, _ = _run_epochs(
            model=model,
            loader=loader,
            val_loader=loader,
            cfg=cfg,
            device=device,
            n_epochs=epochs or int(cfg.get("epochs_smoke", 3)),
            out=out,
            split_info={"train": ["synthetic"], "val": ["synthetic"]},
            use_aug=False,
            early_stop=False,
        )
        return path

    if pretrain_scamps:
        if not scamps_paths:
            raise SystemExit(f"No SCAMPS npz under {scamps_dir} — run prepare_rppg_tensors.py")
        n = len(scamps_paths)
        val_n = max(1, n // 5)
        train_p, val_p = scamps_paths[:-val_n], scamps_paths[-val_n:]
        loader, val_loader = _make_loaders(train_p, val_p, cfg, device)
        model = build_physnet(cfg, frames=frames).to(device)
        out = ckpt_dir / cfg.get("pretrain_name", "physnet_scamps_pretrain.pt")
        path, _ = _run_epochs(
            model=model,
            loader=loader,
            val_loader=val_loader,
            cfg=cfg,
            device=device,
            n_epochs=epochs or int(cfg.get("pretrain_epochs", 15)),
            out=out,
            split_info={"train": [p.stem for p in train_p], "val": [p.stem for p in val_p]},
            use_aug=bool(cfg.get("augment", True)),
            early_stop=True,
        )
        return path

    if not ubfc_paths:
        raise SystemExit(f"No UBFC npz under {ubfc_dir} — run prepare_rppg_tensors.py")

    if train_all:
        train_p, val_p = ubfc_paths, ubfc_paths
        suffix = "_deploy_all"
        split_info = {
            "train": [p.stem for p in ubfc_paths],
            "val": ["in_sample_all"],
            "train_all": True,
            "warning": "in_sample_only_not_real_world_accuracy",
        }
        log.warning("--train-all: bake deploy weights only AFTER LOSO G1 passes")
    elif val_clip_idx is not None:
        train_p, val_p = loso_split(ubfc_paths, val_clip_idx)
        suffix = f"_fold{val_clip_idx}"
        split_info = {
            "train": [p.stem for p in train_p],
            "val": [p.stem for p in val_p],
            "fold": int(val_clip_idx),
        }
    else:
        # default: last clip held out
        train_p, val_p = loso_split(ubfc_paths, len(ubfc_paths) - 1)
        suffix = ""
        split_info = {"train": [p.stem for p in train_p], "val": [p.stem for p in val_p]}

    loader, val_loader = _make_loaders(train_p, val_p, cfg, device)
    model = build_physnet(cfg, frames=frames).to(device)
    pre_ckpt = init_ckpt or (ckpt_dir / cfg.get("pretrain_name", "physnet_scamps_pretrain.pt"))
    if pre_ckpt.is_file():
        blob = torch.load(pre_ckpt, map_location=device, weights_only=False)
        # skip incompatible legacy 16-ch pretrain
        pw = blob.get("model", {}).get("encoder.0.weight")
        if pw is not None and tuple(pw.shape[:2]) == (
            int(cfg.get("base_channels", 32)),
            6 if cfg.get("motion_stem", True) else 3,
        ):
            missing, unexpected = model.load_state_dict(blob["model"], strict=False)
            log.info(
                "loaded pretrain %s missing=%s unexpected=%s",
                pre_ckpt.name,
                missing,
                unexpected,
            )
        else:
            log.warning("skip pretrain %s (arch mismatch — train from scratch)", pre_ckpt.name)

    base = cfg["smoke_name"] if mode == "smoke" else cfg["best_name"]
    out = ckpt_dir / base.replace(".pt", f"{suffix}.pt")
    if val_clip_idx is not None:
        loso_dir = ROOT / cfg.get("loso_dir", "artifacts/loso")
        loso_dir.mkdir(parents=True, exist_ok=True)

    n_epochs = epochs or (
        int(cfg.get("epochs_smoke", 3)) if mode == "smoke" else int(cfg.get("epochs_full", 35))
    )
    path, metrics = _run_epochs(
        model=model,
        loader=loader,
        val_loader=val_loader,
        cfg=cfg,
        device=device,
        n_epochs=n_epochs,
        out=out,
        split_info=split_info,
        use_aug=bool(cfg.get("augment", True)) and mode == "full",
        early_stop=not train_all,
    )

    if val_clip_idx is not None:
        fold_json = ROOT / cfg.get("loso_dir", "artifacts/loso") / f"fold_{val_clip_idx}.json"
        fold_json.write_text(
            json.dumps(
                {"fold": val_clip_idx, "ckpt": str(path), "metrics": metrics, "split": split_info},
                indent=2,
            ),
            encoding="utf-8",
        )
        log.info("wrote %s", fold_json)

    # Also copy best fold/deploy to canonical best_name when train_all
    if train_all:
        canon = ckpt_dir / cfg["best_name"]
        blob = torch.load(path, map_location="cpu", weights_only=False)
        torch.save(blob, canon)
        log.info("canonical best -> %s", canon)
    return path


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--config", type=Path, default=DEFAULT_CFG)
    ap.add_argument("--mode", choices=["smoke", "full"], default=None)
    ap.add_argument("--epochs", type=int, default=None)
    ap.add_argument("--batch-size", type=int, default=None)
    ap.add_argument("--frames", type=int, default=None)
    ap.add_argument("--pretrain-scamps", action="store_true")
    ap.add_argument("--val-clip-idx", type=int, default=None)
    ap.add_argument("--train-all", action="store_true")
    ap.add_argument("--init-ckpt", type=Path, default=None)
    ap.add_argument("--seed", type=int, default=None)
    ap.add_argument("--ssm", action="store_true", help="Edge SSM temporal head")
    ap.add_argument("--phase-net", action="store_true", help="Deeper PHASE gated-TCN head")
    ap.add_argument("--wider-48", action="store_true", help="base_channels>=48")
    ap.add_argument("--use-pure", action="store_true", help="Append processed PURE npz")
    args = ap.parse_args()
    cfg = _load_cfg(args.config)
    if args.batch_size is not None:
        cfg["batch_size"] = args.batch_size
    if args.frames is not None:
        cfg["frames"] = args.frames
    if args.seed is not None:
        cfg["seed"] = args.seed
    if args.ssm:
        cfg["ssm_backbone"] = True
    if args.phase_net:
        cfg["phase_net"] = True
    if args.wider_48:
        cfg["wider_48"] = True
    if args.use_pure:
        cfg["use_pure"] = True
    train_from_cfg(
        cfg,
        mode=args.mode,
        epochs=args.epochs,
        pretrain_scamps=args.pretrain_scamps,
        val_clip_idx=args.val_clip_idx,
        train_all=args.train_all,
        init_ckpt=args.init_ckpt,
    )


if __name__ == "__main__":
    main()
