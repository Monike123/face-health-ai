"""PURE dataset discovery (academic motion rPPG). User must request access — no scraping."""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path

import numpy as np


@dataclass
class PureClip:
    name: str
    video: Path
    meta: Path


def discover_pure_clips(root: Path) -> list[PureClip]:
    """
    Accepts either:
      data/raw/PURE/01-01/01-01.avi + 01-01.json
      data/raw/PURE/**/*.avi next to matching .json
    """
    root = Path(root)
    clips: list[PureClip] = []
    for avi in sorted(root.rglob("*.avi")):
        meta = avi.with_suffix(".json")
        if not meta.is_file():
            alt = avi.parent / f"{avi.parent.name}.json"
            meta = alt if alt.is_file() else meta
        if not meta.is_file():
            continue
        clips.append(PureClip(name=avi.parent.name + "_" + avi.stem, video=avi, meta=meta))
    return clips


def load_pure_ppg(meta: Path) -> tuple[np.ndarray, np.ndarray]:
    """Return (t_sec, ppg) from PURE JSON."""
    data = json.loads(Path(meta).read_text(encoding="utf-8"))
    pkg = data.get("/FullPackage") or data.get("FullPackage") or data.get("fullPackage")
    if isinstance(pkg, list) and pkg:
        ts, wave = [], []
        for row in pkg:
            if not isinstance(row, dict):
                continue
            t = row.get("Timestamp") or row.get("TimeStamp") or row.get("time")
            w = row.get("Waveform") or row.get("waveform") or row.get("PPG")
            if t is None or w is None:
                continue
            ts.append(float(t))
            wave.append(float(w))
        if len(wave) >= 32:
            t_arr = np.asarray(ts, dtype=np.float64)
            if t_arr.max() > 1e6:
                t_arr = t_arr / 1000.0
            t_arr = t_arr - t_arr[0]
            return t_arr, np.asarray(wave, dtype=np.float64)
    raise ValueError(f"Unrecognized PURE JSON layout: {meta}")
