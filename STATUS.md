# FaceHealth — Have vs Remaining

Last update: 2026-11-23

**Deploy truth = LOSO / live gates — not `--train-all` MAE.** Playbook: [`docs/MASTER_REALWORLD_RPPG.md`](docs/MASTER_REALWORLD_RPPG.md).

## Gates

| Gate | Status | Pass rule |
| :--- | :--- | :--- |
| G1 LOSO `beats_pos` | Pass (`mean_mae`≈1.31) | `check_gates` → true |
| G2 Fold MAE std ≤ 1.5 | Pass (`std_mae`≈0.89) | same |
| G3 LSTM AUROC ≥ 0.85 | Pass (AUROC≈0.973) | `artifacts/lstm_sqa_metrics.json` |
| G4 Live vs watch ≤ 5 BPM or honest `--` | Smoke OK — fill watch trials | `infer_physnet_live` + `artifacts/g4_g5_trial_log.json` |
| G5 Mobile classical + DL fallback | Pending user phones | `docs/DEVICE_QA_EDGE.md` then Vercel |

## Have

| Area | Status | How to run |
| :--- | :--- | :--- |
| Classical POS / CHROM / Green + FFT SQI | Done | Web scan + `pytest` |
| Live web demo (mobile-tolerant capture) | Done | https://face-health-ai.vercel.app |
| Feedback → Neon | Done | `/api/v1/feedback` |
| UBFC Dataset1 (8 clips) on disk | Done | `data/raw/UBFC-rPPG/` |
| PhysNetV2 + domain aug + LOSO protocol | Code ready | Master playbook |
| LSTM-SQA (synthetic + real FT path) | Code ready | `train_lstm_sqa` |
| Offline PhysNet live HUD | Done | `infer_physnet_live` |
| ONNX export + web dual (POS default) | Done | `export_physnet` |

## Remaining

| Item | Blocker | Next |
| :--- | :--- | :--- |
| Honest PhysNetV2 LOSO | You run folds | `--val-clip-idx 0..7` then aggregate |
| Full UBFC + PURE | Access request | `docs/datasets/REQUEST_EMAILS.md` |
| Resend notify | API key | Marketplace |
| Vercel after G4/G5 | Device QA | checklist below |

## PhysNet runbook (one line each, repo root)

```powershell
cd C:\Users\Manas\Desktop\Face_health
.\.venv\Scripts\Activate.ps1
pip install -e ".[ml]"
python scripts/prepare_rppg_tensors.py
python -m facehealth.evaluation.benchmark_pos --ubfc data/raw/UBFC-rPPG --out=artifacts/ubfc_d1_pos.json
python -m facehealth.deep_learning.train_physnet --mode full --pretrain-scamps
python -m facehealth.deep_learning.train_physnet --mode full --val-clip-idx 0
python -m facehealth.deep_learning.train_physnet --mode full --val-clip-idx 1
python -m facehealth.deep_learning.train_physnet --mode full --val-clip-idx 2
python -m facehealth.deep_learning.train_physnet --mode full --val-clip-idx 3
python -m facehealth.deep_learning.train_physnet --mode full --val-clip-idx 4
python -m facehealth.deep_learning.train_physnet --mode full --val-clip-idx 5
python -m facehealth.deep_learning.train_physnet --mode full --val-clip-idx 6
python -m facehealth.deep_learning.train_physnet --mode full --val-clip-idx 7
python -m facehealth.evaluation.aggregate_loso --dir=artifacts/loso --pos-json=artifacts/ubfc_d1_pos.json
python -m facehealth.deep_learning.train_physnet --mode full --train-all --epochs 25
python -m facehealth.evaluation.eval_physnet --ckpt models/checkpoints/physnet_ubfc_best.pt --pos-json=artifacts/ubfc_d1_pos.json
```

No YOLO. No Dataset2 download. Deploy PhysNet only if `artifacts/loso_summary.json` has `"beats_pos": true`.

## Accuracy path (PhysNetV2 + LSTM-SQA)

```powershell
# 1) LSTM quality gate
python -m facehealth.deep_learning.train_lstm_sqa

# 2) Retrain wider PhysNet (motion stem + gated TCN) — overwrites best ckpt
python -m facehealth.deep_learning.train_physnet --mode full --train-all --epochs 25

# 3) Offline HUD (TTA + POS prior + SQI fusion + LSTM)
python -m facehealth.deep_learning.infer_physnet_live --ckpt models/checkpoints/physnet_ubfc_best.pt

# 4) Re-export ONNX for web after new ckpt
python -m facehealth.edge.export_physnet --ckpt models/checkpoints/physnet_ubfc_best.pt
```

## Offline → Web PhysNet

```powershell
# Offline HUD (webcam, press q)
python -m facehealth.deep_learning.infer_physnet_live --ckpt models/checkpoints/physnet_ubfc_best.pt

# ONNX + Torch/ORT parity → models/onnx + web/public/models
python -m facehealth.edge.export_physnet --ckpt models/checkpoints/physnet_ubfc_best.pt
```

### Device QA checklist

- [x] Automated: ONNX re-export 2026-11-23; parity max_abs≈1.4e-5; copied to `web/public/models/physnet_ubfc1.onnx`
- [x] Bake: `--train-all` → `physnet_ubfc_best.pt`; G4 live smoke → `artifacts/g4_live_smoke.json`
- [x] Deployed classical: https://face-health-ai.vercel.app (PhysNet opt-in — **do not re-push until G4/G5 green**)
- [ ] Laptop webcam: ≥10 calm watch/PPG trials → fill `artifacts/g4_g5_trial_log.json`
- [ ] Phone 1 / Phone 2: classical always; PhysNet best-effort (user)
- [ ] Face lost mid-scan → Low confidence / no crash (user)

## Local web

```powershell
cd web
npm install
npm run dev
```
