"""Spectral SQI + fusion helpers."""

from __future__ import annotations

import numpy as np

from facehealth.vital_estimation.spectral_sqi import fuse_hrs, hr_with_prior, sqi_from_bvp


def test_sqi_clean_above_noise() -> None:
    t = np.arange(180) / 30.0
    clean = np.sin(2 * np.pi * 1.2 * t)
    noise = np.random.randn(180)
    assert sqi_from_bvp(clean) > sqi_from_bvp(noise)


def test_hr_with_prior_near_true() -> None:
    t = np.arange(256) / 30.0
    hr_true = 72.0
    sig = np.sin(2 * np.pi * (hr_true / 60.0) * t)
    hr, sqi = hr_with_prior(sig, fs=30.0, prior_hr=70.0)
    assert hr is not None
    assert abs(hr - hr_true) < 2.0
    assert sqi > 0.2


def test_fuse_disagreement_picks_higher_sqi() -> None:
    hr, sqi, src = fuse_hrs(60.0, 0.9, 110.0, 0.3, gate=0.2)
    assert hr == 60.0 and src == "physnet" and sqi == 0.9
