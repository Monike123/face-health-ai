"""Offline MediaPipe / SCAMPS → data/processed/*.npz for PhysNet (no decode in train loop)."""

from __future__ import annotations

import argparse
from pathlib import Path

import cv2
import numpy as np
from scipy.signal import butter, filtfilt

ROOT = Path(__file__).resolve().parents[1]


def _bandpass_zscore(x: np.ndarray, fs: float, lo: float = 0.7, hi: float = 3.0) -> np.ndarray:
    x = np.asarray(x, dtype=np.float64).ravel()
    if x.size < 30:
        z = x - x.mean()
        return (z / (z.std() + 1e-6)).astype(np.float32)
    nyq = 0.5 * fs
    b, a = butter(3, [lo / nyq, hi / nyq], btype="band")
    y = filtfilt(b, a, x)
    y = y - y.mean()
    return (y / (y.std() + 1e-6)).astype(np.float32)


def _crop_face_bgr(bgr: np.ndarray, lms: np.ndarray, pad: float = 0.05) -> np.ndarray:
    xs, ys = lms[:, 0], lms[:, 1]
    x0, x1 = float(xs.min()), float(xs.max())
    y0, y1 = float(ys.min()), float(ys.max())
    bw, bh = x1 - x0, y1 - y0
    x0 -= pad * bw
    x1 += pad * bw
    y0 -= pad * bh
    y1 += pad * bh
    h, w = bgr.shape[:2]
    x0i, y0i = max(0, int(x0)), max(0, int(y0))
    x1i, y1i = min(w, int(x1)), min(h, int(y1))
    if x1i <= x0i or y1i <= y0i:
        return bgr
    return bgr[y0i:y1i, x0i:x1i]


def prepare_ubfc(
    raw_root: Path,
    out_dir: Path,
    size: int = 96,
    max_frames: int = 2000,
) -> int:
    from facehealth.datasets.ubfc import discover_ubfc_clips, load_ubfc_gt
    from facehealth.landmarks.landmark_detector import LandmarkDetector

    out_dir.mkdir(parents=True, exist_ok=True)
    model = ROOT / "models" / "face_landmarker.task"
    n = 0
    for clip in discover_ubfc_clips(raw_root):
        # Fresh detector per clip — MediaPipe VIDEO timestamps must be monotonic
        det = LandmarkDetector(model)
        try:
            gt = load_ubfc_gt(clip)
            cap = cv2.VideoCapture(str(clip.video))
            fps = float(cap.get(cv2.CAP_PROP_FPS) or 30.0)
            frames: list[np.ndarray] = []
            i = 0
            while len(frames) < max_frames:
                ok, bgr = cap.read()
                if not ok:
                    break
                ts_ms = int(round(i * 1000.0 / fps))
                lms = det.detect(bgr, ts_ms)
                i += 1
                if lms is None:
                    continue
                crop = _crop_face_bgr(bgr, lms)
                rgb = cv2.cvtColor(crop, cv2.COLOR_BGR2RGB)
                rgb = cv2.resize(rgb, (size, size), interpolation=cv2.INTER_AREA)
                frames.append(rgb.astype(np.uint8))
            cap.release()
        finally:
            det.close()
        if len(frames) < 64:
            print(f"skip {clip.name}: {len(frames)} frames")
            continue
        video = np.stack(frames, axis=0)
        T = video.shape[0]
        t_vid = np.arange(T) / fps
        if gt.t_sec.size >= 2:
            t_gt = gt.t_sec - float(gt.t_sec[0])
            ppg = np.interp(t_vid, t_gt, gt.ppg)
        else:
            ppg = np.resize(gt.ppg, T)
        bvp = _bandpass_zscore(ppg, fps)
        out = out_dir / f"{clip.name}.npz"
        np.savez_compressed(out, video=video, bvp=bvp, fps=np.float32(fps), name=clip.name)
        print(f"wrote {out} T={T}")
        n += 1
    return n


