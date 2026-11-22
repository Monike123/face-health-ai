"""PyTorch windows from UBFC face crops + resampled contact PPG."""

from __future__ import annotations

from pathlib import Path

import cv2
import numpy as np
import torch
from torch.utils.data import Dataset

from facehealth.datasets.ubfc import UbfcClip, discover_ubfc_clips, load_ubfc_gt


def subject_split(
    clips: list[UbfcClip],
    seed: int = 42,
    train_frac: float = 0.7,
    val_frac: float = 0.15,
) -> dict[str, list[UbfcClip]]:
    rng = np.random.default_rng(seed)
    order = list(clips)
    rng.shuffle(order)
    n = len(order)
    n_train = max(1, int(round(n * train_frac)))
    n_val = max(1, int(round(n * val_frac))) if n >= 3 else 0
    if n_train + n_val >= n:
        n_val = max(0, n - n_train - 1)
    train = order[:n_train]
    val = order[n_train : n_train + n_val]
    test = order[n_train + n_val :] or order[-1:]
    return {"train": train, "val": val, "test": test}


def _face_crop_bgr(frame: np.ndarray) -> np.ndarray:
    """Cheap center face crop (no MediaPipe) for training throughput."""
    h, w = frame.shape[:2]
    side = int(min(h, w) * 0.55)
    cy, cx = h // 2, w // 2
    y0 = max(0, cy - side // 2)
    x0 = max(0, cx - side // 2)
    crop = frame[y0 : y0 + side, x0 : x0 + side]
    if crop.size == 0:
        return frame
    return crop


def _load_clip_tensors(
    clip: UbfcClip,
    frames: int,
    h: int,
    w: int,
    max_frames: int,
) -> tuple[np.ndarray, np.ndarray] | None:
    """Return video float32 (3,T,H,W) in 0..1 and BVP length T."""
    gt = load_ubfc_gt(clip)
    cap = cv2.VideoCapture(str(clip.video))
    fps = float(cap.get(cv2.CAP_PROP_FPS) or 30.0)
    imgs: list[np.ndarray] = []
    while len(imgs) < max_frames:
        ok, bgr = cap.read()
        if not ok:
            break
        crop = _face_crop_bgr(bgr)
        rgb = cv2.cvtColor(crop, cv2.COLOR_BGR2RGB)
        rgb = cv2.resize(rgb, (w, h), interpolation=cv2.INTER_AREA)
        imgs.append(rgb.astype(np.float32) / 255.0)
    cap.release()
    if len(imgs) < frames:
        return None
    video = np.stack(imgs, axis=0)  # T,H,W,3
    T = video.shape[0]
    # Resample PPG onto video timeline
    if gt.t_sec.size >= 2:
        t_vid = np.arange(T) / fps
        t_gt = gt.t_sec - float(gt.t_sec[0])
        ppg = np.interp(t_vid, t_gt, gt.ppg)
    else:
        ppg = np.resize(gt.ppg, T).astype(np.float64)
    ppg = (ppg - ppg.mean()) / (ppg.std() + 1e-6)
    video = np.transpose(video, (3, 0, 1, 2))  # 3,T,H,W
    return video.astype(np.float32), ppg.astype(np.float32)


class UbfcWindowDataset(Dataset):
    """Sliding/random windows of length `frames` from selected clips."""

    def __init__(
        self,
        clips: list[UbfcClip],
        frames: int = 64,
        height: int = 36,
        width: int = 36,
        windows_per_clip: int = 8,
        max_frames_per_clip: int = 900,
        seed: int = 0,
    ) -> None:
        self.frames = frames
        self.windows: list[tuple[np.ndarray, np.ndarray]] = []
        rng = np.random.default_rng(seed)
        for clip in clips:
            loaded = _load_clip_tensors(clip, frames, height, width, max_frames_per_clip)
            if loaded is None:
                continue
            video, bvp = loaded
            T = video.shape[1]
            if T < frames:
                continue
            starts = (
                [0]
                if T == frames
                else sorted(
                    {
                        int(x)
                        for x in rng.integers(0, T - frames + 1, size=windows_per_clip)
                    }
                )
            )
            for s in starts:
                self.windows.append((video[:, s : s + frames], bvp[s : s + frames]))

    def __len__(self) -> int:
        return len(self.windows)

    def __getitem__(self, idx: int) -> tuple[torch.Tensor, torch.Tensor]:
        v, b = self.windows[idx]
        return torch.from_numpy(v.copy()), torch.from_numpy(b.copy())


def load_ubfc_root(root: Path) -> list[UbfcClip]:
    return discover_ubfc_clips(root)
