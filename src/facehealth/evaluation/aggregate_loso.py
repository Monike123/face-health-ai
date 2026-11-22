"""
Aggregate LOSO fold JSONs vs POS scoreboard.

  python -m facehealth.evaluation.aggregate_loso \\
      --dir artifacts/loso --pos-json artifacts/ubfc_d1_pos.json
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np

ROOT = Path(__file__).resolve().parents[3]


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dir", type=Path, default=ROOT / "artifacts/loso")
    ap.add_argument("--pos-json", type=Path, default=ROOT / "artifacts/ubfc_d1_pos.json")
    ap.add_argument("--out", type=Path, default=ROOT / "artifacts/loso_summary.json")
    ap.add_argument("--plots", type=Path, default=ROOT / "artifacts/plots")
    args = ap.parse_args()

    folds = sorted(args.dir.glob("fold_*.json"))
    if not folds:
        raise SystemExit(f"No fold_*.json under {args.dir}")

    rows = []
    for f in folds:
        rows.append(json.loads(f.read_text(encoding="utf-8")))

    maes = [float(r["metrics"]["mae"]) for r in rows]
    rmses = [float(r["metrics"]["rmse"]) for r in rows]
    acc3 = [float(r["metrics"].get("acc_3bpm", 0.0)) for r in rows]
    best_epochs_guess = None

    pos_mae = None
    if args.pos_json.is_file():
        pos = json.loads(args.pos_json.read_text(encoding="utf-8"))
        pos_mae = pos.get("summary", {}).get("pos_mae")

    mean_mae = float(np.mean(maes))
    std_mae = float(np.std(maes))
    beats = pos_mae is not None and mean_mae < float(pos_mae)
    g2 = std_mae <= 1.5
    summary = {
        "n_folds": len(rows),
        "fold_mae": maes,
        "mean_mae": mean_mae,
        "std_mae": std_mae,
        "mean_rmse": float(np.mean(rmses)),
        "mean_acc_3bpm": float(np.mean(acc3)),
        "pos_mae": pos_mae,
        "beats_pos": beats,
        "G1_beats_pos": beats,
        "G2_stability": g2,
        "ship_dl_ok": bool(beats and g2),
        "folds": rows,
        "note": "Deploy/ONNX only if ship_dl_ok. Else keep classical POS on web.",
    }
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print(summary)

    args.plots.mkdir(parents=True, exist_ok=True)
    labels = [str(r.get("fold", i)) for i, r in enumerate(rows)]
    fig, ax = plt.subplots(figsize=(6, 3.5))
    ax.bar(labels, maes, color="#5eead4")
    if pos_mae is not None:
        ax.axhline(float(pos_mae), color="#f59e0b", ls="--", label=f"POS MAE={pos_mae:.2f}")
        ax.legend()
    ax.set_xlabel("LOSO fold")
    ax.set_ylabel("MAE (BPM)")
    ax.set_title(f"LOSO mean MAE={mean_mae:.2f}")
    fig.tight_layout()
    fig.savefig(args.plots / "loso_mae_bars.png", dpi=120)
    plt.close(fig)
    print("plot ->", args.plots / "loso_mae_bars.png")
    _ = best_epochs_guess


if __name__ == "__main__":
    main()
