# ADR-005: v1 Wellness Report

- **Status:** Accepted
- **Date:** 2026-12-29
- **Supersedes:** ADR-004

## Context
v1.0.0 replaces the heart-rate result with a graded wellness report. The product owner asked for numbers without confidence labels.

## Decision
- Show the computed value for each metric with a wellness grade. Confidence labels and ranges are hidden in the UI but still stored with feedback.
- Fuse PhysNetV2 with classical rPPG on the device. Classical rPPG is used alone when PhysNet is unavailable.
- Keep a slow red, green, blue screen light before steady white, levelling each stage before analysis. Remove the skin-warmth proxy.
- Exclude disease-risk scores (Covid, stroke, diabetes, hypertension, heart failure, coronary disease, claudication).
- ADR-001 wellness intended use is unchanged. Every report carries the wellness disclaimer.
- Accuracy evidence stays internal in `docs/ACCURACY_v1.0.0.md`.

## Consequences
- Blood pressure, oxygen, stress and wellness scores are unvalidated proxies shown as plain numbers.
- Users no longer see a confidence label. Signal quality and scan warning are the only quality indicators.
