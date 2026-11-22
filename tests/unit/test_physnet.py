"""PhysNet forward + NegPearson shape tests (CPU)."""

import pytest

torch = pytest.importorskip("torch")  # ml extra; CI installs dev+api only

from facehealth.deep_learning.losses import HybridRppgLoss, NegPearsonLoss  # noqa: E402
from facehealth.deep_learning.physnet_model import PhysNet  # noqa: E402
from facehealth.deep_learning.synthetic_dataset import SyntheticRppgDataset  # noqa: E402


def test_physnet_forward() -> None:
    model = PhysNet(frames=32, base_channels=16, gated_tcn=True, motion_stem=True)
    x = torch.randn(2, 3, 32, 36, 36)
    y = model(x)
    assert y.shape == (2, 32)


def test_physnet_legacy_compact() -> None:
    model = PhysNet(frames=32, base_channels=16, gated_tcn=False, motion_stem=False)
    y = model(torch.randn(1, 3, 32, 36, 36))
    assert y.shape == (1, 32)


def test_physnet_ssm_and_phase_heads() -> None:
    x = torch.randn(1, 3, 32, 36, 36)
    ssm = PhysNet(frames=32, base_channels=16, temporal_mode="ssm")
    phase = PhysNet(frames=32, base_channels=16, temporal_mode="phase")
    assert ssm(x).shape == (1, 32)
    assert phase(x).shape == (1, 32)


def test_neg_pearson_range() -> None:
    loss = NegPearsonLoss()
    a = torch.randn(4, 64)
    v = loss(a, a)
    assert float(v) < 0.05
    v2 = loss(a, -a)
    assert float(v2) > 1.5


def test_synthetic_dataset() -> None:
    ds = SyntheticRppgDataset(n=2, t=32, h=24, w=24)
    video, bvp = ds[0]
    assert video.shape == (3, 32, 24, 24)
    assert bvp.shape == (32,)


def test_hybrid_loss_finite() -> None:
    loss = HybridRppgLoss(fs=30.0, alpha=0.5, n_fft=512)
    pred = torch.randn(2, 64)
    target = pred + 0.1 * torch.randn(2, 64)
    v = loss(pred, target)
    assert torch.isfinite(v)
    assert float(v) > 0.0
