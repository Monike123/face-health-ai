"""Smoke: exported ONNX profile exists after export (or skip if not built)."""

from __future__ import annotations

from pathlib import Path

import pytest
import yaml

ROOT = Path(__file__).resolve().parents[2]
PROFILE = ROOT / "models" / "profiles" / "physnet_onnx.yaml"
ONNX = ROOT / "models" / "onnx" / "physnet_ubfc1.onnx"


@pytest.mark.skipif(not PROFILE.is_file(), reason="run export_physnet first")
def test_physnet_onnx_profile_shape() -> None:
    data = yaml.safe_load(PROFILE.read_text(encoding="utf-8"))
    assert data["input_shape"] == [1, 3, 128, 96, 96]
    assert data["intended_use"] == "wellness_prototype"
    assert ONNX.is_file()
    assert ONNX.stat().st_size > 10_000
    if data.get("parity_max_abs") is not None:
        assert float(data["parity_max_abs"]) < 1e-3
