"""
Lightweight LSTM signal-quality assessor (Gao-style).

Scores each BVP sample ∈ [0,1]; window mean gates HR publish.
"""

from __future__ import annotations

from pathlib import Path

import numpy as np
import torch
import torch.nn as nn


class LstmSqa(nn.Module):
    def __init__(self, hidden: int = 32, layers: int = 1, in_ch: int = 1) -> None:
        super().__init__()
        self.in_ch = in_ch
        self.lstm = nn.LSTM(in_ch, hidden, num_layers=layers, batch_first=True)
        self.head = nn.Sequential(nn.Linear(hidden, 16), nn.ReLU(inplace=True), nn.Linear(16, 1))

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        # x: B,T or B,T,C
        if x.dim() == 2:
            x = x.unsqueeze(-1)
        h, _ = self.lstm(x)
        return torch.sigmoid(self.head(h).squeeze(-1))  # B,T


def _norm1d(x: np.ndarray) -> np.ndarray:
    x = x.astype(np.float64)
    x = x - x.mean()
    out: np.ndarray = (x / (x.std() + 1e-6)).astype(np.float32)
    return out


@torch.no_grad()
def score_bvp(
    model: LstmSqa,
    bvp: np.ndarray,
    device: torch.device | None = None,
) -> float:
    device = device or next(model.parameters()).device
    x = np.asarray(bvp, dtype=np.float64)
    if x.size < 16:
        return 0.0
    x = _norm1d(x)
    if getattr(model, "in_ch", 1) > 1:
        dx = np.diff(x, prepend=x[0])
        feat = np.stack([x, dx], axis=-1)
        t = torch.from_numpy(feat).unsqueeze(0).to(device)
    else:
        t = torch.from_numpy(x).unsqueeze(0).to(device)
    q = model(t).squeeze(0).mean().item()
    return float(q)


