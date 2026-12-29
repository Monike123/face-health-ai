import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { contactMailto } from "./org";
import { REGION_IDS, regionStrength } from "./regions";
import { ROI_REGIONS } from "./roi";

describe("regions", () => {
  it("scores steady visible skin above missing or dark skin", () => {
    const good = Array.from({ length: 20 }, () => [180, 130, 110] as [number, number, number]);
    assert.equal(regionStrength(good), 100);
    assert.equal(regionStrength([null, null]), 0);
    assert.ok(regionStrength(good.map(() => [10, 10, 10])) < 60);
    assert.equal(regionStrength([...good, ...good.map(() => null)]), 50);
  });

  it("maps every region onto the 3D face mesh", () => {
    const mesh = JSON.parse(readFileSync(new URL("../public/models/face-mesh.json", import.meta.url), "utf8"));
    const n = mesh.v.length / 3;
    assert.equal(n, 468);
    for (const id of REGION_IDS) for (const i of ROI_REGIONS[id]) assert.ok(i < n);
    for (const i of mesh.f) assert.ok(i >= 0 && i < n);
  });
});

describe("contact", () => {
  it("builds an encoded mailto link", () => {
    const url = contactMailto({ name: "A", email: "a@b.c", org: "", topic: "demo", message: "Hi & bye" });
    assert.ok(url.startsWith("mailto:projectchetna.in@gmail.com?subject=FaceHealth%20AI%3A%20Product%20demo"));
    assert.ok(url.includes("Hi%20%26%20bye"));
  });
});
