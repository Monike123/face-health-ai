"""Training losses for rPPG models."""

from __future__ import annotations

import torch
import torch.nn as nn
import torch.nn.functional as F


class NegPearsonLoss(nn.Module):
    """1 - Pearson correlation between predicted and GT BVP."""

    def forward(self, pred: torch.Tensor, target: torch.Tensor) -> torch.Tensor:
        pred = pred.reshape(pred.shape[0], -1).float()
        target = target.reshape(target.shape[0], -1).float()
        pred = pred - pred.mean(dim=1, keepdim=True)
        target = target - target.mean(dim=1, keepdim=True)
        num = (pred * target).sum(dim=1)
        den = pred.norm(dim=1) * target.norm(dim=1) + 1e-8
        out: torch.Tensor = (1.0 - num / den).mean()
        return out


class HybridRppgLoss(nn.Module):
    """NegPearson + spectral KL + 2nd-harmonic alignment (precision on HR peaks)."""

    def __init__(
        self,
        fs: float = 30.0,
        alpha: float = 0.5,
        harmonic: float = 0.15,
        n_fft: int = 2048,
    ) -> None:
        super().__init__()
        self.pearson = NegPearsonLoss()
        self.fs = fs
        self.alpha = alpha
        self.harmonic = harmonic
        self.n_fft = n_fft

    def forward(self, pred: torch.Tensor, target: torch.Tensor) -> torch.Tensor:
        pred_f = pred.float()
        target_f = target.float()
        loss_time = self.pearson(pred_f, target_f)

        p_norm = (pred_f - pred_f.mean(dim=-1, keepdim=True)) / (
            pred_f.std(dim=-1, keepdim=True) + 1e-6
        )
        t_norm = (target_f - target_f.mean(dim=-1, keepdim=True)) / (
            target_f.std(dim=-1, keepdim=True) + 1e-6
        )
        win = torch.hann_window(p_norm.shape[-1], device=p_norm.device, dtype=torch.float32)
        p_fft = torch.abs(torch.fft.rfft(p_norm * win, n=self.n_fft, dim=-1)) ** 2
        t_fft = torch.abs(torch.fft.rfft(t_norm * win, n=self.n_fft, dim=-1)) ** 2
        freqs = torch.fft.rfftfreq(self.n_fft, d=1.0 / self.fs, device=p_norm.device)
        band = (freqs >= 0.70) & (freqs <= 3.00)
        p_b = p_fft[:, band]
        t_b = t_fft[:, band]
        p_band = F.softmax(p_b / (p_b.max(dim=-1, keepdim=True)[0] + 1e-6) * 10.0, dim=-1)
        t_band = F.softmax(t_b / (t_b.max(dim=-1, keepdim=True)[0] + 1e-6) * 10.0, dim=-1)
        loss_freq = F.kl_div((p_band + 1e-8).log(), t_band, reduction="batchmean")

        # Encourage energy at GT fundamental + 2nd harmonic bins
        loss_harm = pred_f.new_tensor(0.0)
        if self.harmonic > 0:
            t_f = freqs[band]
            t_peak = t_f[t_b.argmax(dim=-1)]  # B
            # soft mask around f0 and 2*f0
            f0 = t_peak.unsqueeze(-1)
            mask = torch.exp(-0.5 * ((t_f.unsqueeze(0) - f0) / 0.06) ** 2)
            mask2 = torch.exp(-0.5 * ((t_f.unsqueeze(0) - 2.0 * f0) / 0.08) ** 2)
            p_n = p_b / (p_b.sum(dim=-1, keepdim=True) + 1e-8)
            loss_harm = 1.0 - (p_n * (mask + 0.5 * mask2)).sum(dim=-1).mean()

        out: torch.Tensor = loss_time + self.alpha * loss_freq + self.harmonic * loss_harm
        return out
