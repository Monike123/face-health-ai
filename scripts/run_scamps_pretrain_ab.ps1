# SCAMPS PhysNetV2 pretrain then one LOSO fold A/B (you run)
# A: from scratch  B: --init-ckpt scamps pretrain
$ErrorActionPreference = "Stop"
Set-Location (Split-Path $PSScriptRoot -Parent)
.\.venv\Scripts\Activate.ps1

Write-Host "=== B0: SCAMPS pretrain (new arch) ==="
python -m facehealth.deep_learning.train_physnet --mode full --pretrain-scamps --epochs 15

Write-Host "=== A: fold0 from scratch ==="
python -m facehealth.deep_learning.train_physnet --mode full --val-clip-idx 0 --epochs 20
Copy-Item artifacts/loso/fold_0.json artifacts/loso/fold_0_scratch.json -Force

Write-Host "=== B: fold0 with SCAMPS init ==="
python -m facehealth.deep_learning.train_physnet --mode full --val-clip-idx 0 --epochs 20 --init-ckpt models/checkpoints/physnet_scamps_pretrain.pt
Copy-Item artifacts/loso/fold_0.json artifacts/loso/fold_0_scamps.json -Force

Write-Host "Compare MAE in fold_0_scratch.json vs fold_0_scamps.json (keep pretrain if >=0.2 BPM better)"