def prepare_pure(
    raw_root: Path,
    out_dir: Path,
    size: int = 96,
    max_frames: int = 2000,
) -> int:
    """Prepare PURE clips → npz (same schema as UBFC). No-op if folder empty."""
    from facehealth.datasets.pure import discover_pure_clips, load_pure_ppg
    from facehealth.landmarks.landmark_detector import LandmarkDetector

    if not raw_root.is_dir():
        print(f"PURE raw missing: {raw_root}")
        print("Request access — see docs/datasets/REQUEST_EMAILS.md")
        return 0
    clips = discover_pure_clips(raw_root)
    if not clips:
        print(f"No PURE avi+json under {raw_root}")
        return 0
    out_dir.mkdir(parents=True, exist_ok=True)
    model = ROOT / "models" / "face_landmarker.task"
    n = 0
    for clip in clips:
        det = LandmarkDetector(model)
        try:
            t_gt, ppg = load_pure_ppg(clip.meta)
            cap = cv2.VideoCapture(str(clip.video))
            fps = float(cap.get(cv2.CAP_PROP_FPS) or 30.0)
            frames: list[np.ndarray] = []
            i = 0
            while len(frames) < max_frames:
                ok, bgr = cap.read()
                if not ok:
                    break
                ts_ms = int(round(i * 1000.0 / fps))
                lms = det.detect(bgr, ts_ms)
                i += 1
                if lms is None:
                    continue
                crop = _crop_face_bgr(bgr, lms)
                rgb = cv2.cvtColor(crop, cv2.COLOR_BGR2RGB)
                rgb = cv2.resize(rgb, (size, size), interpolation=cv2.INTER_AREA)
                frames.append(rgb.astype(np.uint8))
            cap.release()
        except Exception as e:
            print(f"skip {clip.name}: {e}")
            continue
        finally:
            det.close()
        if len(frames) < 64:
            print(f"skip {clip.name}: {len(frames)} frames")
            continue
        video = np.stack(frames, axis=0)
        T = video.shape[0]
        t_vid = np.arange(T) / fps
        ppg_i = np.interp(t_vid, t_gt, ppg)
        bvp = _bandpass_zscore(ppg_i, fps)
        out = out_dir / f"{clip.name}.npz"
        np.savez_compressed(out, video=video, bvp=bvp, fps=np.float32(fps), name=clip.name)
        print(f"wrote {out} T={T}")
        n += 1
    return n


def prepare_scamps(raw_root: Path, out_dir: Path, size: int = 96) -> int:
    import h5py

    out_dir.mkdir(parents=True, exist_ok=True)
    mats = sorted(raw_root.glob("**/*.mat"))
    n = 0
    for mat in mats:
        with h5py.File(mat, "r") as f:
            # Xsub: (3, H, W, T) face-ish crop
            if "Xsub" not in f or "d_ppg" not in f:
                print(f"skip {mat.name}: missing Xsub/d_ppg")
                continue
            xsub = np.array(f["Xsub"])  # 3,H,W,T
            ppg = np.array(f["d_ppg"]).ravel()
        # → T,H,W,3
        video = np.transpose(xsub, (3, 1, 2, 0))
        T = min(video.shape[0], ppg.shape[0])
        video = video[:T]
        ppg = ppg[:T]
        # SCAMPS often 0..1 float
        if video.dtype != np.uint8:
            vmax = float(np.nanmax(video)) if video.size else 1.0
            if vmax <= 1.5:
                video = np.clip(video * 255.0, 0, 255).astype(np.uint8)
            else:
                video = np.clip(video, 0, 255).astype(np.uint8)
        resized = np.stack(
            [cv2.resize(video[t], (size, size), interpolation=cv2.INTER_AREA) for t in range(T)],
            axis=0,
        )
        fps = 30.0
        bvp = _bandpass_zscore(ppg, fps)
        name = mat.stem
        out = out_dir / f"{name}.npz"
        np.savez_compressed(out, video=resized, bvp=bvp, fps=np.float32(fps), name=name)
        print(f"wrote {out} T={T}")
        n += 1
    return n


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--ubfc-raw", type=Path, default=ROOT / "data/raw/UBFC-rPPG")
    ap.add_argument("--scamps-raw", type=Path, default=ROOT / "data/raw/SCAMPS")
    ap.add_argument("--pure-raw", type=Path, default=ROOT / "data/raw/PURE")
    ap.add_argument("--ubfc-out", type=Path, default=ROOT / "data/processed/ubfc_d1")
    ap.add_argument("--scamps-out", type=Path, default=ROOT / "data/processed/scamps")
    ap.add_argument("--pure-out", type=Path, default=ROOT / "data/processed/pure")
    ap.add_argument("--size", type=int, default=96)
    ap.add_argument("--skip-ubfc", action="store_true")
    ap.add_argument("--skip-scamps", action="store_true")
    ap.add_argument("--skip-pure", action="store_true")
    args = ap.parse_args()
    if not args.skip_ubfc:
        n = prepare_ubfc(args.ubfc_raw, args.ubfc_out, size=args.size)
        print(f"UBFC clips prepared: {n}")
    if not args.skip_scamps:
        n = prepare_scamps(args.scamps_raw, args.scamps_out, size=args.size)
        print(f"SCAMPS clips prepared: {n}")
    if not args.skip_pure:
        n = prepare_pure(args.pure_raw, args.pure_out, size=args.size)
        print(f"PURE clips prepared: {n}")


if __name__ == "__main__":
    main()
