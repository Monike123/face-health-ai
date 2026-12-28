/** Live pre-scan checks: lighting, centering, distance and movement. */

export type QualityFlags = {
  face: boolean;
  centered: boolean;
  distance: boolean;
  framing: boolean;
  lighting: boolean;
  stillness: boolean;
  tip: string | null;
};

export type Landmark = { x: number; y: number; z?: number };

const noseHistory: { t: number; x: number; y: number }[] = [];

export function resetQualityState() {
  noseHistory.length = 0;
}

function luma(rgb: [number, number, number]): number {
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}

export function assessQuality(opts: {
  landmarks: Landmark[] | null;
  fusedRgb: [number, number, number] | null;
  sampleW: number;
  sampleH: number;
  now: number;
}): QualityFlags {
  const { landmarks, fusedRgb, sampleW, sampleH, now } = opts;
  if (!landmarks || landmarks.length < 468) {
    return {
      face: false,
      centered: false,
      distance: false,
      framing: false,
      lighting: false,
      stillness: false,
      tip: "Move into the frame until your face is detected.",
    };
  }

  let minX = 1,
    minY = 1,
    maxX = 0,
    maxY = 0;
  for (const p of landmarks) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  const w = Math.max(1e-3, maxX - minX);
  const h = maxY - minY;
  // Measure against the shorter frame side so portrait and landscape behave alike.
  const size = Math.max(w * sampleW, h * sampleH) / Math.min(sampleW, sampleH);
  const centered =
    Math.abs((minX + maxX) / 2 - 0.5) < 0.2 && Math.abs((minY + maxY) / 2 - 0.5) < 0.22;
  const distance = size >= 0.3 && size <= 0.95;

  const nose = landmarks[1];
  noseHistory.push({ t: now, x: nose.x, y: nose.y });
  while (noseHistory.length && now - noseHistory[0].t > 1000) noseHistory.shift();
  let dist = 0;
  for (let i = 1; i < noseHistory.length; i++) {
    const a = noseHistory[i - 1];
    const b = noseHistory[i];
    dist += Math.hypot(b.x - a.x, b.y - a.y);
  }
  const stillness = dist / w < 0.35;

  const L = fusedRgb ? luma(fusedRgb) : 0;
  const lighting = L >= 50 && L <= 225;

  let tip: string | null = null;
  if (!centered) tip = "Center your face in the frame.";
  else if (!distance) tip = size < 0.3 ? "Move a little closer." : "Move a little farther away.";
  else if (!lighting) tip = L < 50 ? "Find a brighter spot." : "Soften the light on your face.";
  else if (!stillness) tip = "Hold still before you start.";

  return { face: true, centered, distance, framing: centered && distance, lighting, stillness, tip };
}

export function canStartScan(q: QualityFlags): boolean {
  return q.face && q.framing && q.lighting;
}
