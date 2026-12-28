"""
Offline webcam PhysNet HUD (accuracy path: TTA + POS prior + SQI fusion + LSTM gate).

  python -m facehealth.deep_learning.infer_physnet_live
  python -m facehealth.deep_learning.infer_physnet_live \\
      --ckpt models/checkpoints/physnet_ubfc_best.pt
"""

from __future__ import annotations

import argparse
from collections import deque
from pathlib import Path

import cv2
import numpy as np
import torch

from facehealth.capture.video_capture import VideoCapture
from facehealth.classical.pos_algorithm import pos_stream
from facehealth.deep_learning.physnet_model import load_physnet_state
from facehealth.landmarks.landmark_detector import LandmarkDetector
from facehealth.roi.roi_extractor import fused_mean_rgb, load_roi_indices
from facehealth.utils.config_manager import load_config
from facehealth.utils.logger import get_logger, setup_logging
from facehealth.vital_estimation.filter_bank import bandpass
from facehealth.vital_estimation.hr_estimator import hr_from_rgb
from facehealth.vital_estimation.lstm_sqa import load_lstm_sqa, score_bvp
from facehealth.vital_estimation.spectral_sqi import fuse_hrs, hr_with_prior, sqi_from_bvp

log = get_logger("facehealth.infer_physnet_live")
ROOT = Path(__file__).resolve().parents[3]


def _crop_face(bgr: np.ndarray, lms: np.ndarray, pad: float = 0.05, size: int = 96) -> np.ndarray:
    xs, ys = lms[:, 0], lms[:, 1]
    x0, x1 = float(xs.min()), float(xs.max())
    y0, y1 = float(ys.min()), float(ys.max())
    bw, bh = max(1.0, x1 - x0), max(1.0, y1 - y0)
    x0 -= pad * bw
    x1 += pad * bw
    y0 -= pad * bh
    y1 += pad * bh
    h, w = bgr.shape[:2]
    x0i, y0i = max(0, int(x0)), max(0, int(y0))
    x1i, y1i = min(w, int(x1)), min(h, int(y1))
    crop = bgr[y0i:y1i, x0i:x1i] if x1i > x0i and y1i > y0i else bgr
    rgb = cv2.cvtColor(crop, cv2.COLOR_BGR2RGB)
    return cv2.resize(rgb, (size, size), interpolation=cv2.INTER_AREA)


def _acdc_clip(video_thwc: np.ndarray) -> np.ndarray:
    """(T,H,W,3) uint8/float → (1,3,T,H,W) AC/DC float32."""
    v = video_thwc.astype(np.float32) / 255.0
    v = np.transpose(v, (3, 0, 1, 2))  # C,T,H,W
    mu = v.mean(axis=1, keepdims=True)
    v = (v - mu) / (mu + 1e-6)
    out: np.ndarray = np.asarray(v[np.newaxis], dtype=np.float32)
    return out


def load_model(ckpt: Path, device: torch.device) -> torch.nn.Module:
    blob = torch.load(ckpt, map_location=device, weights_only=False)
    return load_physnet_state(blob, device)


@torch.no_grad()
def infer_bvp_tta(
    model: torch.nn.Module,
    clip_thwc: np.ndarray,
    device: torch.device,
) -> np.ndarray:
    """Average forward + horizontal-flip TTA for stabler BVP."""
    x = torch.from_numpy(_acdc_clip(clip_thwc)).to(device)
    y0 = model(x).squeeze(0).float().cpu().numpy()
    x_flip = torch.flip(x, dims=[-1])
    y1 = model(x_flip).squeeze(0).float().cpu().numpy()
    out: np.ndarray = 0.5 * (y0 + y1)
    return out


def _draw_hud_panel(frame: np.ndarray, rows: list[tuple[str, str]]) -> None:
    pad, row_h, label_w = 10, 26, 130
    panel_w = 340
    panel_h = pad * 2 + row_h * len(rows)
    x0, y0 = 8, 8
    overlay = frame.copy()
    cv2.rectangle(overlay, (x0, y0), (x0 + panel_w, y0 + panel_h), (20, 20, 20), -1)
    cv2.addWeighted(overlay, 0.72, frame, 0.28, 0, frame)
    cv2.rectangle(frame, (x0, y0), (x0 + panel_w, y0 + panel_h), (80, 80, 80), 1)
    font = cv2.FONT_HERSHEY_SIMPLEX
    for i, (label, value) in enumerate(rows):
        y = y0 + pad + (i + 1) * row_h - 6
        cv2.putText(frame, label, (x0 + 8, y), font, 0.50, (180, 180, 180), 1, cv2.LINE_AA)
        cv2.putText(
            frame, value, (x0 + 8 + label_w, y), font, 0.55, (240, 240, 240), 1, cv2.LINE_AA
        )


