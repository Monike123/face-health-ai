"""
Export PhysNet checkpoint to ONNX + Torch/ORT parity check.

  python -m facehealth.edge.export_physnet
  python -m facehealth.edge.export_physnet --ckpt models/checkpoints/physnet_ubfc_best.pt
"""

from __future__ import annotations

import argparse
import time
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import numpy as np
import torch
import yaml

from facehealth.deep_learning.physnet_model import load_physnet_state
from facehealth.utils.logger import get_logger, setup_logging

log = get_logger("facehealth.export_physnet")
ROOT = Path(__file__).resolve().parents[3]


def export(
    ckpt: Path,
    out: Path,
    profile_out: Path,
) -> Path:
    setup_logging()
    device = torch.device("cpu")  # export on CPU for portability
    blob = torch.load(ckpt, map_location=device, weights_only=False)
    frames = int(blob.get("frames", 128))
    cfg = blob.get("cfg") or {}
    h = int(cfg.get("height", 96))
    w = int(cfg.get("width", 96))
    model = load_physnet_state(blob, device)

    dummy = torch.randn(1, 3, frames, h, w, dtype=torch.float32)
    out.parent.mkdir(parents=True, exist_ok=True)
    torch.onnx.export(
        model,
        (dummy,),
        str(out),
        input_names=["video"],
        output_names=["bvp"],
        opset_version=17,
        dynamo=False,
    )
    log.info("wrote %s (%.1f MB)", out, out.stat().st_size / 1e6)

    with torch.no_grad():
        torch_out = model(dummy).numpy()
    t0 = time.perf_counter()
    with torch.no_grad():
        for _ in range(10):
            _ = model(dummy)
    torch_ms = (time.perf_counter() - t0) / 10 * 1000

    ort_ms = None
    max_abs = None
    try:
        import onnxruntime as ort  # type: ignore[import-untyped]

        sess = ort.InferenceSession(str(out), providers=["CPUExecutionProvider"])
        x = dummy.numpy()
        t0 = time.perf_counter()
        ort_out = None
        for _ in range(10):
            ort_out = sess.run(None, {"video": x})[0]
        ort_ms = (time.perf_counter() - t0) / 10 * 1000
        assert ort_out is not None
        max_abs = float(np.max(np.abs(torch_out - ort_out)))
        ok = max_abs < 1e-3
        log.info(
            "parity max_abs=%.6g ok=%s torch_ms=%.1f ort_ms=%.1f",
            max_abs,
            ok,
            torch_ms,
            ort_ms,
        )
        if not ok:
            raise SystemExit(f"ORT parity failed max_abs={max_abs}")
    except ImportError:
        log.warning("onnxruntime not installed — skip parity (pip install -e '.[ml]')")

    profile_out.parent.mkdir(parents=True, exist_ok=True)
    profile: dict[str, Any] = {
        "arch": "PhysNet",
        "checkpoint": str(ckpt.as_posix()),
        "onnx": str(out.as_posix()),
        "frames": frames,
        "height": h,
        "width": w,
        "input_shape": [1, 3, frames, h, w],
        "size_mb": round(out.stat().st_size / 1e6, 3),
        "torch_cpu_ms": round(torch_ms, 2),
        "ort_cpu_ms": None if ort_ms is None else round(ort_ms, 2),
        "parity_max_abs": max_abs,
        "created_at": datetime.now(UTC).isoformat(),
        "intended_use": "wellness_prototype",
    }
    with profile_out.open("w", encoding="utf-8") as f:
        yaml.safe_dump(profile, f, sort_keys=False)
    log.info("profile %s", profile_out)

    # Also copy into web/public for ORT Web
    web_dest = ROOT / "web" / "public" / "models" / "physnet_ubfc1.onnx"
    web_dest.parent.mkdir(parents=True, exist_ok=True)
    web_dest.write_bytes(out.read_bytes())
    log.info("copied to %s", web_dest)
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--ckpt", type=Path, default=ROOT / "models/checkpoints/physnet_ubfc_best.pt")
    ap.add_argument("--out", type=Path, default=ROOT / "models/onnx/physnet_ubfc1.onnx")
    ap.add_argument("--profile", type=Path, default=ROOT / "models/profiles/physnet_onnx.yaml")
    args = ap.parse_args()
    if not args.ckpt.is_file():
        raise SystemExit(f"Missing ckpt: {args.ckpt}")
    export(args.ckpt, args.out, args.profile)


if __name__ == "__main__":
    main()
