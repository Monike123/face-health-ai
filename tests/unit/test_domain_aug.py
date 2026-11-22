"""Domain randomization smoke."""

from __future__ import annotations

import pytest

torch = pytest.importorskip("torch")

from facehealth.deep_learning.processed_dataset import augment_rppg_batch  # noqa: E402


def test_domain_aug_preserves_shape() -> None:
    video = torch.randn(2, 3, 32, 24, 24)
    bvp = torch.randn(2, 32)
    for _ in range(20):
        v2, b2 = augment_rppg_batch(video, bvp, domain=True)
        assert v2.shape == video.shape
        assert b2.shape == bvp.shape


def test_domain_aug_blur_96() -> None:
    # Matches train shapes (regression for avg_pool reshape bug)
    video = torch.randn(2, 3, 128, 96, 96)
    bvp = torch.randn(2, 128)
    for _ in range(10):
        v2, b2 = augment_rppg_batch(video, bvp, domain=True)
        assert v2.shape == video.shape
        assert b2.shape == bvp.shape
