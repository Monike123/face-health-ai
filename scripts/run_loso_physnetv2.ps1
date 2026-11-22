# Honest PhysNetV2 LOSO (you run — do not treat train-all as accuracy)
# Usage: .\scripts\run_loso_physnetv2.ps1
$ErrorActionPreference = "Stop"
Set-Location (Split-Path $PSScriptRoot -Parent)
.\.venv\Scripts\Activate.ps1

Write-Host "=== POS baseline (if missing) ==="
if (-not (Test-Path artifacts/ubfc_d1_pos.json)) {
  python -m facehealth.evaluation.benchmark_pos --ubfc data/raw/UBFC-rPPG --out=artifacts/ubfc_d1_pos.json
}

Write-Host "=== LOSO folds 0..7 (epochs 20) ==="
foreach ($i in 0..7) {
  python -m facehealth.deep_learning.train_physnet --mode full --val-clip-idx $i --epochs 20
}

Write-Host "=== Aggregate ==="
python -m facehealth.evaluation.aggregate_loso --dir=artifacts/loso --pos-json=artifacts/ubfc_d1_pos.json
Write-Host "Check artifacts/loso_summary.json for beats_pos before --train-all"
