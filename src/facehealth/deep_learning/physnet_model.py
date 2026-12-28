"""
PhysNet-style 3D CNN + temporal heads:
  - gated_tcn (default, PHASE-inspired)
  - ssm (edge State-Space style mixer, no mamba CUDA dep)
  - phase (deeper physics-gated TCN stack)
"""

from __future__ import annotations

from typing import Literal

import torch
import torch.nn as nn
import torch.nn.functional as F

TemporalMode = Literal["tcn", "ssm", "phase", "none"]


class GatedTCNBlock(nn.Module):
    """Dilated temporal conv with gating (damped-oscillator discrete form)."""

    def __init__(self, channels: int, kernel: int = 5, dilation: int = 1) -> None:
        super().__init__()
        pad = (kernel - 1) * dilation // 2
        self.conv = nn.Conv1d(channels, channels * 2, kernel, padding=pad, dilation=dilation)
        self.norm = nn.BatchNorm1d(channels)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        y = self.conv(x)
        if y.shape[-1] != x.shape[-1]:
            y = y[..., : x.shape[-1]]
        a, b = y.chunk(2, dim=1)
        out: torch.Tensor = self.norm(x + torch.tanh(a) * torch.sigmoid(b))
        return out


class EdgeSSMBlock(nn.Module):
    """
    Linear-time temporal mixer (RhythmMamba/ME-rPPG inspired, ONNX-friendly).
    Depthwise conv + gated residual — no external mamba-ssm dependency.
    """

    def __init__(self, channels: int) -> None:
        super().__init__()
        self.norm = nn.LayerNorm(channels)
        self.in_proj = nn.Linear(channels, channels * 2)
        self.dw = nn.Conv1d(channels, channels, kernel_size=3, padding=1, groups=channels)
        self.out_proj = nn.Linear(channels, channels)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        # x: B,C,T → mix over T
        b, c, t = x.shape
        h = x.transpose(1, 2)  # B,T,C
        h = self.norm(h)
        u, v = self.in_proj(h).chunk(2, dim=-1)
        u = F.silu(u)
        # depthwise over time
        v_t = self.dw(v.transpose(1, 2)).transpose(1, 2)
        y = self.out_proj(u * F.silu(v_t))
        out: torch.Tensor = x + y.transpose(1, 2)
        return out


class PhysNet(nn.Module):
    """Maps video (B,3,T,H,W) → BVP (B,T)."""

    def __init__(
        self,
        frames: int = 128,
        base_channels: int = 32,
        gated_tcn: bool = True,
        motion_stem: bool = True,
        temporal_mode: TemporalMode = "tcn",
    ) -> None:
        super().__init__()
        self.frames = frames
        self.base_channels = base_channels
        self.gated_tcn = gated_tcn
        self.motion_stem = motion_stem
        self.temporal_mode: TemporalMode = temporal_mode if gated_tcn else "none"
        c1, c2, c3, c4 = base_channels, base_channels * 2, base_channels * 4, base_channels * 4
        in_ch = 6 if motion_stem else 3
        self.encoder = nn.Sequential(
            nn.Conv3d(in_ch, c1, kernel_size=(1, 5, 5), padding=(0, 2, 2)),
            nn.BatchNorm3d(c1),
            nn.ELU(inplace=True),
            nn.MaxPool3d((1, 2, 2)),
            nn.Conv3d(c1, c2, kernel_size=(3, 3, 3), padding=1),
            nn.BatchNorm3d(c2),
            nn.ELU(inplace=True),
            nn.MaxPool3d((1, 2, 2)),
            nn.Conv3d(c2, c3, kernel_size=(3, 3, 3), padding=1),
            nn.BatchNorm3d(c3),
            nn.ELU(inplace=True),
            nn.MaxPool3d((1, 2, 2)),
            nn.Conv3d(c3, c4, kernel_size=(3, 3, 3), padding=1),
            nn.BatchNorm3d(c4),
            nn.ELU(inplace=True),
            nn.AdaptiveAvgPool3d((frames, 1, 1)),
        )
        mode = self.temporal_mode
        self.tcn: nn.Module
        if mode == "ssm":
            self.tcn = nn.Sequential(
                EdgeSSMBlock(c4),
                EdgeSSMBlock(c4),
                EdgeSSMBlock(c4),
            )
        elif mode == "phase":
            self.tcn = nn.Sequential(
                GatedTCNBlock(c4, kernel=5, dilation=1),
                GatedTCNBlock(c4, kernel=5, dilation=2),
                GatedTCNBlock(c4, kernel=5, dilation=4),
                GatedTCNBlock(c4, kernel=5, dilation=8),
                GatedTCNBlock(c4, kernel=3, dilation=1),
            )
        elif mode == "tcn":
            self.tcn = nn.Sequential(
                GatedTCNBlock(c4, kernel=5, dilation=1),
                GatedTCNBlock(c4, kernel=5, dilation=2),
                GatedTCNBlock(c4, kernel=5, dilation=4),
            )
        else:
            self.tcn = nn.Identity()
        self.head = nn.Conv1d(c4, 1, kernel_size=1)

    def _stem(self, x: torch.Tensor) -> torch.Tensor:
        if not self.motion_stem:
            return x
        diff = torch.zeros_like(x)
        diff[:, :, 1:] = x[:, :, 1:] - x[:, :, :-1]
        return torch.cat([x, diff], dim=1)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        z = self.encoder(self._stem(x)).squeeze(-1).squeeze(-1)  # B,C,T
        z = self.tcn(z)
        out: torch.Tensor = self.head(z).squeeze(1)
        return out


def _resolve_temporal_mode(cfg: dict) -> TemporalMode:
    if bool(cfg.get("ssm_backbone", False)):
        return "ssm"
    if bool(cfg.get("phase_net", False)):
        return "phase"
    if not bool(cfg.get("gated_tcn", True)):
        return "none"
    return "tcn"


def build_physnet(cfg: dict | None = None, frames: int = 128) -> PhysNet:
    cfg = cfg or {}
    base = int(cfg.get("base_channels", 32))
    if bool(cfg.get("wider_48", False)):
        base = max(base, 48)
    mode = _resolve_temporal_mode(cfg)
    return PhysNet(
        frames=int(cfg.get("frames", frames)),
        base_channels=base,
        gated_tcn=mode != "none",
        motion_stem=bool(cfg.get("motion_stem", True)),
        temporal_mode=mode,
    )


def load_physnet_state(ckpt: dict, device: torch.device | str = "cpu") -> PhysNet:
    """Load checkpoint; recreate arch from cfg / heuristics for old 16-ch weights."""
    frames = int(ckpt.get("frames", 128))
    cfg = dict(ckpt.get("cfg") or {})
    sd = ckpt["model"]
    w0 = sd.get("encoder.0.weight")
    if w0 is not None and w0.shape[0] == 16 and "base_channels" not in cfg:
        cfg.setdefault("base_channels", 16)
        cfg.setdefault("gated_tcn", False)
        cfg.setdefault("motion_stem", False)
        cfg.setdefault("ssm_backbone", False)
        cfg.setdefault("phase_net", False)
        if w0.shape[1] == 3:
            cfg["motion_stem"] = False
    model = build_physnet(cfg, frames=frames).to(device)
    model.load_state_dict(sd)
    model.eval()
    return model
