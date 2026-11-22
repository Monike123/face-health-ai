# Device QA + edge ship (Phase 8)

Do **not** redeploy Vercel PhysNet until G4/G5 below are green. Classical POS may stay live.

## Export

```powershell
# Only after LOSO G1 beats_pos on PhysNetV2
python -m facehealth.edge.export_physnet --ckpt models/checkpoints/physnet_ubfc_best.pt
# Copies to web/public/models/physnet_ubfc1.onnx + models/profiles/physnet_onnx.yaml
```

Done 2026-11-23: parity OK; web copy updated. Latency budget (ORT Web mid phone): aim &lt; 500 ms per 128-frame infer; if slower, keep toggle off by default (already).

## G4 — Laptop live

Record trials in [`artifacts/g4_g5_trial_log.json`](../artifacts/g4_g5_trial_log.json). Smoke already wrote [`artifacts/g4_live_smoke.json`](../artifacts/g4_live_smoke.json).

| Check | Pass |
| :--- | :--- |
| Classical scan without PhysNet | BPM + Low/Med/High conf, no crash |
| PhysNet + LSTM on | Fused BPM or `--` when dark/motion |
| Face lost | No stuck 0.99 conf; shows `--` |
| vs watch (≥10 calm trials) | MAE ≤ 5 BPM **or** honest suppress |

```powershell
python -m facehealth.deep_learning.infer_physnet_live --ckpt models/checkpoints/physnet_ubfc_best.pt
```

## G5 — Phones

| Check | Pass |
| :--- | :--- |
| Phone 1 classical | Always works |
| Phone 2 classical | Always works |
| PhysNet ORT toggle | Best-effort; OOM → POS fallback |
| No medical claims in UI | Wellness copy only |

## Vercel

Only after G4 + G5:

```powershell
cd web
npx vercel --prod --yes
```

Verify: `/api/v1/health` 200, `/models/physnet_ubfc1.onnx` 200, `/scan` 200.
