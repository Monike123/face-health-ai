# FaceHealth v1.0.0 launch plan

## Goal and scope

Turn v0.3.0 into v1.0.0: a 30-second face scan that works on iPhone, Android and desktop, and ends in a graded results report laid out like `https://panel.insightgenie.ai/assessment/face-scan`.

What the reference site is: a React single-page app using Space Grotesk and a green palette. Its face scan wraps the proprietary PanopticAI Vital Sign Camera SDK, which captures video in the browser and computes results on PanopticAI's servers. We rebuild the flow and look with our own code and models. We do not reuse their code, assets, branding or SDK.

Decisions fixed for this release:

- Replicate only the face-scan module. Voice, digital footprint and call center are separate products.
- Keep the FaceHealth AI name and logo text.
- Remove every confidence label, confidence range and PhysNet toggle from the UI. Show the computed number for each metric.
- Run PhysNet silently behind the scenes and fuse it with classical rPPG. The report shows one set of numbers.
- Keep model accuracy evidence in an internal document. The UI makes no accuracy or superiority claims, and the internal document only quotes measured results.
- Leave out disease-risk scores (Covid, stroke, diabetes, hypertension, heart failure, coronary disease, claudication). They are clinical claims under ADR-001 and we have no model for them.
- Leave out ABSI, ABSIZ and waist-to-height ratio, which need a waist measurement.
- Replace the email field with age and gender. Grading depends on age and gender, which the reference estimates with a separate face model we do not have. We also have no email-report feature.
- Keep one short wellness disclaimer at the bottom of the report.

```mermaid
flowchart LR
  home[Home] --> profile[ProfileForm]
  profile --> ready[CameraCheck]
  ready --> scan[ThirtySecondScan]
  scan --> analyze[Analyze]
  analyze --> report[GradedReport]
  report --> scan
```

## 1. Restore the project

- [x] Save this plan as `docs/PLAN_v1.0.0.md` so execution can tick it off.
- [x] Restore the three deleted `data/*/.gitkeep` files with `git checkout -- data`.
- [x] In `web/`, run `npm ci`, then `npm test` and `npm run build` to confirm the v0.3.0 baseline.
- [x] Create `.venv` with `py -3.12 -m venv .venv` and install `.[dev,api,ml]` so the offline HUD and export still run.
- [x] Run `pytest -q`, `ruff check src tests` and `mypy src/facehealth` once.
- [x] Confirm `models/checkpoints/physnet_ubfc_best.pt`, `models/checkpoints/lstm_sqa.pt` and `web/public/models/physnet_ubfc1.onnx` are present.
- [x] Add a root `AGENTS.md` under 35 lines listing entry points and gotchas.
- [x] Do not retrain. The training data was removed and the current weights stay in use.

## 2. Fix iPhone and iOS scanning

All changes are in [web/app/scan/ScanClient.tsx](../web/app/scan/ScanClient.tsx) unless noted.

- [x] Request the camera immediately on the user's tap, and load MediaPipe in parallel. Today `startCamera` waits for the model download first.
- [x] Add `autoPlay` to `<video playsInline muted />`. If `play()` rejects, show a tap-to-start control that retries playback.
- [x] Wait for `videoWidth > 0` before starting the frame loop.
- [x] Use the CPU delegate first on iOS. Wrap `detectForVideo` in try/catch and switch to CPU on a runtime failure, so one error cannot stop the loop.
- [x] Force strictly increasing MediaPipe timestamps.
- [x] Add a watchdog that falls back to `requestAnimationFrame` when `requestVideoFrameCallback` stops firing for 500 ms.
- [x] In `syncOverlaySize`, resize the overlay canvas only when dimensions change. It is reallocated on every frame today.
- [x] Throttle ready-state quality checks and React updates to about 5 Hz.
- [x] Reuse one crop canvas in [web/lib/physnetOrt.ts](../web/lib/physnetOrt.ts). A new canvas per crop drains iOS canvas memory.
- [x] Detect iPadOS desktop user agents in `deviceClass` using `maxTouchPoints`.
- [x] Remove the fullscreen request. Keep wake lock as best effort.
- [x] Stop the camera and abort cleanly on `pagehide` and when the tab is hidden mid-scan.
- [x] Give camera-permission errors iOS-specific guidance for Safari settings and in-app browsers.
- [x] Loosen the start gate in [web/lib/quality.ts](../web/lib/quality.ts): require face, framing and lighting only. Drop the eyewear heuristic and widen the lighting range to 50–225.
- [x] Compute results on the device with `analyzeScan` and stop depending on `/api/v1/scan` for the result. Keep the API route for existing callers.
- [x] Use 16px form inputs to prevent iOS zoom, `100dvh` layouts and `env(safe-area-inset-*)` padding.

## 3. Improve capture and model use

