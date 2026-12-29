# FaceHealth AI — Product notes

## Positioning

FaceHealth AI is a **wellness** tool that estimates wellness metrics from facial colour change (rPPG). It is not a medical device and must not claim diagnosis (ADR-001, ADR-005).

## User journey

1. Home: 3D face hero, animated walkthrough, skin-region explorer, everyday uses and a business use-case switcher → start your scan.
2. Profile: age, gender, height and weight, kept on the device.
3. Camera check: lighting, centered, distance and movement.
4. 30-second scan with live heart rate and live strength for the forehead and both cheeks. Region data stays in memory.
5. Graded report: Heart, Blood, Wellness, Breathing and Scan quality in tabs, with explanations, scales and daily tips from `web/lib/metricInfo.ts`, and a view of where the data came from.
6. Scan again, save as PDF, or optional feedback → Neon.

## Pages

- `/how-it-works`: walkthrough, signal pipeline and report contents.
- `/research`: custom model summary, headline lab figures and source links.
- `/business`: use cases and partnership options.
- `/contact`: Ridlan AI Foundation details from `web/lib/org.ts` and a form that opens a prefilled email.

The 3D face in `web/app/three/` uses MediaPipe's canonical mesh, loads lazily and falls back to an SVG face without WebGL.

## Architecture (production)

- **Primary:** Next.js on Vercel (`web/`). Capture and analysis run in the browser.
- **Optional:** FastAPI on Vercel (`backend/`) for parity and tools.
- **DB:** Neon Postgres (`scan_feedback`).
- **Email:** Resend (optional; soft-fail if missing).

## Signal methods

POS, CHROM and Green are compared by SQI. PhysNetV2 runs in a Web Worker and is fused with the classical heart rate, falling back to classical on failure. Metric details are in [`ACCURACY_v1.0.0.md`](ACCURACY_v1.0.0.md). Public lab figures live in `web/lib/research.ts`.
