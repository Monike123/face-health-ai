/** Plain-language explanations and scales for report metrics. */

import {
  gradeBmi,
  gradeCapture,
  gradeDiastolic,
  gradeHr,
  gradeRespiratory,
  gradeRmssd,
  gradeSdnn,
  gradeSpo2,
  gradeSystolic,
  gradeWellness,
  type Grade,
  type Metric,
  type Profile,
  type Report,
} from "./report";

type Info = {
  about: string;
  helps: string;
  tip: [good: string, weak: string];
  range: [number, number];
  grade?: (v: number, p: Profile) => Grade;
  ends?: [string, string];
};

const wellnessInfo = (about: string, helps: string, good: string, weak: string): Info => ({
  about,
  helps,
  tip: [good, weak],
  range: [0, 100],
  grade: gradeWellness,
});

export const METRIC_INFO: Record<string, Info> = {
  "Heart rate": {
    about: "How many times your heart beats each minute.",
    helps: "Judging whether you have recovered after exercise, caffeine or a busy stretch.",
    tip: ["Keep up the routine that is working for you.", "Sit quietly for a few minutes, then scan again."],
    range: [45, 110],
    grade: (v, p) => gradeHr(v, p.age, p.gender),
  },
  RMSSD: {
    about: "How much the time between one heartbeat and the next varies.",
    helps: "Noticing how rested or recovered you feel from day to day.",
    tip: ["A good day to keep your usual pace.", "Plan a slower, quieter evening."],
    range: [0, 100],
    grade: gradeRmssd,
  },
  SDNN: {
    about: "The overall spread of time between your heartbeats.",
    helps: "Comparing calm days with busy ones.",
    tip: ["Keep your sleep and activity routine steady.", "Try going to bed at the same time tonight."],
    range: [0, 100],
    grade: gradeSdnn,
  },
  "Inter-beat interval": {
    about: "The average time between two heartbeats, worked out from your heart rate.",
    helps: "Seeing your heart rate as a rhythm in milliseconds.",
    tip: ["A longer gap means a slower heart rate.", "A longer gap means a slower heart rate."],
    range: [500, 1300],
  },
  "Stress score": {
    about: "An estimate based on your heart rate and how much your beats vary.",
    helps: "Deciding when to pause during a demanding day.",
    tip: ["Carry on with your day at this pace.", "Try two minutes of slow breathing."],
    range: [0, 100],
    ends: ["Calmer", "More tense"],
  },
  "Systolic pressure": {
    about: "A wellness estimate of the upper blood pressure value.",
    helps: "A reminder to build movement and rest into your day.",
    tip: ["Keep moving regularly through the day.", "Take a short walk break."],
    range: [80, 150],
    grade: gradeSystolic,
  },
  "Diastolic pressure": {
    about: "A wellness estimate of the lower blood pressure value.",
    helps: "A reminder to stay hydrated and unwind.",
    tip: ["Keep drinking water through the day.", "Have a glass of water and take a moment to unwind."],
    range: [50, 100],
    grade: gradeDiastolic,
  },
  "Oxygen in blood": {
    about: "A wellness estimate of blood oxygen, based on skin colour changes.",
    helps: "A nudge to get fresh air and move around.",
    tip: ["Keep taking regular breaks away from your desk.", "Step outside for some fresh air."],
    range: [92, 100],
    grade: gradeSpo2,
  },
  "Respiratory rate": {
    about: "How many breaths you take each minute.",
    helps: "Noticing when your breathing is rushed before a meeting or after activity.",
    tip: ["Your breathing looks settled. Keep going.", "Breathe in gently and make each exhale a little longer."],
    range: [6, 28],
    grade: (v, p) => gradeRespiratory(v, p.age),
  },
  BMI: {
    about: "Your weight relative to your height, from the details you entered.",
    helps: "A simple reference point for everyday activity habits.",
    tip: ["Keep up your regular activity.", "Add a little movement to each day."],
    range: [15, 35],
    grade: gradeBmi,
  },
  "Cardiac workload": {
    about: "Your heart rate multiplied by the systolic pressure estimate.",
    helps: "Comparing how hard your body seems to be working across your own scans.",
    tip: ["Compare this with your own earlier scans.", "Compare this with your own earlier scans."],
    range: [4000, 16000],
  },
  "Pulse respiratory quotient": {
    about: "How many heartbeats happen for each breath.",
    helps: "Seeing how your pulse and breathing move together.",
    tip: ["Breathe evenly for a minute before your next scan.", "Breathe evenly for a minute before your next scan."],
    range: [2, 8],
  },
  "General wellness": wellnessInfo(
    "An overall estimate that combines your four wellness scores.",
    "A quick daily check-in on how you are doing.",
    "Keep the habits that are working for you.",
    "Pick one small habit below and try it today.",
  ),
  "Cardiovascular wellness": wellnessInfo(
    "An estimate combining heart rate and the pressure estimates.",
    "Keeping an eye on everyday activity and rest.",
    "Keep up your regular walks or workouts.",
    "Fit in a 10-minute walk today.",
  ),
  "Mental wellness": wellnessInfo(
    "An estimate based on your stress score.",
    "Deciding whether to take a mental break.",
    "Enjoy this calmer stretch.",
    "Take five screen-free minutes.",
  ),
  "Physical wellness": wellnessInfo(
    "An estimate combining BMI, heart rate and beat variation.",
    "Planning how active to be today.",
    "A good day for your usual workout.",
    "Choose lighter movement today.",
  ),
  "Respiratory wellness": wellnessInfo(
    "An estimate combining breathing rate and the oxygen estimate.",
    "Remembering to breathe deeply and get fresh air.",
    "Keep your space airy and well ventilated.",
    "Open a window and take a few deep breaths.",
  ),
  "Capture quality": {
    about: "How clearly the camera picked up your pulse signal, and how steady the capture was.",
    helps: "Knowing whether to trust this scan or take another.",
    tip: ["The capture was usable.", "Face a brighter light, hold still and scan again."],
    range: [0, 100],
    grade: gradeCapture,
  },
  "Scan warning": {
    about: "Whether your face left the frame or moved during the scan.",
    helps: "Deciding if a rescan would give a steadier result.",
    tip: ["You stayed in position throughout.", "Rest your device on a surface and scan again."],
    range: [0, 1],
  },
};

