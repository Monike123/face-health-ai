# Master playbook — Real-world PhysNet + LSTM-SQA

**Deploy truth = LOSO / held-out / live watch trials — never `--train-all` MAE alone.**

Wellness only (ADR-001). Classical POS remains the web default until `artifacts/loso_summary.json` has `"beats_pos": true`. No YOLO.

---

## Innovation goal

Hybrid edge stack: **POS (always)** + **PhysNetV2 (helper)** + **LSTM-SQA (publish gate)**.  
Optimize for phones/webcams that **refuse bad windows** instead of hallucinating BPM.

---

## Gates (must pass before shipping DL)

| Gate | Metric | Pass |
| :--- | :--- | :--- |
| **G1 LOSO** | mean MAE across subject folds vs POS | `beats_pos: true` |
| **G2 Stability** | std of fold MAE | ≤ 1.5 BPM |
| **G3 SQA** | AUROC clean vs corrupt **real** BVP | ≥ 0.85 |
| **G4 Live** | laptop webcam vs watch/finger PPG (≥10 calm trials) | MAE ≤ 5 BPM **or** honest `--` when SQI/LSTM low |
| **G5 Mobile** | 2 phones | Classical always works; PhysNet best-effort + fallback; no stuck 0.99 conf |

Anti-pattern: celebrating train-all MAE ~0.25 on 8 D1 clips as “accuracy.”

---

## Commands (you run training)

### Honest PhysNet (LOSO-first)

```powershell
cd C:\Users\Manas\Desktop\Face_health
.\.venv\Scripts\Activate.ps1

# Optional: POS baseline once
python -m facehealth.evaluation.benchmark_pos --ubfc data/raw/UBFC-rPPG --out=artifacts/ubfc_d1_pos.json

# Folds 0..7 (epochs 20, not 30+)
python -m facehealth.deep_learning.train_physnet --mode full --val-clip-idx 0 --epochs 20
# ... repeat --val-clip-idx 1..7 ...

python -m facehealth.evaluation.aggregate_loso --dir=artifacts/loso --pos-json=artifacts/ubfc_d1_pos.json

# ONLY after G1 passes — bake deploy weights
python -m facehealth.deep_learning.train_physnet --mode full --train-all --epochs 25
```

### SCAMPS warm-start (PhysNetV2 arch)

```powershell
python -m facehealth.deep_learning.train_physnet --mode full --pretrain-scamps --epochs 15
python -m facehealth.deep_learning.train_physnet --mode full --val-clip-idx 0 --epochs 20 --init-ckpt models/checkpoints/physnet_scamps_pretrain.pt
```

Compare LOSO with vs without `--init-ckpt`. Keep pretrain only if mean MAE improves ≥0.2 BPM or fold std drops.

### LSTM-SQA

```powershell
# Rich synthetic (+ optional real residual FT)
python -m facehealth.deep_learning.train_lstm_sqa --steps 1500
python -m facehealth.deep_learning.train_lstm_sqa --steps 200 --finetune-real --ckpt models/checkpoints/lstm_sqa.pt
```

### Live + export (after gates)

```powershell
python -m facehealth.deep_learning.infer_physnet_live --ckpt models/checkpoints/physnet_ubfc_best.pt
python -m facehealth.edge.export_physnet --ckpt models/checkpoints/physnet_ubfc_best.pt
```

---

## Parameter cheat-sheet

### PhysNetV2 (`configs/physnet_config.yaml`)

| Knob | Default | If overfit (train≪val MAE) | If underfit on full data |
| :--- | :--- | :--- | :--- |
| `lr` | 3e-4 | 1e-4 | keep / slight up |
| `weight_decay` | 0.01 | 0.05 | 0.01 |
| `base_channels` | 32 | keep | 48 after UBFC42+PURE |
| `harmonic_loss_weight` | 0.15 | 0.05 if unstable | keep |
| `domain_aug` | true | keep | keep |
| `overfit_gap_bpm` | 1.5 | alarm in logs | — |

### LSTM-SQA

| Knob | Default | Next |
| :--- | :--- | :--- |
| `hidden` | 32 | 48–64 if G3 fails |
| `layers` | 1 | 2 for long artifacts |
| `lstm_gate` (live) | 0.45 | calibrate ~10–20% reject on clean lab |
| `sqi_gate` | 0.30 | raise if too many junk BPMs |

---

## Data scale (largest unlock)

1. Request **UBFC full** + **PURE** — templates in [`REQUEST_EMAILS.md`](datasets/REQUEST_EMAILS.md).  
2. Prepare: `python scripts/prepare_rppg_tensors.py --ubfc ... --pure ...`  
3. Re-benchmark POS; retrain; re-run G1–G2.  
4. Target: held-out UBFC MAE ≤ 2.0 BPM; track PURE motion separately.

Without this, webcam gains stay limited.

---

## Architecture ladder (only after G1 + more data)

1. PhysNetV2 32-ch (current)  
2. `base_channels: 48` / frames 160 if underfit  
3. Edge SSM (RhythmMamba / ME-rPPG style) behind `features` flag  
4. PHASE-Net family if SSM plateaus  

Do not chase in-sample MAE &lt; 0.3 on 8 clips.

---

## Device QA (G4 / G5)

- [ ] Laptop classical scan  
- [ ] Laptop PhysNet + LSTM; bad lighting → `--` / Low  
- [ ] Phone 1 / Phone 2 classical  
- [ ] PhysNet ORT best-effort + POS fallback  
- [ ] Re-export ONNX; Vercel **only** after checklist green  

---

## Phase map

| Phase | Focus |
| :---: | :--- |
| 0 | This doc + STATUS gates |
| 1 | LOSO protocol + train/val gap |
| 2 | Domain randomization |
| 3 | SCAMPS PhysNetV2 pretrain |
| 4 | Real LSTM-SQA |
| 5 | Fusion calibration |
| 6 | UBFC42 + PURE loaders |
| 7 | Wider / SSM / PHASE flags |
| 8 | Edge export + device matrix |
| 9 | Ongoing anti-overfit discipline |

---

## Implementation status (code in repo)

| Item | Status |
| :--- | :--- |
| Train/val overfit gap logging | Done (`train_physnet`) |
| Domain aug (flicker/JPEG/FPS/crop) | Done (`augment_rppg_batch`) |
| LSTM rich synthetic + `--finetune-real` | Done |
| Fusion gates offline + web | Done (`physnet_config` / `fusionGates.ts`) |
| PURE prepare + `use_pure` / `--use-pure` | Done |
| Edge SSM / PHASE heads | Done (`--ssm` / `--phase-net`) |
| Gate checker G1–G3 | Done `python -m facehealth.evaluation.check_gates` |
| LOSO / SCAMPS A/B scripts | Done `scripts/run_loso_physnetv2.ps1`, `run_scamps_pretrain_ab.ps1` |
| You still run | LOSO folds, LSTM train, device G4/G5, Vercel |

### Extra train flags

```powershell
python -m facehealth.deep_learning.train_physnet --mode full --val-clip-idx 0 --epochs 20 --ssm
python -m facehealth.deep_learning.train_physnet --mode full --val-clip-idx 0 --epochs 20 --phase-net
python -m facehealth.deep_learning.train_physnet --mode full --train-all --wider-48 --use-pure
python -m facehealth.evaluation.check_gates
```
