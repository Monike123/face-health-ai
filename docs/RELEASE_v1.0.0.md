# FaceHealth v1.0.0

**Date:** 2026-12-29
**Intended use:** wellness only (ADR-001, ADR-005)
**Web:** https://face-health-ai.vercel.app

## What changed since v0.3.0

- New design system based on Space Grotesk and a green palette.
- New flow: profile, camera check, 30-second scan, graded report.
- Report covers heart rate, HRV, stress score, blood pressure and oxygen proxies, wellness scores, scan quality and respiratory rate.
- Confidence labels and the PhysNet toggle are removed from the UI.
- PhysNetV2 runs by default in a Web Worker and is fused with classical rPPG.
- Fixed PhysNet crop timing: crops are now resampled to 30 fps.
- RGB screen light now cycles red, green and blue before steady white, with each stage levelled before analysis. Removed the skin-warmth proxy.
- iOS fixes: camera requested on tap, autoplay and tap-to-start, CPU face tracking, frame watchdog, reused canvases.
- Analysis runs fully on the device.
- Restored Python lint, typecheck and config tests.

## Evidence and limits

See [`ACCURACY_v1.0.0.md`](ACCURACY_v1.0.0.md). Live watch trials and real-device iPhone checks are still pending.