- [x] Fix the scan at 30 seconds on every device. Extend to 40 seconds only when fewer than 120 samples were captured.
- [x] Cycle red, green and blue screen light before steady white, and level each stage before analysis to limit contamination.
- [x] Fix the PhysNet timing bug: crops are taken about every 100 ms but analysed as 30 fps. Capture timestamped crops during the final 4.3 seconds and resample them onto a 30 fps, 128-frame grid.
- [x] Smooth the face crop box over time to reduce jitter.
- [x] Enable PhysNet by default with no toggle. Preload it after the camera is running.
- [x] Close MediaPipe and the camera before PhysNet inference to free memory.
- [x] Run ONNX inference in a Web Worker with `onnxruntime-web/wasm` and one thread on iOS. Fall back to classical rPPG after 8 seconds or on any error.
- [x] Add a crash guard: set a `sessionStorage` flag before inference and clear it after. If the flag is still set on load, skip PhysNet for that session.
- [x] Fuse PhysNet and classical heart rate by SQI and keep two decimals.
- [x] Show a live heart-rate number during the scan, updated every second from the latest 12 seconds of samples.

## 4. Results metrics

Add [web/lib/report.ts](../web/lib/report.ts) and extend [web/lib/rppg.ts](../web/lib/rppg.ts). Every value comes from the captured signal or the profile form.

Heart
- [x] Heart rate (bpm, 2 decimals): fused PhysNet and classical estimate.
- [x] Inter-beat interval (ms, 2 decimals): `60000 / heart rate`.
- [x] RMSSD and SDNN (ms, 2 decimals): from pulse peaks detected in the filtered signal, with outlier intervals removed.
- [x] Stress score (0–100, 1 decimal): inverse of RMSSD combined with heart rate.

Blood
- [x] Systolic and diastolic pressure (mmHg, 0 decimals): existing proxy, adjusted by age and BMI.
- [x] Oxygen in blood (%, 2 decimals): red/green ratio over the whole trace, so it always returns a value.

Wellness
- [x] BMI (2 decimals): `weight / (height in m)^2`.
- [x] Cardiac workload (0 decimals, grouped): `heart rate x systolic`.
- [x] Pulse respiratory quotient (2 decimals): `heart rate / respiratory rate`.
- [x] Cardiovascular, mental, physical and respiratory wellness (0–100): mapped from the grades of the related metrics.
- [x] General wellness (0–100): weighted average of those four.

Scan quality
- [x] Signal quality (0–100): from SQI and face visibility.
- [x] Scan warning (Yes/No): Yes when the face was missing or motion was high for part of the scan.

Other
- [x] Respiratory rate (breaths/min, 2 decimals): dominant 0.1–0.5 Hz component of the signal.

- [x] Remove the skin-warmth proxy.
- [x] Mark proxy formulas with a `shortcut:` comment.
- [x] Add `web/lib/report.test.ts` covering BMI, IBI, cardiac workload, HRV on a synthetic pulse, grading and finite outputs for every metric.

## 5. Grading

Use the bands observed in the reference. Collapse "At risk" into "Poor" to stay in wellness language.

- [x] Heart rate: age and gender table. Male thresholds by age band 18–25, 26–35, 36–45, 46–55, 56–65, 66+ are `[100,74,70,62]`, `[100,75,71,62]`, `[100,76,71,63]`, `[100,77,72,64]`, `[100,76,72,62]`, `[100,74,70,62]`. Female: `[100,79,74,66]`, `[100,77,73,65]`, `[100,79,74,65]`, `[100,78,74,66]`, `[100,78,74,65]`, `[100,77,73,65]`. At or above the first two values is Poor, the third Average, the fourth Good, below that Excellent. Under 18 uses the 18–25 band.
- [x] RMSSD: above 50 Excellent, 25–50 Good, below 25 Poor.
- [x] SDNN: 51.5+ Excellent, 35–51.5 Good, below 35 Poor.
- [x] Systolic: 90–119 Excellent, 120–129 Good, otherwise Poor.
- [x] Diastolic: 60–69 Excellent, 70–79 Good, otherwise Poor.
- [x] Oxygen in blood: 97+ Excellent, 95–97 Good, below 95 Poor.
- [x] Respiratory rate, age up to 70: 12–18 Excellent, 10–12 or 18–20 Good, 8–10 or 20–22 Average, otherwise Poor. Over 70 shifts the Excellent band to 15–18.
- [x] BMI: 18.5–25 Excellent, 17–18.5 or 25–30 Good, otherwise Poor.
- [x] Wellness scores: above 80 Excellent, 40–80 Good, below 40 Poor.
- [x] Signal quality: 60+ Normal, below 60 Poor signal quality.
- [x] Ungraded metrics (IBI, stress score, cardiac workload, pulse respiratory quotient) use neutral text.

## 6. Design system

Rewrite [web/app/globals.css](../web/app/globals.css) and update [web/app/layout.tsx](../web/app/layout.tsx).

