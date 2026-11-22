"""Train LSTM-SQA (rich synthetic ± real UBFC residual fine-tune).

  python -m facehealth.deep_learning.train_lstm_sqa --steps 1500
  python -m facehealth.deep_learning.train_lstm_sqa --steps 200 --finetune-real
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np
import torch

from facehealth.utils.logger import get_logger, setup_logging
from facehealth.vital_estimation.lstm_sqa import (
    load_lstm_sqa,
    make_synthetic_batch,
    score_bvp,
    train_lstm_sqa,
)

log = get_logger("facehealth.train_lstm_sqa")
ROOT = Path(__file__).resolve().parents[3]


def _self_check(ckpt: Path) -> None:
    device = torch.device("cpu")
    model = load_lstm_sqa(ckpt, device)
    assert model is not None
    t = np.arange(128) / 30.0
    clean = np.sin(2 * np.pi * 1.2 * t) + 0.2 * np.sin(4 * np.pi * 1.2 * t)
    noise = np.random.randn(128)
    q_clean = score_bvp(model, clean, device)
    q_noise = score_bvp(model, noise, device)
    log.info("self-check clean=%.3f noise=%.3f", q_clean, q_noise)
    assert q_clean > q_noise, "LSTM-SQA failed to rank clean > noise"


def main() -> None:
    setup_logging()
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", type=Path, default=ROOT / "models/checkpoints/lstm_sqa.pt")
    ap.add_argument("--steps", type=int, default=1500)
    ap.add_argument("--hidden", type=int, default=32)
    ap.add_argument("--layers", type=int, default=1)
    ap.add_argument("--finetune-real", action="store_true")
    ap.add_argument("--ckpt", type=Path, default=None, help="init weights for fine-tune")
    ap.add_argument(
        "--processed-ubfc",
        type=Path,
        default=ROOT / "data/processed/ubfc_d1",
    )
    args = ap.parse_args()
    path, metrics = train_lstm_sqa(
        args.out,
        steps=args.steps,
        hidden=args.hidden,
        layers=args.layers,
        finetune_real=args.finetune_real,
        processed_ubfc=args.processed_ubfc if args.finetune_real else None,
        init=args.ckpt or (args.out if args.finetune_real else None),
    )
    _self_check(path)
    x, y = make_synthetic_batch(8, 64)
    assert x.shape == (8, 64) and y.shape == (8, 64)
    metrics_path = ROOT / "artifacts" / "lstm_sqa_metrics.json"
    metrics_path.parent.mkdir(parents=True, exist_ok=True)
    metrics_path.write_text(json.dumps(metrics, indent=2), encoding="utf-8")
    log.info("wrote %s metrics=%s", path, metrics)
    if metrics.get("auroc", 0) < 0.85 and args.finetune_real:
        log.warning("G3 not met (auroc < 0.85) — enrich residuals or raise hidden")


if __name__ == "__main__":
    main()
