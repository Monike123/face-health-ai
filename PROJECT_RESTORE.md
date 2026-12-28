# PROJECT_RESTORE — Face_health (FaceHealth AI)

## 1. Project identity

- **Name:** Face_health / FaceHealth AI
- **Path (Desktop):** `C:\Users\Manas\Desktop\Face_health`
- **Purpose:** Contactless wellness report from a 30-second webcam/phone scan (rPPG). Not a medical device.
- **Live demo:** https://face-health-ai.vercel.app
- **Repo:** https://github.com/Monike123/face-health-ai

## 2. What this project is

- **Stack:**
  - **Web:** Next.js 16 (`web/`) — MediaPipe in browser, Clerk optional, Neon feedback DB, Resend optional
  - **Python package:** `src/facehealth` via `pyproject.toml` (requires Python **>=3.12**) — local HUD / research
  - **Vercel API:** `api/` + root `requirements.txt` (FastAPI slice for serverless)
  - **Optional backend folder:** `backend/` for API parity deploys
- **Important layout:** do not treat root `.next` as the app — the runnable Next app lives in **`web/`**.

## 3. Current state snapshot

- **Date:** 2026-12-29 (v1.0.0, environments restored)
- **Branch:** `main`
- **Remote:** `origin` → `https://github.com/Monike123/face-health-ai.git` (PUBLIC)
- **Local secrets present (do not commit):** root `.env`, `web/.env.local`
- **Data on disk:** research artifacts under `artifacts/`, `models/`; `data/` holds only placeholders

## 4. What was removed

Regenerable only (reinstall/rebuild):

| Path | Role |
|------|------|
| `.venv` | Python virtualenv |
| `web/node_modules` | Next.js dependencies |
| `web/.next` | Next build cache |
| `.next` | Stray root Next cache (if present) |
| `.pytest_cache`, `.mypy_cache`, `.ruff_cache` | Tool caches |
| `build` | Local build output |

## 5. What was kept

- All source (`src/`, `web/`, `api/`, `backend/`, `configs/`, `scripts/`, `tests/`)
- `pyproject.toml`, `requirements.txt`, `web/package-lock.json`, `Dockerfile`, `vercel.json`
- `.env.example`, local `.env` / `web/.env.local` (stay on your machine; never push)
- `artifacts/`, `notebooks/`, docs
- **Trained models (NEVER deleted):** `models/checkpoints/*.pt`, `models/onnx/*.onnx`, `web/public/models/physnet_ubfc1.onnx`
- **`data/` removed (user-approved 2026-12-11, ~18.7 GB UBFC/raw).** Retrain/benchmark needs dataset restored separately.

## 6. Bring-back steps (PowerShell)

### A) Web demo (primary product)

```powershell
cd "C:\Users\Manas\Desktop\Face_health\web"
# After SSD move: cd to ...\Face_health\web on E:\

npm ci
# If npm ci fails on lockfile drift: npm install

npm run dev
```

Open http://127.0.0.1:3000

Optional feedback DB migrate (needs Neon URL in `web/.env.local`):

```powershell
cd "C:\Users\Manas\Desktop\Face_health\web"
# Prefer pulling from Vercel if linked:
# vercel env pull .env.local --environment=production
npm run db:migrate
```

### B) Python HUD / research (repo root)

```powershell
cd "C:\Users\Manas\Desktop\Face_health"
& "$env:LOCALAPPDATA\Programs\Python\Python312\python.exe" -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -e ".[dev,api,ml]"
pytest -q
python -m facehealth --live
```

> Use **`pip install -e ".[dev,api,ml]"`** from `pyproject.toml` for local Python. Root `requirements.txt` is mainly for the **Vercel FastAPI** function (`api/`), not a full local substitute.

## 7. Required secrets / env (names only)

**Root `.env`** (from `.env.example`):

- `CLERK_SECRET_KEY`
- `ALLOWED_ORIGINS` (e.g. `http://localhost:3000`)
- Optional: `FACEHEALTH_LOG_LEVEL`, `FACEHEALTH_CONFIG`, `FACEHEALTH_DEV_AUTH`

**`web/.env.local`:**

- `DATABASE_URL` (Neon) — for feedback
- Optional: `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`
- Optional: `RESEND_API_KEY`, `RESEND_FROM`

Copy names from `.env.example`; restore real values from your existing local env files or Vercel.

## 8. How to run (cheat sheet)

| Goal | Command |
|------|---------|
| Web | `cd web` → `npm run dev` |
| Python live HUD | activate `.venv` → `python -m facehealth --live` |
| Tests | `pytest -q` |
| Web tests | `cd web` → `npm test` |
| Production web build | `cd web` → `npm run build` → `npm start` |

## 9. After SSD move

1. Copy entire `Face_health` folder to `E:\...`
2. Ensure `.env` and `web/.env.local` were copied (or recreate from Vercel/password manager)
3. Run bring-back steps with updated `cd` paths
4. Confirm `data/` and `models/` arrived if you need research/training

## 10. Verify

1. `web/package.json` and `web/package-lock.json` still exist
2. `npm ci` + `npm run dev` serves http://127.0.0.1:3000
3. `.venv` + `pip install -e ".[dev,api,ml]"` succeeds on Python 3.12+
4. `pytest -q` passes
5. Scan UI loads (camera permission may be required)
