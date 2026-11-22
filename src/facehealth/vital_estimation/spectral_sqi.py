"""Spectral peak-ratio SQI for BVP (honest confidence)."""

from __future__ import annotations

import numpy as np


def sqi_from_bvp(bvp: np.ndarray, fs: float = 30.0, n_fft: int = 4096) -> float:
    """SNR-style SQI: peak vs rest of HR band (Hann leakage-safe)."""
    x = np.asarray(bvp, dtype=np.float64)
    if x.size < 32:
        return 0.0
    x = x - np.mean(x)
    std = float(np.std(x))
    if std < 1e-8:
        return 0.0
    x = (x / std) * np.hanning(x.size)
    spec = np.abs(np.fft.rfft(x, n=n_fft)) ** 2
    freqs = np.fft.rfftfreq(n_fft, d=1.0 / fs)
    mask = (freqs >= 0.70) & (freqs <= 3.00)
    if not np.any(mask):
        return 0.0
    band = spec[mask]
    k = int(np.argmax(band))
    peak = float(band[k])
    # exclude ±3 bins around peak as "signal"
    lo, hi = max(0, k - 3), min(len(band), k + 4)
    noise = np.concatenate([band[:lo], band[hi:]]) if hi > lo else band
    noise_floor = float(np.median(noise)) + 1e-12 if noise.size else 1e-12
    snr = peak / noise_floor
    # map SNR→[0,1]; clean sine ~ tens–hundreds, noise ~1
    return float(np.clip(np.log1p(snr) / np.log1p(80.0), 0.0, 1.0))


def hr_with_prior(
    bvp: np.ndarray,
    fs: float = 30.0,
    prior_hr: float | None = None,
    prior_weight: float = 0.35,
    n_fft: int = 8192,
) -> tuple[float | None, float]:
    """
    Padded FFT HR. If prior_hr (e.g. POS) is set, bias peak pick toward it —
    cuts octave / double-rate errors common on noisy webcams.
    """
    x = np.asarray(bvp, dtype=np.float64)
    if x.size < 32:
        return None, 0.0
    x = x - np.mean(x)
    std = float(np.std(x))
    if std < 1e-8:
        return None, 0.0
    x = (x / std) * np.hanning(x.size)
    spec = np.abs(np.fft.rfft(x, n=n_fft)) ** 2
    freqs = np.fft.rfftfreq(n_fft, d=1.0 / fs)
    mask = (freqs >= 0.70) & (freqs <= 3.00)
    if not np.any(mask):
        return None, 0.0
    band_spec = spec[mask].astype(np.float64)
    band_freqs = freqs[mask]
    if prior_hr is not None and 40.0 <= prior_hr <= 200.0:
        prior_f = prior_hr / 60.0
        # soft Gaussian boost around prior (and half/double to fight harmonics)
        for center, w in ((prior_f, 1.0), (prior_f * 0.5, 0.4), (prior_f * 2.0, 0.4)):
            band_spec = band_spec * (
                1.0 + prior_weight * w * np.exp(-0.5 * ((band_freqs - center) / 0.08) ** 2)
            )
    k = int(np.argmax(band_spec))
    if 0 < k < len(band_spec) - 1:
        y0, y1, y2 = np.log(band_spec[k - 1 : k + 2] + 1e-12)
        denom = y0 - 2.0 * y1 + y2
        delta = 0.5 * (y0 - y2) / denom if abs(denom) > 1e-12 else 0.0
        df = band_freqs[1] - band_freqs[0]
        peak = float(band_freqs[k]) + delta * df
    else:
        peak = float(band_freqs[k])
    sqi = sqi_from_bvp(bvp, fs=fs, n_fft=min(n_fft, 4096))
    return 60.0 * peak, sqi


def fuse_hrs(
    hr_a: float | None,
    sqi_a: float,
    hr_b: float | None,
    sqi_b: float,
    *,
    gate: float = 0.25,
) -> tuple[float | None, float, str]:
    """SQI-weighted fusion of two HR estimates. Returns (hr, sqi, source)."""
    cands: list[tuple[float, float, str]] = []
    if hr_a is not None and sqi_a >= gate:
        cands.append((hr_a, sqi_a, "physnet"))
    if hr_b is not None and sqi_b >= gate:
        cands.append((hr_b, sqi_b, "pos"))
    if not cands:
        return None, 0.0, "none"
    if len(cands) == 1:
        h, s, src = cands[0]
        return h, s, src
    (h0, s0, src0), (h1, s1, src1) = cands
    # If they disagree by >15 BPM, trust higher SQI only (avoid averaging junk)
    if abs(h0 - h1) > 15.0:
        return (h0, s0, src0) if s0 >= s1 else (h1, s1, src1)
    w0, w1 = s0 + 1e-6, s1 + 1e-6
    h = (h0 * w0 + h1 * w1) / (w0 + w1)
    return h, float(max(s0, s1)), "fusion"
