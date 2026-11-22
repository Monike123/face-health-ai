# FaceHealth v0.3.0 — PhysNetV2 + LSTM-SQA ship

**Date:** 2026-11-23  
**Intended use:** wellness only (ADR-001) — not diagnosis, screening, or a medical device.  
**Web:** https://face-health-ai.vercel.app  
**Release page:** https://face-health-ai.vercel.app/release

---

## What this version is

Classical POS remains the **default** scan path. PhysNet is an **opt-in** browser ONNX path with SQI + LSTM quality gates and POS fallback. Offline desktop HUD uses the same bake weights + fusion.

Deploy truth for DL accuracy is **LOSO / live watch trials**, not `--train-all` MAE.

---

## What changed vs prior demo

| Area | Before | v0.3.0 |
| :--- | :--- | :--- |
| PhysNet arch | Older / narrow ckpts | PhysNetV2: 32-ch, motion stem, gated TCN |
| Train protocol | Easy to confuse train-all MAE with real accuracy | LOSO-first; `--train-all` only after G1; gap logging |
| Domain robustness | Light aug | Webcam-oriented domain aug (blur / JPEG / FPS / flicker style) |
| Quality gate | SQI / POS fusion | + **LSTM-SQA** (`lstm_sqa.pt`, AUROC ≈ 0.973) |
| Live fusion | Basic | TTA + POS prior + SQI gate + LSTM gate → honest `--` when weak |
| ONNX on web | Older or missing bake | Re-exported `physnet_ubfc1.onnx` (~19 MB), Torch/ORT parity OK |
| Gates | Partial | G1/G2/G3 green; G4/G5 still user device checks |

**Not in this ship:** SSM / PHASE-Net / wider_48, PURE training, SpO2/BP as primary claims, YOLO.

---

## Metrics (honest)

### LOSO PhysNetV2 (UBFC Dataset1, 8 folds)

| Metric | Value |
| :--- | :--- |
| Mean MAE | **≈ 1.31 BPM** |
| Fold MAE std | ≈ 0.89 (G2 pass ≤ 1.5) |
| Acc@3 BPM | ≈ 95.6% |
| POS baseline MAE | ≈ 12.3 BPM |
| `beats_pos` / `ship_dl_ok` | **true** |

Weakest fold: after-exercise-style clip (~3.6 MAE) — expect harder live motion.

### LSTM-SQA (synthetic train, 1500 steps)

| Metric | Value |
| :--- | :--- |
| AUROC | ≈ **0.973** |
| Accuracy | ≈ 0.935 |
| Precision | ≈ 0.911 |
| Self-check | clean ≫ noise |

Skip `--finetune-real` for now (path was broken / AUROC collapse).

### Bake deploy (`--train-all --epochs 25`)

In-sample val MAE ~0.63 — **do not quote as real-world accuracy**. Canonical ckpt: `models/checkpoints/physnet_ubfc_best.pt`.

### ONNX export

| Check | Result |
| :--- | :--- |
| File | `models/onnx/physnet_ubfc1.onnx` → `web/public/models/physnet_ubfc1.onnx` |
| Parity max_abs | ≈ 1.4e-5 (pass) |
| ORT CPU (export host) | ~306 ms / 128-frame clip |

---

## Artifacts

| Path | Role |
| :--- | :--- |
| `models/checkpoints/physnet_ubfc_best.pt` | Deploy PhysNetV2 weights |
| `models/checkpoints/lstm_sqa.pt` | Offline / live quality gate |
| `models/onnx/physnet_ubfc1.onnx` | Edge + web ORT |
| `models/profiles/physnet_onnx.yaml` | Export profile |
| `artifacts/loso_summary.json` | G1/G2 |
| `artifacts/lstm_sqa_metrics.json` | G3 |
| `artifacts/g4_live_smoke.json` | Webcam smoke (not watch MAE) |
| `artifacts/g4_g5_trial_log.json` | Fill ≥10 watch trials + phones |

---

## How to run (local)

```powershell
cd C:\Users\Manas\Desktop\Face_health
.\.venv\Scripts\Activate.ps1

# Gates
python -m facehealth.evaluation.check_gates

# Offline HUD
python -m facehealth.deep_learning.infer_physnet_live --ckpt models/checkpoints/physnet_ubfc_best.pt

# Web
cd web
npm run dev
```

Re-export after any new ckpt:

```powershell
python -m facehealth.edge.export_physnet --ckpt models/checkpoints/physnet_ubfc_best.pt
```

---

## Web behavior (v0.3.0)

1. Default scan = classical POS (always available).
2. Optional PhysNet ORT loads `/models/physnet_ubfc1.onnx`.
3. On OOM / failure / low quality → fall back to POS; no stuck “0.99 confidence”.
4. UI copy stays wellness-only.

---

## Still open (G4 / G5)

- [ ] ≥10 calm laptop trials vs watch/finger PPG (MAE ≤ 5 **or** honest `--`)
- [ ] 2 phones: classical always; PhysNet best-effort
- [ ] Face-lost → Low / `--`, no crash

Until those are logged in `artifacts/g4_g5_trial_log.json`, treat live webcam MAE as **unverified** even though LOSO passed.

---

## Playbooks

- [`docs/MASTER_REALWORLD_RPPG.md`](MASTER_REALWORLD_RPPG.md)
- [`docs/DEVICE_QA_EDGE.md`](DEVICE_QA_EDGE.md)
- [`STATUS.md`](../STATUS.md)
