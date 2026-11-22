# Full scarce-data PhysNet pipeline (one script). Run from repo root:
#   powershell -ExecutionPolicy Bypass -File scripts\run_physnet_full.ps1

$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot\..
.\.venv\Scripts\Activate.ps1

Write-Host "=== POS baseline ==="
python -m facehealth.evaluation.benchmark_pos --ubfc data/raw/UBFC-rPPG --out=artifacts/ubfc_d1_pos.json

Write-Host "=== SCAMPS pretrain ==="
python -m facehealth.deep_learning.train_physnet --mode full --pretrain-scamps

Write-Host "=== LOSO folds 0..7 ==="
0..7 | ForEach-Object {
  Write-Host "=== fold $_ ==="
  python -m facehealth.deep_learning.train_physnet --mode full --val-clip-idx $_
}

Write-Host "=== Aggregate LOSO ==="
python -m facehealth.evaluation.aggregate_loso --dir=artifacts/loso --pos-json=artifacts/ubfc_d1_pos.json

Write-Host "=== Train-all deploy checkpoint ==="
python -m facehealth.deep_learning.train_physnet --mode full --train-all --epochs 25

Write-Host "=== Final eval ==="
python -m facehealth.evaluation.eval_physnet --ckpt models/checkpoints/physnet_ubfc_best.pt --pos-json=artifacts/ubfc_d1_pos.json

Write-Host "DONE. Check artifacts/loso_summary.json for beats_pos."
