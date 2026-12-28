"""
Classical POS/CHROM benchmark.

  python -m facehealth.evaluation.benchmark_pos
  python -m facehealth.evaluation.benchmark_pos --ubfc data/raw/UBFC-rPPG --limit 1
  python -m facehealth.evaluation.benchmark_pos --ubfc data/raw/UBFC-rPPG \
      --out artifacts/ubfc_d1_pos.json
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

import numpy as np

from facehealth.classical.chrom_algorithm import chrom_stream
from facehealth.classical.pos_algorithm import pos_stream
from facehealth.datasets.ubfc import discover_ubfc_clips, read_clip_rgb_roi, true_hr_bpm
from facehealth.vital_estimation.filter_bank import bandpass
from facehealth.vital_estimation.hr_estimator import estimate_hr_bpm


def _synthetic_case(
    hr: float = 72.0, fs: float = 30.0, seconds: float = 20.0
) -> tuple[np.ndarray, float]:
    t = np.arange(0, seconds, 1 / fs)
    f = hr / 60.0
    pulse = 0.02 * np.sin(2 * np.pi * f * t)
    rgb = np.stack(
        [120 + 0.3 * pulse * 255, 140 + pulse * 255, 100 + 0.4 * pulse * 255],
        axis=1,
    )
    return rgb, hr


def _eval_method(name: str, bvp: np.ndarray, fs: float, true_hr: float) -> dict[str, Any]:
    bvp_f = bandpass(bvp, fs, 0.7, 3.0)
    est, conf = estimate_hr_bpm(bvp_f, fs, (0.7, 3.0))
    err = abs((est or 0.0) - true_hr) if est is not None else 999.0
    return {
        "method": name,
        "true": float(true_hr),
        "est": float(est) if est is not None else -1.0,
        "err": float(err),
        "conf": float(conf),
    }


def run_synthetic() -> list[dict[str, Any]]:
    fs = 30.0
    rows = []
    for hr in (60.0, 72.0, 90.0):
        rgb, true = _synthetic_case(hr, fs)
        rows.append(_eval_method("POS", pos_stream(rgb), fs, true))
        rows.append(_eval_method("CHROM", chrom_stream(rgb), fs, true))
    return rows


def run_ubfc(root: Path, limit: int | None = None, max_frames: int = 300) -> list[dict[str, Any]]:
    clips = discover_ubfc_clips(root)
    if limit is not None:
        clips = clips[: max(1, limit)]
    rows: list[dict[str, Any]] = []
    for clip in clips:
        true_hr = true_hr_bpm(clip)
        rgb, fps = read_clip_rgb_roi(clip, max_frames=max_frames)
        if len(rgb) < 150:
            print(f"skip {clip.name}: only {len(rgb)} ROI frames")
            continue
        fs = float(fps) if fps > 1 else 30.0
        rows.append(_eval_method(f"POS:{clip.name}", pos_stream(rgb), fs, true_hr))
        rows.append(_eval_method(f"CHROM:{clip.name}", chrom_stream(rgb), fs, true_hr))
    return rows


def summarize(rows: list[dict[str, Any]]) -> dict[str, Any]:
    pos = [r for r in rows if r["method"].startswith("POS") and r["err"] < 900]
    chrom = [r for r in rows if r["method"].startswith("CHROM") and r["err"] < 900]
    out: dict[str, Any] = {"n_rows": len(rows)}
    if pos:
        errs = np.asarray([r["err"] for r in pos], dtype=np.float64)
        out["pos_mae"] = float(errs.mean())
        out["pos_rmse"] = float(np.sqrt((errs**2).mean()))
        out["pos_n"] = len(pos)
    if chrom:
        errs = np.asarray([r["err"] for r in chrom], dtype=np.float64)
        out["chrom_mae"] = float(errs.mean())
        out["chrom_rmse"] = float(np.sqrt((errs**2).mean()))
        out["chrom_n"] = len(chrom)
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--ubfc", type=Path, default=None)
    ap.add_argument("--limit", type=int, default=None, help="Max clips (smoke=1)")
    ap.add_argument("--max-frames", type=int, default=300)
    ap.add_argument("--out", type=Path, default=None)
    args = ap.parse_args()
    rows = (
        run_ubfc(args.ubfc, limit=args.limit, max_frames=args.max_frames)
        if args.ubfc
        else run_synthetic()
    )
    if not rows:
        print("No results — check dataset path")
        raise SystemExit(1)
    print(f"{'method':<24} {'true':>6} {'est':>6} {'err':>6} {'conf':>6}")
    for r in rows:
        print(
            f"{r['method']:<24} {r['true']:6.1f} {r['est']:6.1f} {r['err']:6.2f} {r['conf']:6.2f}"
        )
    summary = summarize(rows)
    print(summary)
    if args.out:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        payload = {"rows": rows, "summary": summary}
        args.out.write_text(json.dumps(payload, indent=2), encoding="utf-8")
        print("wrote", args.out)


if __name__ == "__main__":
    main()
