"""
Evaluate G1–G3 from artifacts (no training).

  python -m facehealth.evaluation.check_gates
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--loso", type=Path, default=ROOT / "artifacts/loso_summary.json")
    ap.add_argument("--lstm", type=Path, default=ROOT / "artifacts/lstm_sqa_metrics.json")
    ap.add_argument("--out", type=Path, default=ROOT / "artifacts/gates_status.json")
    args = ap.parse_args()

    g1 = g2 = g3 = False
    detail: dict = {}

    if args.loso.is_file():
        loso = json.loads(args.loso.read_text(encoding="utf-8"))
        g1 = bool(loso.get("beats_pos"))
        std = float(loso.get("std_mae", 999))
        g2 = std <= 1.5
        detail["loso"] = {
            "beats_pos": g1,
            "mean_mae": loso.get("mean_mae"),
            "std_mae": std,
            "pos_mae": loso.get("pos_mae"),
            "g2_stability": g2,
        }
    else:
        detail["loso"] = {"error": f"missing {args.loso} — run LOSO + aggregate_loso"}

    if args.lstm.is_file():
        m = json.loads(args.lstm.read_text(encoding="utf-8"))
        auroc = float(m.get("auroc", 0))
        g3 = auroc >= 0.85
        detail["lstm"] = {"auroc": auroc, "precision": m.get("precision"), "g3": g3}
    else:
        detail["lstm"] = {
            "error": f"missing {args.lstm} — run train_lstm_sqa --finetune-real",
        }

    report = {
        "G1_loso_beats_pos": g1,
        "G2_fold_std_le_1_5": g2,
        "G3_lstm_auroc_ge_0_85": g3,
        "G4_live": "user",
        "G5_mobile": "user",
        "ship_dl_weights": g1 and g2,
        "detail": detail,
        "note": "G4/G5 are manual device checks — see docs/DEVICE_QA_EDGE.md",
    }
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps(report, indent=2))
    if not (g1 and g2):
        raise SystemExit(1)


if __name__ == "__main__":
    main()
