# FaceHealth — Have vs Remaining

Last update: 2026-12-30 (v1.0.0)

Release notes: [`docs/RELEASE_v1.0.0.md`](docs/RELEASE_v1.0.0.md). Checklist: [`docs/PLAN_v1.0.0.md`](docs/PLAN_v1.0.0.md).

## Have

| Area | Status |
| :--- | :--- |
| v1.0.0 web app with graded wellness report | Live at https://face-health-ai.vercel.app |
| Interactive 3D site with research, business and contact pages | Done |
| Live skin-region feedback and capture-quality score | Done |
| PhysNetV2 fused with classical rPPG in the browser | Done |
| iOS camera and frame-loop fixes | Done, verified in WebKit emulation |
| PhysNetV2 LOSO | Pass, mean MAE 1.31 BPM |
| LSTM-SQA for offline HUD | Done, synthetic AUROC 0.973 |
| Feedback → Neon | Done |

## Remaining

| Item | Next |
| :--- | :--- |
| Real iPhone and Android checks | Run the device checklist in `docs/PLAN_v1.0.0.md` |
| Live watch trials | Fill `docs/ACCURACY_v1.0.0.md` |
| Capture-quality calibration | Retune thresholds on real-device scans |
| Calibrated BP and SpO2 | Needs labelled data |
| Full UBFC + PURE | `docs/datasets/REQUEST_EMAILS.md` |

## Run

```powershell
cd web
npm run dev
```

```powershell
.\.venv\Scripts\Activate.ps1
python -m facehealth.deep_learning.infer_physnet_live --ckpt models/checkpoints/physnet_ubfc_best.pt
python -m facehealth.edge.export_physnet --ckpt models/checkpoints/physnet_ubfc_best.pt
```