def run(
    ckpt: Path,
    source: int = 0,
    frames: int = 128,
    size: int = 96,
    model_path: Path = Path("models/face_landmarker.task"),
    lstm_ckpt: Path | None = None,
    sqi_gate: float | None = None,
    prior_weight: float | None = None,
    lstm_gate: float | None = None,
) -> None:
    setup_logging()
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    log.info("device=%s ckpt=%s", device, ckpt)
    model = load_model(ckpt, device)
    lstm_path = lstm_ckpt or (ROOT / "models/checkpoints/lstm_sqa.pt")
    lstm = load_lstm_sqa(lstm_path, device)
    cfg = load_config()
    # Phase 5 defaults — prefer physnet_config if present
    try:
        import yaml

        pcfg = yaml.safe_load((ROOT / "configs/physnet_config.yaml").read_text(encoding="utf-8"))
    except Exception:
        pcfg = {}
    sqi_gate = float(sqi_gate if sqi_gate is not None else pcfg.get("sqi_gate", 0.30))
    prior_weight = float(
        prior_weight if prior_weight is not None else pcfg.get("pos_prior_weight", 0.35)
    )
    lstm_gate = float(lstm_gate if lstm_gate is not None else pcfg.get("lstm_gate", 0.45))
    regions = load_roi_indices()
    crop_buf: deque[np.ndarray] = deque(maxlen=frames)
    rgb_buf: deque[np.ndarray] = deque(maxlen=int(cfg.sample_rate_hz * 10))
    hr_hist: deque[float] = deque(maxlen=5)
    phys_hr: float | None = None
    phys_sqi = 0.0
    pos_hr: float | None = None
    pos_sqi = 0.0
    fused_hr: float | None = None
    fused_src = "none"
    lstm_q = 0.0
    t0_ms: int | None = None
    last_infer = 0
    n_px = 0

    with VideoCapture(source, cfg.capture.width, cfg.capture.height) as cap:
        det = LandmarkDetector(model_path)
        try:
            log.info("PhysNet live (accuracy) — press q to quit. Wellness only.")
            while True:
                pkt = cap.read()
                if pkt is None:
                    break
                if t0_ms is None:
                    t0_ms = int(pkt.t_host_s * 1000)
                ts = int(pkt.t_host_s * 1000) - t0_ms
                display = pkt.bgr.copy()
                status = "no face"
                lms = det.detect(pkt.bgr, ts)
                if lms is not None:
                    crop = _crop_face(pkt.bgr, lms, size=size)
                    crop_buf.append(crop)
                    fused = fused_mean_rgb(pkt.bgr, lms, regions)
                    if fused is not None:
                        rgb, n_px, polys = fused
                        rgb_buf.append(rgb)
                        for poly in polys:
                            cv2.polylines(display, [poly], True, (80, 220, 80), 1)
                        status = "tracking"
                        if len(rgb_buf) >= int(cfg.sample_rate_hz * 5):
                            pos_hr, _, _ = hr_from_rgb(
                                np.asarray(rgb_buf, dtype=np.float64), cfg
                            )
                            bvp_pos = pos_stream(np.asarray(rgb_buf, dtype=np.float64))
                            bvp_pos = bandpass(bvp_pos, float(cfg.sample_rate_hz), 0.7, 3.0)
                            pos_sqi = sqi_from_bvp(bvp_pos, fs=float(cfg.sample_rate_hz))
                    if len(crop_buf) >= frames and ts - last_infer > 500:
                        clip = np.stack(list(crop_buf), axis=0)
                        bvp = infer_bvp_tta(model, clip, device)
                        bvp_f = bandpass(bvp, 30.0, 0.7, 3.0)
                        phys_hr, phys_sqi = hr_with_prior(
                            bvp_f,
                            fs=30.0,
                            prior_hr=pos_hr,
                            prior_weight=prior_weight,
                        )
                        if lstm is not None:
                            lstm_q = score_bvp(lstm, bvp_f, device)
                            if lstm_q < lstm_gate:
                                phys_hr = None
                        fused_hr, fused_sqi, fused_src = fuse_hrs(
                            phys_hr, phys_sqi, pos_hr, pos_sqi, gate=sqi_gate
                        )
                        if fused_hr is not None:
                            hr_hist.append(fused_hr)
                            fused_hr = float(np.median(list(hr_hist)))
                            phys_sqi = fused_sqi
                        last_infer = ts
                else:
                    status = "no face"
                    phys_hr = None
                    fused_hr = None
                    hr_hist.clear()

                rows = [
                    ("FaceHealth", "wellness only"),
                    ("Fused BPM", f"{fused_hr:.0f}" if fused_hr is not None else "--"),
                    ("Source", fused_src),
                    ("PhysNet BPM", f"{phys_hr:.0f}" if phys_hr is not None else "--"),
                    ("PhysNet SQI", f"{phys_sqi:.2f}"),
                    ("POS BPM", f"{pos_hr:.0f}" if pos_hr is not None else "--"),
                    ("POS SQI", f"{pos_sqi:.2f}"),
                    ("LSTM Q", f"{lstm_q:.2f}" if lstm is not None else "n/a"),
                    ("Buf", f"{len(crop_buf)}/{frames}"),
                    ("Skin px", str(n_px)),
                    ("Status", status),
                    ("Device", str(device)),
                    ("Quit", "press q"),
                ]
                _draw_hud_panel(display, rows)
                cv2.imshow("FaceHealth PhysNet (offline)", display)
                if cv2.waitKey(1) & 0xFF == ord("q"):
                    break
        finally:
            det.close()
            cv2.destroyAllWindows()


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument(
        "--ckpt",
        type=Path,
        default=ROOT / "models/checkpoints/physnet_ubfc_best.pt",
    )
    ap.add_argument("--lstm-ckpt", type=Path, default=None)
    ap.add_argument("--source", type=int, default=0)
    ap.add_argument("--frames", type=int, default=128)
    ap.add_argument("--size", type=int, default=96)
    ap.add_argument("--sqi-gate", type=float, default=None)
    ap.add_argument("--lstm-gate", type=float, default=None)
    ap.add_argument("--prior-weight", type=float, default=None)
    args = ap.parse_args()
    if not args.ckpt.is_file():
        raise SystemExit(f"Missing checkpoint: {args.ckpt}")
    run(
        args.ckpt,
        source=args.source,
        frames=args.frames,
        size=args.size,
        lstm_ckpt=args.lstm_ckpt,
        sqi_gate=args.sqi_gate,
        lstm_gate=args.lstm_gate,
        prior_weight=args.prior_weight,
    )


if __name__ == "__main__":
    main()
