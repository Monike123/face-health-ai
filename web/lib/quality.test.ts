import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { assessQuality, canStartScan, resetQualityState } from "./quality";

describe("assessQuality", () => {
  it("fails without landmarks", () => {
    resetQualityState();
    const q = assessQuality({ landmarks: null, fusedRgb: null, sampleW: 192, sampleH: 144, now: 0 });
    assert.equal(q.face, false);
    assert.equal(canStartScan(q), false);
  });

  it("passes for a centred, lit face-like mesh", () => {
    resetQualityState();
    const lm = Array.from({ length: 478 }, (_, i) => ({
      x: 0.3 + (i % 10) * 0.04,
      y: 0.25 + Math.floor(i / 40) * 0.04,
    }));
    lm[1] = { x: 0.5, y: 0.5 };
    const q = assessQuality({
      landmarks: lm,
      fusedRgb: [120, 100, 80],
      sampleW: 192,
      sampleH: 144,
      now: 1000,
    });
    assert.equal(q.lighting, true);
    assert.equal(canStartScan(q), true);
  });
});
