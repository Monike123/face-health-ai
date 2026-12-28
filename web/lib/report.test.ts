import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildReport, gradeBmi, gradeHr, gradeRespiratory, gradeRmssd, gradeWellness } from "./report";
import { analyzeScan, hrvFromBvp, respiratoryRate } from "./rppg";

const fs = 30;
const t_ms = Array.from({ length: 30 * fs }, (_, i) => (i * 1000) / fs);
const rgb = t_ms.map((t) => {
  const p = 3 * Math.sin((2 * Math.PI * 1.2 * t) / 1000);
  return [120 + 0.3 * p, 140 + p, 100 + 0.4 * p];
});

describe("buildReport", () => {
  const scan = analyzeScan(t_ms, rgb);
  const report = buildReport(
    scan,
    { age: 30, gender: "male", heightCm: 175, weightKg: 70 },
    { heartRate: 70, faceFrac: 1, motionFrac: 0 },
  );
  const all = report.sections.flatMap((s) => s.metrics);
  const get = (label: string) => all.find((m) => m.label === label)!.value;

  it("derives BMI, IBI and cardiac workload", () => {
    assert.ok(Math.abs(get("BMI") - 22.857) < 0.01);
    assert.ok(Math.abs(get("Inter-beat interval") - 857.14) < 0.01);
    assert.equal(get("Cardiac workload"), 70 * get("Systolic pressure"));
  });

  it("returns finite values for every metric", () => {
    for (const m of all) assert.ok(Number.isFinite(m.value), m.label);
  });
});

describe("signal metrics", () => {
  it("measures HRV on a modulated pulse", () => {
    let phase = 0;
    const bvp = t_ms.map((t) => {
      const hr = 72 + 4 * Math.sin((2 * Math.PI * 0.25 * t) / 1000);
      phase += (2 * Math.PI * hr) / 60 / fs;
      return Math.sin(phase);
    });
    const { rmssd, sdnn } = hrvFromBvp(bvp, 72);
    assert.ok(rmssd > 5 && rmssd < 100, `rmssd ${rmssd}`);
    assert.ok(sdnn > 15 && sdnn < 60, `sdnn ${sdnn}`);
  });

  it("finds respiratory rate", () => {
    const s = t_ms.map((t) => Math.sin((2 * Math.PI * 0.25 * t) / 1000) + t / 10_000);
    assert.ok(Math.abs(respiratoryRate(s) - 15) < 0.5);
  });
});

describe("grading", () => {
  it("applies bands", () => {
    assert.equal(gradeHr(64.32, 30, "male"), "good");
    assert.equal(gradeHr(60, 12, "male"), "excellent");
    assert.equal(gradeHr(110, 70, "female"), "poor");
    assert.equal(gradeRmssd(37.67), "good");
    assert.equal(gradeBmi(24.22), "excellent");
    assert.equal(gradeRespiratory(14.23, 30), "excellent");
    assert.equal(gradeRespiratory(14, 75), "good");
    assert.equal(gradeWellness(98), "excellent");
  });
});
