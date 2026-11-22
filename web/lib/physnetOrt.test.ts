import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { CropRing, PHYSNET_FRAMES, PHYSNET_SIZE } from "./physnetOrt";

describe("CropRing", () => {
  it("builds AC/DC tensor shaped (1,3,T,H,W)", () => {
    const ring = new CropRing(PHYSNET_FRAMES);
    const rgba = new Uint8ClampedArray(PHYSNET_SIZE * PHYSNET_SIZE * 4);
    for (let f = 0; f < 80; f++) {
      for (let i = 0; i < rgba.length; i += 4) {
        rgba[i] = 100 + (f % 20);
        rgba[i + 1] = 80;
        rgba[i + 2] = 60;
        rgba[i + 3] = 255;
      }
      ring.push(rgba);
    }
    const input = ring.toInput();
    assert.ok(input);
    assert.equal(input!.length, 1 * 3 * PHYSNET_FRAMES * PHYSNET_SIZE * PHYSNET_SIZE);
    // AC/DC mean over time ≈ 0 for a channel pixel
    let s = 0;
    const plane = PHYSNET_FRAMES * PHYSNET_SIZE * PHYSNET_SIZE;
    for (let t = 0; t < PHYSNET_FRAMES; t++) s += input![t * PHYSNET_SIZE * PHYSNET_SIZE];
    assert.ok(Math.abs(s / PHYSNET_FRAMES) < 1e-4);
    void plane;
  });

  it("returns null when buffer too short", () => {
    const ring = new CropRing();
    assert.equal(ring.toInput(), null);
  });
});
