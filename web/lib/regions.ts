/** Skin regions read by the scanner and their display-only signal strength. */

import { ROI_REGIONS } from "./roi";

export type RegionId = "forehead" | "left_malar" | "right_malar";
export const REGION_IDS = Object.keys(ROI_REGIONS) as RegionId[];

export const REGION_LABEL: Record<RegionId, string> = {
  forehead: "Forehead",
  left_malar: "Left cheek",
  right_malar: "Right cheek",
};

export type RegionScores = Record<RegionId, number>;
export type RegionTrace = Record<RegionId, ([number, number, number] | null)[]>;

export const newRegionTrace = (): RegionTrace => ({ forehead: [], left_malar: [], right_malar: [] });

/** 0–100 from how often a region was visible, its exposure and its steadiness. */
export function regionStrength(trace: ([number, number, number] | null)[]): number {
  if (!trace.length) return 0;
  const seen = trace.filter((s): s is [number, number, number] => s !== null);
  if (!seen.length) return 0;
  const luma = seen.map(([r, g, b]) => 0.299 * r + 0.587 * g + 0.114 * b);
  const avg = luma.reduce((a, b) => a + b, 0) / luma.length;
  const exposure = avg < 60 ? avg / 60 : avg > 220 ? Math.max(0, (255 - avg) / 35) : 1;
  const jumps = luma.slice(1).map((v, i) => Math.abs(v - luma[i]));
  jumps.sort((a, b) => a - b);
  const jitter = jumps.length ? jumps[Math.floor(jumps.length / 2)] : 0;
  const steady = Math.max(0, 1 - jitter / 12);
  return Math.round(100 * (seen.length / trace.length) * (0.5 * exposure + 0.5 * steady));
}

/** Heatmap colour for a 0–100 strength, from blue to red. */
export const heatColor = (v: number) => `hsl(${Math.round(220 - 2.2 * Math.min(100, Math.max(0, v)))} 85% 52%)`;

export function regionScores(t: RegionTrace): RegionScores {
  return {
    forehead: regionStrength(t.forehead),
    left_malar: regionStrength(t.left_malar),
    right_malar: regionStrength(t.right_malar),
  };
}
