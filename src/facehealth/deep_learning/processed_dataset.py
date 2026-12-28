"""Processed .npz windows with AC/DC norm + dense stride (scarce-data PhysNet)."""

from __future__ import annotations

import random
from pathlib import Path

import numpy as np
import torch
import torch.nn.functional as F
from torch.utils.data import Dataset


def list_npz(dir_path: Path) -> list[Path]:
    return sorted(Path(dir_path).glob("*.npz"))


def loso_split(paths: list[Path], val_idx: int) -> tuple[list[Path], list[Path]]:
    if not paths:
        return [], []
    idx = int(val_idx) % len(paths)
    val = [paths[idx]]
    train = [p for i, p in enumerate(paths) if i != idx]
    return train, val


def _acdc_norm(video_cthw: np.ndarray) -> np.ndarray:
    """video (C,T,H,W) in 0..1 → AC/DC temporal norm per channel."""
    mu = video_cthw.mean(axis=1, keepdims=True)
    out: np.ndarray = ((video_cthw - mu) / (mu + 1e-6)).astype(np.float32)
    return out


class ProcessedRppgDataset(Dataset):
    """Dense stride windows — keeps one tensor per clip; indexes (clip, start) only."""

    def __init__(
        self,
        npz_paths: list[Path],
        frames: int = 128,
        stride: int = 16,
        max_frames: int = 2000,
        acdc: bool = True,
    ) -> None:
        self.frames = frames
        self.clips: list[tuple[np.ndarray, np.ndarray]] = []
        self.index: list[tuple[int, int]] = []  # (clip_i, start)
        for path in npz_paths:
            with np.load(path) as z:
                video = z["video"]  # T,H,W,3 uint8
                bvp = np.asarray(z["bvp"], dtype=np.float32).ravel()
            T = min(int(video.shape[0]), int(bvp.shape[0]), max_frames)
            video = video[:T]
            bvp = bvp[:T]
            if T < frames:
                continue
            v = np.transpose(video.astype(np.float32) / 255.0, (3, 0, 1, 2))
            if acdc:
                v = _acdc_norm(v)
            clip_i = len(self.clips)
            self.clips.append((v, bvp))
            for s in range(0, T - frames + 1, max(1, stride)):
                self.index.append((clip_i, s))

    def __len__(self) -> int:
        return len(self.index)

    def __getitem__(self, idx: int) -> tuple[torch.Tensor, torch.Tensor]:
        clip_i, s = self.index[idx]
        video, bvp = self.clips[clip_i]
        f = self.frames
        return (
            torch.from_numpy(video[:, s : s + f].copy()),
            torch.from_numpy(bvp[s : s + f].copy()),
        )


def augment_rppg_batch(
    video: torch.Tensor,
    bvp: torch.Tensor,
    *,
    domain: bool = True,
) -> tuple[torch.Tensor, torch.Tensor]:
    """
    rPPG-safe aug + optional webcam/mobile domain randomization.
    video: B,C,T,H,W (already AC/DC); bvp: B,T
    """
    bsz, _c, t, h, w = video.shape
    if random.random() < 0.5:
        video = torch.flip(video, dims=[-1])
    gain = torch.empty((bsz, 1, 1, 1, 1), device=video.device).uniform_(0.85, 1.15)
    video = video * gain
    if random.random() < 0.5:
        scale = random.uniform(0.85, 1.15)
        new_t = max(32, int(round(t * scale)))
        vid_res = F.interpolate(video, size=(new_t, h, w), mode="trilinear", align_corners=False)
        bvp_res = F.interpolate(
            bvp.unsqueeze(1), size=new_t, mode="linear", align_corners=False
        ).squeeze(1)
        if new_t >= t:
            start = random.randint(0, new_t - t)
            video = vid_res[:, :, start : start + t]
            bvp = bvp_res[:, start : start + t]
        else:
            video = F.interpolate(vid_res, size=(t, h, w), mode="trilinear", align_corners=False)
            bvp = F.interpolate(
                bvp_res.unsqueeze(1), size=t, mode="linear", align_corners=False
            ).squeeze(1)

    if not domain:
        return video, bvp

    # Photometric / sensor noise (webcam grain)
    if random.random() < 0.6:
        video = video + torch.randn_like(video) * random.uniform(0.01, 0.06)
    if random.random() < 0.4:
        gamma = random.uniform(0.7, 1.4)
        # AC/DC can be negative — soft gamma on shifted signal
        video = torch.sign(video) * (video.abs() + 1e-4).pow(gamma)
    if random.random() < 0.35:
        # color temperature: scale channels differently
        tint = torch.empty((bsz, 3, 1, 1, 1), device=video.device).uniform_(0.85, 1.15)
        video = video * tint
    if random.random() < 0.3:
        # JPEG-like blur — keep HxW (k=2+pad changes size; interpolate back)
        k = random.choice([2, 3])
        flat = video.reshape(bsz, -1, h, w)
        blur = F.avg_pool2d(flat, k, stride=1, padding=k // 2)
        if blur.shape[-2:] != (h, w):
            blur = F.interpolate(blur, size=(h, w), mode="bilinear", align_corners=False)
        video = blur.reshape(bsz, _c, t, h, w)

    # 50/60 Hz illumination flicker on global offset
    if random.random() < 0.4:
        hz = random.choice([50.0, 60.0])
        amp = random.uniform(0.02, 0.08)
        tt = torch.arange(t, device=video.device, dtype=video.dtype) / 30.0
        flick = (amp * torch.sin(2 * 3.14159265 * hz * tt)).view(1, 1, t, 1, 1)
        video = video + flick

    # FPS jitter: drop or duplicate a few frames
    if random.random() < 0.35:
        idx = list(range(t))
        for _ in range(random.randint(1, 3)):
            i = random.randint(1, t - 2)
            if random.random() < 0.5:
                idx[i] = idx[i - 1]  # dup
            else:
                idx[i] = idx[i + 1]  # drop-ish
        idx_t = torch.tensor(idx, device=video.device, dtype=torch.long)
        video = video.index_select(2, idx_t)
        bvp = bvp.index_select(1, idx_t)

    # Spatial crop jitter ±5% then resize back
    if random.random() < 0.4 and h >= 16 and w >= 16:
        mh, mw = max(1, int(h * 0.05)), max(1, int(w * 0.05))
        y0 = random.randint(0, mh)
        x0 = random.randint(0, mw)
        y1 = h - random.randint(0, mh)
        x1 = w - random.randint(0, mw)
        if y1 > y0 + 8 and x1 > x0 + 8:
            crop = video[:, :, :, y0:y1, x0:x1]
            video = F.interpolate(crop, size=(t, h, w), mode="trilinear", align_corners=False)

    return video, bvp
