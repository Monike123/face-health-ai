/** Graded wellness report built from a scan and the on-device profile. */

import type { ScanResult } from "./rppg";

export type Profile = { age: number; gender: "male" | "female"; heightCm: number; weightKg: number };
export type Grade = "excellent" | "good" | "average" | "poor";
export type Metric = {
  label: string;
  value: number;
  display: string;
  unit?: string;
  grade?: Grade;
  gradeLabel?: string;
};
export type Section = { title: string; metrics: Metric[] };
export type Report = { wellness: Metric; sections: Section[] };

export const GRADE_LABEL: Record<Grade, string> = {
  excellent: "Excellent",
  good: "Good",
  average: "Average",
  poor: "Poor",
};

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

const HR_BANDS: Record<Profile["gender"], number[][]> = {
  male: [[74, 70, 62], [75, 71, 62], [76, 71, 63], [77, 72, 64], [76, 72, 62], [74, 70, 62]],
  female: [[79, 74, 66], [77, 73, 65], [79, 74, 65], [78, 74, 66], [78, 74, 65], [77, 73, 65]],
};

export function gradeHr(hr: number, age: number, gender: Profile["gender"]): Grade {
  const band = clamp(Math.floor((age - 16) / 10), 0, 5);
  const [poor, average, good] = HR_BANDS[gender][band];
  return hr >= poor ? "poor" : hr >= average ? "average" : hr >= good ? "good" : "excellent";
}

export const gradeRmssd = (v: number): Grade => (v > 50 ? "excellent" : v >= 25 ? "good" : "poor");
export const gradeSdnn = (v: number): Grade => (v >= 51.5 ? "excellent" : v >= 35 ? "good" : "poor");
export const gradeSystolic = (v: number): Grade =>
  v >= 90 && v < 120 ? "excellent" : v >= 120 && v < 130 ? "good" : "poor";
export const gradeDiastolic = (v: number): Grade =>
  v >= 60 && v < 70 ? "excellent" : v >= 70 && v < 80 ? "good" : "poor";
export const gradeSpo2 = (v: number): Grade => (v >= 97 ? "excellent" : v >= 95 ? "good" : "poor");
export const gradeBmi = (v: number): Grade =>
  v >= 18.5 && v < 25 ? "excellent" : v >= 17 && v < 30 ? "good" : "poor";
export const gradeCapture = (v: number): Grade => (v >= 70 ? "excellent" : v >= 45 ? "good" : "poor");
export const CAPTURE_LABEL: Partial<Record<Grade, string>> = { excellent: "Good", good: "Fair", poor: "Weak" };
export const gradeWellness = (v: number): Grade => (v > 80 ? "excellent" : v >= 40 ? "good" : "poor");

export function gradeRespiratory(v: number, age: number): Grade {
  const [lo, goodLo, avgLo] = age > 70 ? [15, 12, 10] : [12, 10, 8];
  if (v >= lo && v <= 18) return "excellent";
  if (v >= goodLo && v <= 20) return "good";
  if (v >= avgLo && v <= 22) return "average";
  return "poor";
}

function metric(label: string, value: number, decimals: number, unit?: string, grade?: Grade): Metric {
  return {
    label,
    value,
    unit,
    grade,
    display: value.toLocaleString("en-US", {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }),
  };
}

function wellness(label: string, value: number): Metric {
  const v = Math.round(clamp(value, 0, 100) * 10) / 10;
  return { ...metric(label, v, 1, undefined, gradeWellness(v)), display: String(v) };
}

// shortcut: heuristic wellness scores from metric grades; replace once calibrated outcomes exist.
const GRADE_SCORE: Record<Grade, number> = { excellent: 95, good: 80, average: 60, poor: 40 };
const scoreOf = (...grades: Grade[]) =>
  grades.reduce((s, g) => s + GRADE_SCORE[g], 0) / grades.length;