def make_synthetic_batch(
    batch: int = 32,
    length: int = 128,
    fs: float = 30.0,
) -> tuple[torch.Tensor, torch.Tensor]:
    """Rich curriculum: multi-harmonic pulse + realistic corruptions (Gao-style segments)."""
    xs, ys = [], []
    t = np.arange(length, dtype=np.float64) / fs
    for _ in range(batch):
        mode = np.random.rand()
        if mode < 0.45:
            # Clean-ish physiological
            hr = np.random.uniform(50, 110)
            f0 = hr / 60.0
            rsa = 1.0 + 0.08 * np.sin(2 * np.pi * np.random.uniform(0.15, 0.35) * t)
            sig = rsa * np.sin(2 * np.pi * f0 * t)
            sig += 0.25 * np.sin(4 * np.pi * f0 * t + 0.3)
            sig += 0.08 * np.sin(6 * np.pi * f0 * t)
            sig += 0.05 * np.sin(2 * np.pi * 0.1 * t)  # baseline wander
            sig += 0.04 * np.random.randn(length)
            lab = np.ones(length, dtype=np.float32)
            # rare short dropout still mostly good
            if np.random.rand() < 0.15:
                i = np.random.randint(0, length - 8)
                sig[i : i + 4] *= 0.2
                lab[i : i + 4] = 0.3
        elif mode < 0.75:
            # Partial corruption (segment labels)
            hr = np.random.uniform(55, 100)
            f0 = hr / 60.0
            sig = np.sin(2 * np.pi * f0 * t) + 0.15 * np.sin(4 * np.pi * f0 * t)
            sig += 0.03 * np.random.randn(length)
            lab = np.ones(length, dtype=np.float32)
            i0 = np.random.randint(0, length // 2)
            i1 = min(length, i0 + np.random.randint(20, length // 2))
            corrupt = np.random.choice(["spike", "hum", "clip", "fade", "noise"])
            if corrupt == "spike":
                for _ in range(4):
                    j = np.random.randint(i0, max(i0 + 1, i1 - 5))
                    sig[j : j + 5] += np.random.uniform(4, 10)
            elif corrupt == "hum":
                sig[i0:i1] += 0.8 * np.sin(2 * np.pi * 50.0 * t[i0:i1])
            elif corrupt == "clip":
                sig[i0:i1] = np.clip(sig[i0:i1] * 3.0, -1.2, 1.2)
            elif corrupt == "fade":
                sig[i0:i1] *= np.linspace(1.0, 0.05, i1 - i0)
            else:
                sig[i0:i1] += np.random.randn(i1 - i0) * 1.5
            lab[i0:i1] = 0.0
        else:
            # Fully bad
            sig = np.random.randn(length)
            if np.random.rand() < 0.5:
                sig += 1.2 * np.sin(2 * np.pi * 50.0 * t)
            lab = np.zeros(length, dtype=np.float32)
        xs.append(_norm1d(sig))
        ys.append(lab.astype(np.float32))
    return torch.from_numpy(np.stack(xs)), torch.from_numpy(np.stack(ys))


def make_real_residual_batch(
    processed_dir: Path,
    batch: int = 16,
    length: int = 128,
) -> tuple[torch.Tensor, torch.Tensor] | None:
    """
    Label windows from processed UBFC npz BVPs:
    high-SNR periodic → good; flat / noisy residual mix → bad.
    shortcut: uses GT BVP quality proxy until online PhysNet residuals logged,
    upgrade when residual dump exists under artifacts/sqa_residuals.
    """
    paths = sorted(Path(processed_dir).glob("*.npz"))
    if not paths:
        return None
    xs, ys = [], []
    for _ in range(batch):
        path = paths[np.random.randint(0, len(paths))]
        with np.load(path) as z:
            bvp = np.asarray(z["bvp"], dtype=np.float64).ravel()
        if bvp.size < length + 8:
            continue
        s = np.random.randint(0, bvp.size - length)
        seg = bvp[s : s + length]
        # Proxy quality: spectral peak ratio
        from facehealth.vital_estimation.spectral_sqi import sqi_from_bvp

        sqi = sqi_from_bvp(seg)
        if sqi >= 0.35:
            xs.append(_norm1d(seg))
            ys.append(np.ones(length, dtype=np.float32))
        else:
            # corrupt further for hard negatives
            bad = seg + np.random.randn(length) * (np.std(seg) + 0.1) * 2.0
            xs.append(_norm1d(bad))
            ys.append(np.zeros(length, dtype=np.float32))
        if len(xs) >= batch:
            break
    if len(xs) < 4:
        return None
    return torch.from_numpy(np.stack(xs[:batch])), torch.from_numpy(np.stack(ys[:batch]))


def binary_metrics(pred: np.ndarray, target: np.ndarray, thr: float = 0.5) -> dict[str, float]:
    """pred/target flattened in [0,1]; publish=1."""
    p = (pred >= thr).astype(np.float64)
    y = (target >= thr).astype(np.float64)
    tp = float(((p == 1) & (y == 1)).sum())
    fp = float(((p == 1) & (y == 0)).sum())
    fn = float(((p == 0) & (y == 1)).sum())
    tn = float(((p == 0) & (y == 0)).sum())
    prec = tp / (tp + fp + 1e-8)
    rec = tp / (tp + fn + 1e-8)
    acc = (tp + tn) / (tp + tn + fp + fn + 1e-8)
    # AUROC-ish ranking: mean pred on positives vs negatives
    pos = pred[y == 1]
    neg = pred[y == 0]
    if pos.size and neg.size:
        # Mann-Whitney style
        gt = (pos[:, None] > neg[None, :]).mean()
        eq = (pos[:, None] == neg[None, :]).mean()
        auroc = float(gt + 0.5 * eq)
    else:
        auroc = 0.0
    return {
        "accuracy": acc,
        "precision": prec,
        "recall": rec,
        "auroc": auroc,
        "tp": tp,
        "fp": fp,
        "fn": fn,
        "tn": tn,
    }


def train_lstm_sqa(
    out: Path,
    steps: int = 500,
    device: torch.device | None = None,
    *,
    hidden: int = 32,
    layers: int = 1,
    finetune_real: bool = False,
    processed_ubfc: Path | None = None,
    init: Path | None = None,
) -> tuple[Path, dict[str, float]]:
    device = device or torch.device("cuda" if torch.cuda.is_available() else "cpu")
    model = LstmSqa(hidden=hidden, layers=layers).to(device)
    if init and init.is_file():
        blob = torch.load(init, map_location=device, weights_only=False)
        model.load_state_dict(blob["model"], strict=False)
    opt = torch.optim.AdamW(model.parameters(), lr=1e-3 if not finetune_real else 3e-4)
    loss_fn = nn.BCELoss()
    model.train()
    last_metrics: dict[str, float] = {}
    for step in range(1, steps + 1):
        if finetune_real and processed_ubfc is not None:
            batch = make_real_residual_batch(processed_ubfc)
            if batch is None:
                x, y = make_synthetic_batch()
            else:
                x, y = batch
        else:
            x, y = make_synthetic_batch()
        x, y = x.to(device), y.to(device)
        pred = model(x)
        loss = loss_fn(pred, y)
        opt.zero_grad()
        loss.backward()
        opt.step()
        if step % 100 == 0 or step == steps:
            with torch.no_grad():
                last_metrics = binary_metrics(pred.detach().cpu().numpy(), y.cpu().numpy())
            print(
                f"lstm_sqa step {step}/{steps} loss={float(loss):.4f} "
                f"acc={last_metrics['accuracy']:.3f} prec={last_metrics['precision']:.3f} "
                f"auroc={last_metrics['auroc']:.3f}"
            )
    out.parent.mkdir(parents=True, exist_ok=True)
    torch.save(
        {
            "model": model.state_dict(),
            "hidden": hidden,
            "layers": layers,
            "metrics": last_metrics,
            "finetune_real": finetune_real,
        },
        out,
    )
    return out, last_metrics


def load_lstm_sqa(path: Path, device: torch.device | str = "cpu") -> LstmSqa | None:
    if not path.is_file():
        return None
    blob = torch.load(path, map_location=device, weights_only=False)
    model = LstmSqa(
        hidden=int(blob.get("hidden", 32)),
        layers=int(blob.get("layers", 1)),
    ).to(device)
    model.load_state_dict(blob["model"])
    model.eval()
    return model