- [x] Replace Sora and Source Sans 3 with Space Grotesk through `next/font/google`.
- [x] Define OKLCH tokens matching the reference: primary `#339A31`, section bar `#9FD39D`, light track `#E7F4E7`, dark green `#013000`, surface `#FAFAFA`, page white, muted text `#5C596B`.
- [x] Grade colours: green for Excellent, amber for Good, orange for Average, red for Poor. Darken amber enough to pass WCAG AA.
- [x] Remove the beige background, glows and decorative sweep.
- [x] Apply `tabular-nums` to all metrics and timers, and baseline-align values with units.
- [x] Use sentence case, 400 body weight, `text-wrap: balance` on headings and `pretty` on body text.
- [x] Make touch targets at least 44px and give buttons `scale(0.97)` on press.
- [x] Animate only transform and opacity, honour `prefers-reduced-motion`, and slide between scan steps.
- [x] Use one inline SVG icon set with a single stroke width. Add no new dependencies.
- [x] Where the reference and the UI/UX rules disagree, keep the reference layout and palette and follow the rules for labels, contrast, accessibility and motion.

## 7. Screens

- [x] [web/app/Shell.tsx](../web/app/Shell.tsx): green header with FaceHealth AI, a Privacy link and the wellness footer. Remove the version link from navigation.
- [x] [web/app/HomeClient.tsx](../web/app/HomeClient.tsx) and [web/app/HomeActions.tsx](../web/app/HomeActions.tsx): headline about a 30-second wellness face scan, one large primary button, and the reference landing layout with scan steps only; metrics appear after the scan.
- [x] Profile step in [web/app/scan/ScanClient.tsx](../web/app/scan/ScanClient.tsx): labelled inputs for age, gender, height (cm) and weight (kg), inline validation with a short shake, and values kept only in memory.
- [x] Camera check: camera preview with a face guide and four live conditions, Lighting, Centered, Distance and Movement, each turning green when met. Primary button "Start scan".
- [x] Scanning: centred camera, "Stay centered and keep still", seconds remaining, live heart rate, and a Stop button.
- [x] Analyzing: spinner with "Analyzing your scan".
- [x] New [web/app/scan/Report.tsx](../web/app/scan/Report.tsx):
  - Header with report title and date.
  - Semicircle gauge for general wellness with its grade.
  - Profile summary row.
  - Sections Heart, Blood, Wellness, Scan quality and Other, each under a 50px green bar.
  - Metric cards on `#FAFAFA` with a soft layered shadow: grade top left, check icon top right, large value, label at the bottom.
  - Grid of 1 column on phones, 2 on tablets and 3 on desktop.
  - "Scan again" as the primary action, plus a print or save-as-PDF action using `window.print()`.
  - The existing feedback form collapsed under "Share feedback".
  - Disclaimer: "Wellness estimates only. Not a medical device and not a substitute for medical advice."
- [x] Error state with a clear cause and a "Try again" button.
- [x] Restyle [web/app/privacy/page.tsx](../web/app/privacy/page.tsx) and state that analysis runs on the device.
- [x] Replace [web/app/release/page.tsx](../web/app/release/page.tsx) content with v1.0.0 notes and delete `web/public/RELEASE_v0.3.0.md`.

## 8. Internal accuracy evidence

- [x] Write `docs/ACCURACY_v1.0.0.md` listing how each metric is calculated and whether it is measured, derived or a proxy.
- [x] Record the existing PhysNet LOSO result: mean MAE 1.31 BPM over 8 UBFC-1 folds, Acc@3 about 95.6%.
- [x] Note that LSTM-SQA is only used in the offline HUD and was scored on synthetic data.
- [x] Add a table for live watch-comparison trials, filled from `artifacts/g4_g5_trial_log.json` and feedback `reference_bpm`.
- [x] State that no head-to-head comparison with InsightGenie has been measured.

## 9. Verify and launch

- [x] Bump `APP_VERSION` and [web/package.json](../web/package.json) to `1.0.0`.
- [x] Update [STATUS.md](../STATUS.md), [docs/PRODUCT.md](PRODUCT.md), [PROJECT_RESTORE.md](../PROJECT_RESTORE.md) and add `docs/RELEASE_v1.0.0.md`.
- [x] Add `docs/adr/ADR-005-v1-wellness-report.md` replacing ADR-004, recording the number-only report and the excluded clinical metrics.
- [x] Run `npm test`, `npm run lint` and `npm run build` in `web/`.
- [x] Exercise home, profile validation, camera check, scan and report in a browser at 390px and 1280px widths, using a fake camera feed.
- [x] Run a WebKit smoke test of the same pages with Playwright.
- [x] Deploy a Vercel preview so a real iPhone can test it.
- [ ] iPhone checklist: camera opens, face is detected, scan completes, report renders, scan again works, and the tab does not reload.
- [ ] Android and desktop checklist: the same flow.
- [x] Commit the v1.0.0 changes, push to `origin/main` and deploy production with `npx vercel --prod --yes` from `web/`.
- [x] Confirm `/`, `/scan`, `/privacy`, `/api/v1/health` and `/models/physnet_ubfc1.onnx` return 200.

## Risks

- iOS behaviour can only be confirmed on a real iPhone. WebKit emulation does not reproduce camera or memory limits.
- PhysNet may be too heavy for older iPhones. Those devices fall back to classical rPPG.
- Blood pressure, oxygen, HRV from a 30-second clip and the wellness scores are unvalidated estimates.