export function buildReport(
  scan: ScanResult,
  profile: Profile,
  capture: { heartRate: number; faceFrac: number; motionFrac: number },
): Report {
  const v = scan.vitals;
  const hr = capture.heartRate;
  const bmi = profile.weightKg / (profile.heightCm / 100) ** 2;
  // shortcut: age and BMI nudges on an uncalibrated BP proxy; upgrade with cuff-paired data.
  const ageAdj = clamp(profile.age - 35, -15, 40);
  const bmiAdj = clamp(bmi - 23, -5, 15);
  const systolic = Math.round(clamp(v.systolic + 0.3 * ageAdj + 0.6 * bmiAdj, 90, 160));
  const diastolic = Math.round(clamp(v.diastolic + 0.12 * ageAdj + 0.4 * bmiAdj, 60, 100));
  // shortcut: stress score is an inverse-HRV heuristic; upgrade with labelled stress data.
  const stress = clamp(85 - 0.9 * v.rmssd + 0.6 * (hr - 70), 0, 100);
  const rr = v.respiratory_rate;

  const gHr = gradeHr(hr, profile.age, profile.gender);
  const gRmssd = gradeRmssd(v.rmssd);
  const gSdnn = gradeSdnn(v.sdnn);
  const gSys = gradeSystolic(systolic);
  const gDia = gradeDiastolic(diastolic);
  const gSpo2 = gradeSpo2(v.spo2);
  const gRr = gradeRespiratory(rr, profile.age);
  const gBmi = gradeBmi(bmi);

  const cardio = scoreOf(gHr, gSys, gDia);
  const mental = 100 - 0.6 * stress;
  const physical = scoreOf(gBmi, gHr, gSdnn);
  const respiratory = scoreOf(gRr, gSpo2);
  const general = 0.35 * cardio + 0.2 * mental + 0.25 * physical + 0.2 * respiratory;

  const clarity = scan.capture ?? scan.sqi;
  const steady = clamp(1 - capture.motionFrac * 2, 0, 1);
  const quality = Math.round(clamp((0.6 * clarity + 0.25 * capture.faceFrac + 0.15 * steady) * 100, 0, 100));
  const gQ = gradeCapture(quality);
  const warning = capture.faceFrac < 0.9 || capture.motionFrac > 0.25;

  return {
    wellness: wellness("General wellness", general),
    sections: [
      {
        title: "Heart",
        metrics: [
          metric("Heart rate", hr, 2, "bpm", gHr),
          metric("RMSSD", v.rmssd, 2, "ms", gRmssd),
          metric("SDNN", v.sdnn, 2, "ms", gSdnn),
          metric("Inter-beat interval", 60_000 / hr, 2, "ms"),
          metric("Stress score", stress, 1),
        ],
      },
      {
        title: "Blood",
        metrics: [
          metric("Systolic pressure", systolic, 0, "mmHg", gSys),
          metric("Diastolic pressure", diastolic, 0, "mmHg", gDia),
          metric("Oxygen in blood", v.spo2, 2, "%", gSpo2),
        ],
      },
      {
        title: "Wellness",
        metrics: [
          wellness("General wellness", general),
          metric("BMI", bmi, 2, undefined, gBmi),
          metric("Cardiac workload", hr * systolic, 0),
          metric("Pulse respiratory quotient", hr / rr, 2),
          wellness("Cardiovascular wellness", cardio),
          wellness("Mental wellness", mental),
          wellness("Physical wellness", physical),
          wellness("Respiratory wellness", respiratory),
        ],
      },
      { title: "Breathing", metrics: [metric("Respiratory rate", rr, 2, "breaths/min", gRr)] },
      {
        title: "Scan quality",
        metrics: [
          {
            ...metric("Capture quality", quality, 0, undefined, gQ),
            gradeLabel: CAPTURE_LABEL[gQ],
          },
          {
            ...metric("Scan warning", warning ? 1 : 0, 0, undefined, warning ? "poor" : "excellent"),
            display: warning ? "Yes" : "No",
          },
        ],
      },
    ],
  };
}
