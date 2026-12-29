# FaceHealth AI — Product notes

## Positioning

FaceHealth AI is a **wellness** tool that estimates wellness metrics from facial colour change (rPPG). It is not a medical device and must not claim diagnosis (ADR-001, ADR-005).

## User journey

1. Home: everyday uses, business use cases, how it works and research results → start your scan.
2. Profile: age, gender, height and weight, kept on the device.
3. Camera check: lighting, centered, distance and movement.
4. 30-second scan with live heart rate.
5. Graded report: Heart, Blood, Wellness, Breathing and Scan quality, with explanations, scales and daily tips from `web/lib/metricInfo.ts`.
6. Scan again, save as PDF, or optional feedback → Neon.

## Architecture (production)

- **Primary:** Next.js on Vercel (`web/`). Capture and analysis run in the browser.
- **Optional:** FastAPI on Vercel (`backend/`) for parity and tools.
- **DB:** Neon Postgres (`scan_feedback`).
- **Email:** Resend (optional; soft-fail if missing).

## Signal methods

POS, CHROM and Green are compared by SQI. PhysNetV2 runs in a Web Worker and is fused with the classical heart rate, falling back to classical on failure. Metric details are in [`ACCURACY_v1.0.0.md`](ACCURACY_v1.0.0.md). Public lab figures live in `web/lib/research.ts`.