export type Band = { from: number; to: number; grade: Grade };

/** Grade bands across a metric's scale, with edges found by bisection. */
export function scaleBands(label: string, p: Profile): Band[] {
  const { range, grade } = METRIC_INFO[label];
  if (!grade) return [];
  const [lo, hi] = range;
  const steps = 200;
  const bands: Band[] = [{ from: lo, to: hi, grade: grade(lo, p) }];
  for (let i = 1; i <= steps; i++) {
    let a = lo + ((hi - lo) * (i - 1)) / steps;
    let b = lo + ((hi - lo) * i) / steps;
    const cur = bands[bands.length - 1];
    const g = grade(b, p);
    if (g === cur.grade) continue;
    for (let k = 0; k < 40; k++) {
      const mid = (a + b) / 2;
      if (grade(mid, p) === cur.grade) a = mid;
      else b = mid;
    }
    cur.to = b;
    bands.push({ from: b, to: hi, grade: g });
  }
  return bands;
}

export function metricTip(m: Metric): string {
  const [good, weak] = METRIC_INFO[m.label].tip;
  const low = m.label === "Stress score" ? m.value >= 50 : m.grade === "poor" || m.grade === "average";
  return low ? weak : good;
}

/** Up to three daily actions from the weakest graded metrics. */
export function dailyActions(report: Report): { label: string; tip: string }[] {
  const rank: Partial<Record<Grade, number>> = { poor: 0, average: 1 };
  const weak = report.sections
    .filter((s) => s.title !== "Scan quality")
    .flatMap((s) => s.metrics)
    .filter((m) => m.grade && rank[m.grade] !== undefined && m.label !== "General wellness")
    .sort((a, b) => rank[a.grade!]! - rank[b.grade!]!)
    .slice(0, 3);
  const picked = weak.length ? weak : [report.wellness];
  return picked.map((m) => ({ label: m.label, tip: metricTip(m) }));
}
