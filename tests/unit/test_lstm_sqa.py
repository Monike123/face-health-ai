"""LSTM-SQA synthetic curriculum + metrics."""

from __future__ import annotations

import numpy as np
import pytest

torch = pytest.importorskip("torch")

from facehealth.vital_estimation.lstm_sqa import (  # noqa: E402
    binary_metrics,
    make_synthetic_batch,
    train_lstm_sqa,
)


def test_synthetic_batch_shapes() -> None:
    x, y = make_synthetic_batch(8, 64)
    assert x.shape == (8, 64)
    assert y.shape == (8, 64)
    assert set(np.unique(y)).issubset({0.0, 0.3, 1.0}) or y.min() >= 0


def test_binary_metrics_auroc_ranking() -> None:
    pred = np.array([0.9, 0.8, 0.1, 0.2])
    target = np.array([1.0, 1.0, 0.0, 0.0])
    m = binary_metrics(pred, target)
    assert m["auroc"] >= 0.99
    assert m["precision"] > 0.99


def test_train_lstm_few_steps(tmp_path) -> None:
    out = tmp_path / "lstm.pt"
    path, metrics = train_lstm_sqa(out, steps=5, device=torch.device("cpu"))
    assert path.is_file()
    assert "accuracy" in metrics
