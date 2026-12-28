# FaceHealth AI

Contactless wellness face scan (rPPG). Wellness only, never clinical claims (ADR-001).

## Entry points
- `web/` Next.js app, the product. `npm run dev`, `npm test`, `npm run build`.
- `web/app/scan/ScanClient.tsx` camera capture and scan flow.
- `web/app/scan/Report.tsx` graded results report.
- `web/lib/rppg.ts` classical signal processing; `web/lib/report.ts` metrics and grading.
- `web/lib/physnetOrt.ts` in-browser PhysNet inference.
- `src/facehealth/` Python research package and offline HUD.
- `docs/PLAN_v1.0.0.md` current release checklist; `STATUS.md` project status.
- `PROJECT_RESTORE.md` environment rebuild steps.

## Gotchas
- Intended use is wellness. No diagnosis, screening or disease-risk output.
- No AGPL dependencies. Record new libraries in `docs/soup_register.md`.
- Training data was removed; keep `models/checkpoints` and `models/onnx`.
- Deploy from `web/` with `npx vercel --prod --yes`. Git pushes do not auto-deploy.
- `.env` and `web/.env.local` hold secrets; never commit them.
- Root `api/` and `backend/` are optional Python parity services.
