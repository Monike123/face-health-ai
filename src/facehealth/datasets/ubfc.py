"""UBFC-rPPG Dataset1 (gtdump.xmp) + Dataset2 (ground_truth.txt) discovery/loaders."""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

import numpy as np

from facehealth.vital_estimation.hr_estimator import estimate_hr_bpm


@dataclass(frozen=True)
class UbfcClip:
    name: str
    video: Path
    gt_path: Path
    kind: str  # "dataset1" | "dataset2"


@dataclass(frozen=True)
class UbfcGt:
    ppg: np.ndarray
    t_sec: np.ndarray
    sensor_hr: np.ndarray | None
    hr_from_ppg: float | None


def discover_ubfc_clips(root: Path) -> list[UbfcClip]:
    """Find clips with vid.avi + Dataset1 or Dataset2 GT."""
    clips: list[UbfcClip] = []
    for avi in sorted(root.glob("**/vid.avi")):
        folder = avi.parent
        xmp = folder / "gtdump.xmp"
        txt = folder / "ground_truth.txt"
        if xmp.is_file():
            clips.append(UbfcClip(folder.name, avi, xmp, "dataset1"))
        elif txt.is_file():
            clips.append(UbfcClip(folder.name, avi, txt, "dataset2"))
    return clips


def load_ubfc_gt(clip: UbfcClip, fs_fallback: float = 30.0) -> UbfcGt:
    """Load PPG/time/HR; prefer HR estimated from contact PPG (author guidance)."""
    if clip.kind == "dataset1":
        # cols: t_ms, HR, SpO2, PPG (some trailing rows truncated)
        rows: list[list[float]] = []
        for line in clip.gt_path.read_text(encoding="utf-8", errors="ignore").splitlines():
            parts = [p.strip() for p in line.split(",") if p.strip() != ""]
            if len(parts) < 4:
                continue
            try:
                rows.append([float(parts[0]), float(parts[1]), float(parts[2]), float(parts[3])])
            except ValueError:
                continue
        if not rows:
            raise ValueError(f"empty Dataset1 GT in {clip.gt_path}")
        arr = np.asarray(rows, dtype=np.float64)
        t_sec = arr[:, 0] / 1000.0
        sensor_hr = arr[:, 1]
        ppg = arr[:, 3].astype(np.float64)
    else:
        # rows: PPG, HR, t_sec
        arr = np.loadtxt(clip.gt_path)
        if arr.ndim == 1:
            raise ValueError(f"unexpected Dataset2 GT shape in {clip.gt_path}")
        ppg = np.asarray(arr[0], dtype=np.float64).ravel()
        sensor_hr = np.asarray(arr[1], dtype=np.float64).ravel()
        t_sec = np.asarray(arr[2], dtype=np.float64).ravel()

    ppg = ppg - float(np.mean(ppg))
    if t_sec.size >= 2:
        dt = float(np.median(np.diff(t_sec)))
        fs = 1.0 / dt if dt > 1e-6 else fs_fallback
    else:
        fs = fs_fallback
    hr_ppg, _ = estimate_hr_bpm(ppg, fs)
    return UbfcGt(ppg=ppg, t_sec=t_sec, sensor_hr=sensor_hr, hr_from_ppg=hr_ppg)


def read_clip_rgb_roi(
    clip: UbfcClip,
    max_frames: int = 300,
    model_path: Path | None = None,
) -> tuple[np.ndarray, float]:
    """Decode video → fused ROI RGB mean trace + approx fps."""
    import cv2

    from facehealth.landmarks.landmark_detector import LandmarkDetector
    from facehealth.roi.roi_extractor import fused_mean_rgb, load_roi_indices

    regions = load_roi_indices()
    model = model_path or Path("models/face_landmarker.task")
    det = LandmarkDetector(model)
    rgb_list: list[np.ndarray] = []
    try:
        cap = cv2.VideoCapture(str(clip.video))
        fps = float(cap.get(cv2.CAP_PROP_FPS) or 30.0)
        i = 0
        while len(rgb_list) < max_frames:
            ok, frame = cap.read()
            if not ok:
                break
            lms = det.detect(frame, i)
            i += 1
            if lms is None:
                continue
            fused = fused_mean_rgb(frame, lms, regions)
            if fused is None:
                continue
            rgb_list.append(np.asarray(fused[0], dtype=np.float64))
        cap.release()
    finally:
        det.close()
    if len(rgb_list) < 30:
        return np.zeros((0, 3), dtype=np.float64), 30.0
    return np.asarray(rgb_list, dtype=np.float64), fps


def true_hr_bpm(clip: UbfcClip) -> float:
    """Best available true HR for a clip."""
    gt = load_ubfc_gt(clip)
    if gt.hr_from_ppg is not None and 40.0 <= gt.hr_from_ppg <= 180.0:
        return float(gt.hr_from_ppg)
    if gt.sensor_hr is not None and gt.sensor_hr.size:
        return float(np.mean(gt.sensor_hr))
    return 72.0
