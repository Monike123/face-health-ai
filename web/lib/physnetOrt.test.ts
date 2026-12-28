import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { CropRing, PHYSNET_FRAMES, PHYSNET_SIZE, fuseHr } from "./physnetOrt";

describe("CropRing", () => {
  it("resamples timestamped crops onto a 30 fps AC/DC tensor", () => {
    const ring = new CropRing();
    const rgba = new Uint8ClampedArray(PHYSNET_SIZE * PHYSNET_SIZE * 4);
    // 15 fps input with a 1 Hz ramp
    for (let f = 0; f <= 70; f++) {
      const t = (f * 1000) / 15;
      rgba.fill(100 + 20 * Math.sin((2 * Math.PI * t) / 1000));
      ring.push(rgba, t);
    }
    const input = ring.toInput();
    assert.ok(input);
    const px = PHYSNET_SIZE * PHYSNET_SIZE;
    assert.equal(input.length, 3 * PHYSNET_FRAMES * px);
    let s = 0;
    for (let t = 0; t < PHYSNET_FRAMES; t++) s += input[t * px];
    assert.ok(Math.abs(s / PHYSNET_FRAMES) < 1e-4);
    // One second later the 1 Hz signal repeats.
    assert.ok(Math.abs(input[10 * px] - input[40 * px]) < 0.02);
  });

  it("returns null when buffer too short", () => {
    assert.equal(new CropRing().toInput(), null);
  });

  it("fuses by SQI", () => {
    assert.equal(fuseHr(70, 0.5, 74, 0.5), 72);
    assert.equal(fuseHr(70, 0.8, 100, 0.4), 70);
  });
});
