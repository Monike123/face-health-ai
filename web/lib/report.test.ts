import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { dailyActions, METRIC_INFO, scaleBands } from "./metricInfo";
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

  it("explains every metric and aligns scales with grades", () => {
    const profile = { age: 30, gender: "male", heightCm: 175, weightKg: 70 } as const;
    for (const m of all) {
      const info = METRIC_INFO[m.label];
      assert.ok(info, m.label);
      const bands = scaleBands(m.label, profile);
      if (!bands.length) continue;
      const v = Math.min(info.range[1], Math.max(info.range[0], m.value));
      const band = bands.find((b) => v >= b.from && v < b.to) ?? bands[bands.length - 1];
      assert.equal(band.grade, info.grade!(v, profile), m.label);
      if (v === m.value) assert.equal(band.grade, m.grade, m.label);
    }
    assert.ok(dailyActions(report).length >= 1);
  });
});

describe("capture quality", () => {
  const profile = { age: 30, gender: "male", heightCm: 175, weightKg: 70 } as const;
  const score = (amp: number, noise: number, drift: number) => {
    let s = 7, ph = 0;
    const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 0xffffffff) * 2 - 1;
    const sig = t_ms.map((t) => {
      ph += (2 * Math.PI * (72 + drift * Math.sin(t / 5000))) / 60 / fs;
      const p = amp * Math.sin(ph);
      return [120 + 0.3 * p + noise * r(), 140 + p + noise * r(), 100 + 0.4 * p + noise * r()];
    });
    const scan = analyzeScan(t_ms, sig);
    const rep = buildReport(scan, profile, { heartRate: scan.hr_bpm!, faceFrac: 1, motionFrac: 0 });
    return rep.sections.flatMap((x) => x.metrics).find((m) => m.label === "Capture quality")!;
  };

  it("rates clean and drifting pulses Good and pure noise Weak", () => {
    assert.equal(score(3, 0, 0).gradeLabel, "Good");
    assert.equal(score(3, 4, 6).gradeLabel, "Good");
    assert.equal(score(0, 10, 0).gradeLabel, "Weak");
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
