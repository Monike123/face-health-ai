# FaceHealth v1.0.0 accuracy evidence (internal)

Only measured results are quoted here. The research page shows the LOSO lab results and training loss; the report makes no accuracy claims.

## How each metric is calculated

The screen shows red, green and blue for 6 s each, then white. Before analysis, `levelFlashTrace` drops 0.8 s after each switch and rescales every stage to a shared channel mean. PhysNet crops come from the white stage. The effect of this lighting on real-device accuracy has not been measured.

| Metric | Kind | Calculation |
| :--- | :--- | :--- |
| Heart rate | Measured | Best of POS, CHROM and Green, fused by SQI with PhysNetV2 on the final 4.3 s |
| Inter-beat interval | Derived | 60000 / heart rate |
| RMSSD, SDNN | Measured, unvalidated | Intervals between pulse peaks in the 30 s signal, outliers removed |
| Stress score | Proxy | Heuristic from inverse RMSSD and heart rate |
| Systolic, diastolic pressure | Proxy | Resting prior adjusted by heart rate, pulse amplitude, age and BMI |
| Oxygen in blood | Proxy | Red/green AC/DC ratio mapped into 93–99.5% |
| Respiratory rate | Measured, unvalidated | Dominant 0.1–0.5 Hz component of the green channel |
| BMI | Derived | weight / height² from the profile form |
| Cardiac workload | Derived | heart rate × systolic proxy |
| Pulse respiratory quotient | Derived | heart rate / respiratory rate |
| Wellness scores | Proxy | Heuristic scores from metric grades; general wellness is a weighted average |
| Capture quality | Measured, unvalidated | 0.6 × pulse clarity + 0.25 × face visibility + 0.15 × stillness. Clarity combines band power within 0.15 Hz of the heart rate and its harmonic with agreement across 10 s windows. Good from 70, Fair from 45, Weak below. Thresholds are tuned on synthetic signals. SQI still drives method selection and fusion |
| Scan warning | Measured | Face visible under 90% or motion on over 25% of checks |

Per-region strength (`web/lib/regions.ts`) is display-only and reflects visibility, exposure and steadiness of each skin area.

Code: `web/lib/rppg.ts`, `web/lib/report.ts`, `web/lib/physnetOrt.ts`.

## PhysNetV2 offline result

Leave-one-subject-out on UBFC Dataset 1 (8 folds):

| Metric | Value |
| :--- | :--- |
| Mean MAE | 1.31 BPM |
| Fold MAE std | 0.89 BPM |
| Acc@3 BPM | 95.6% |
| Weakest fold | 3.62 BPM |

This is a small lab dataset. It does not establish accuracy on phone cameras.

## LSTM-SQA

Used only in the offline Python HUD. Its AUROC of 0.973 was scored on synthetic signals.

## Live watch comparison

No trials have been recorded in `artifacts/g4_g5_trial_log.json`. The feedback database could not be reached from this machine when this document was written, so no `reference_bpm` rows are included.

| Trial | Device | Reference BPM | FaceHealth BPM | Error |
| :--- | :--- | :--- | :--- | :--- |
| 1 | | | | |
| 2 | | | | |
| 3 | | | | |
| 4 | | | | |
| 5 | | | | |
| 6 | | | | |
| 7 | | | | |
| 8 | | | | |
| 9 | | | | |
| 10 | | | | |

Target: MAE of 5 BPM or less over at least 10 calm trials.

## Comparison with InsightGenie

No head-to-head comparison with InsightGenie has been measured.
