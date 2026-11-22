"""
Evaluate PhysNet checkpoint on processed UBFC-1 windows.

  python -m facehealth.evaluation.eval_physnet --ckpt models/checkpoints/physnet_ubfc_best.pt
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import torch
from torch.utils.data import DataLoader

from facehealth.deep_learning.physnet_model import PhysNet
from facehealth.deep_learning.processed_dataset import ProcessedRppgDataset, list_npz
from facehealth.deep_learning.train_physnet import evaluate, hr_from_bvp

ROOT = Path(__file__).resolve().parents[3]


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--ckpt", type=Path, required=True)
    ap.add_argument("--processed", type=Path, default=ROOT / "data/processed/ubfc_d1")
    ap.add_argument("--pos-json", type=Path, default=ROOT / "artifacts/ubfc_d1_pos.json")
    ap.add_argument("--out", type=Path, default=ROOT / "artifacts/physnet_eval.json")
    ap.add_argument("--plots", type=Path, default=ROOT / "artifacts/plots")
    ap.add_argument("--frames", type=int, default=None)
    args = ap.parse_args()

    blob = torch.load(args.ckpt, map_location="cpu", weights_only=False)
    frames = int(args.frames or blob.get("frames") or 128)
    model = PhysNet(frames=frames)
    model.load_state_dict(blob["model"])
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    model.to(device)

    paths = list_npz(args.processed)
    if not paths:
        raise SystemExit(f"No npz under {args.processed}")
    # Prefer split test/val names if present
    split = blob.get("split") or {}
    val_names = set(split.get("val") or [])
    if val_names and val_names != {"in_sample_all"}:
        test_paths = [p for p in paths if p.stem in val_names] or paths
    else:
        test_paths = paths

    ds = ProcessedRppgDataset(test_paths, frames=frames, stride=32)
    loader = DataLoader(ds, batch_size=4, shuffle=False, num_workers=0)
    metrics = evaluate(model, loader, device)

    preds: list[float] = []
    trues: list[float] = []
    model.eval()
    with torch.no_grad():
        for video, bvp in loader:
            pred = model(video.to(device)).cpu().numpy()
            gt = bvp.numpy()
            for i in range(pred.shape[0]):
                pe, ge = hr_from_bvp(pred[i]), hr_from_bvp(gt[i])
                if pe is None or ge is None:
                    continue
                preds.append(pe)
                trues.append(ge)

    pos_mae = None
    if args.pos_json.is_file():
        pos = json.loads(args.pos_json.read_text(encoding="utf-8"))
        pos_mae = pos.get("summary", {}).get("pos_mae")
    beats = pos_mae is not None and metrics["mae"] < float(pos_mae)
    result = {
        "n": len(preds),
        **metrics,
        "pos_mae": pos_mae,
        "beats_pos": beats,
        "ckpt": str(args.ckpt),
        "note": "Do not swap live demo until LOSO beats_pos is true.",
    }
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(result, indent=2), encoding="utf-8")
    print(result)

    if preds:
        pred_a = np.asarray(preds)
        true_a = np.asarray(trues)
        args.plots.mkdir(parents=True, exist_ok=True)
        fig, ax = plt.subplots(figsize=(4, 4))
        ax.scatter(true_a, pred_a, s=18, alpha=0.7)
        lo, hi = float(min(true_a.min(), pred_a.min())), float(max(true_a.max(), pred_a.max()))
        ax.plot([lo, hi], [lo, hi], "k--", lw=1)
        ax.set_xlabel("True HR")
        ax.set_ylabel("Pred HR")
        ax.set_title(f"MAE={metrics['mae']:.2f}")
        fig.tight_layout()
        fig.savefig(args.plots / "physnet_pred_vs_true.png", dpi=120)
        plt.close(fig)

        mean = (true_a + pred_a) / 2
        diff = pred_a - true_a
        fig, ax = plt.subplots(figsize=(4, 4))
        ax.scatter(mean, diff, s=18, alpha=0.7)
        ax.axhline(diff.mean(), color="k")
        ax.axhline(diff.mean() + 1.96 * diff.std(), color="gray", ls="--")
        ax.axhline(diff.mean() - 1.96 * diff.std(), color="gray", ls="--")
        ax.set_title("Bland-Altman")
        fig.tight_layout()
        fig.savefig(args.plots / "physnet_bland_altman.png", dpi=120)
        plt.close(fig)
        print("plots ->", args.plots)


if __name__ == "__main__":
    main()
