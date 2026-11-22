/**
 * In-browser PhysNet via ONNX Runtime Web.
 * Classical POS remains the product default; this path is experimental.
 * Video/crops never leave the device.
 */

import { POS_PRIOR_WEIGHT, SQI_GATE } from "@/lib/fusionGates";

export const PHYSNET_FRAMES = 128;
export const PHYSNET_SIZE = 96;
export const PHYSNET_MODEL_URL = "/models/physnet_ubfc1.onnx";

type OrtModule = typeof import("onnxruntime-web");

let sessionPromise: Promise<import("onnxruntime-web").InferenceSession> | null = null;

async function getSession(): Promise<import("onnxruntime-web").InferenceSession> {
  if (!sessionPromise) {
    sessionPromise = (async () => {
      const ort: OrtModule = await import("onnxruntime-web");
      // CDN WASM — avoids bundling multi-MB binaries into the Next chunk
      ort.env.wasm.wasmPaths =
        "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/";
      return ort.InferenceSession.create(PHYSNET_MODEL_URL, {
        executionProviders: ["wasm"],
      });
    })().catch((err) => {
      sessionPromise = null;
      throw err;
    });
  }
  return sessionPromise;
}

/** Tight face crop → 96×96 RGB uint8 (row-major). */
export function cropFaceRgb(
  video: HTMLVideoElement,
  landmarks: { x: number; y: number }[],
  size = PHYSNET_SIZE,
  pad = 0.05,
): Uint8ClampedArray | null {
  if (!landmarks.length || video.videoWidth < 2) return null;
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const p of landmarks) {
    const x = p.x * video.videoWidth;
    const y = p.y * video.videoHeight;
    if (x < x0) x0 = x;
    if (y < y0) y0 = y;
    if (x > x1) x1 = x;
    if (y > y1) y1 = y;
  }
  const bw = Math.max(1, x1 - x0);
  const bh = Math.max(1, y1 - y0);
  x0 -= pad * bw;
  x1 += pad * bw;
  y0 -= pad * bh;
  y1 += pad * bh;
  const sx = Math.max(0, Math.floor(x0));
  const sy = Math.max(0, Math.floor(y0));
  const sw = Math.min(video.videoWidth - sx, Math.ceil(x1) - sx);
  const sh = Math.min(video.videoHeight - sy, Math.ceil(y1) - sy);
  if (sw < 8 || sh < 8) return null;

  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(video, sx, sy, sw, sh, 0, 0, size, size);
  return ctx.getImageData(0, 0, size, size).data;
}

/** Ring buffer helper: keep last N RGB frames (no alpha). */
export class CropRing {
  private frames: Uint8Array[] = [];
  constructor(private maxlen = PHYSNET_FRAMES) {}
  push(rgba: Uint8ClampedArray, size = PHYSNET_SIZE) {
    const rgb = new Uint8Array(size * size * 3);
    for (let i = 0, j = 0; i < size * size; i++, j += 4) {
      rgb[i * 3] = rgba[j];
      rgb[i * 3 + 1] = rgba[j + 1];
      rgb[i * 3 + 2] = rgba[j + 2];
    }
    this.frames.push(rgb);
    if (this.frames.length > this.maxlen) this.frames.shift();
  }
  get length() {
    return this.frames.length;
  }
  clear() {
    this.frames = [];
  }
  /** (1,3,T,H,W) float32 AC/DC — matches Python prepare. */
  toInput(t = PHYSNET_FRAMES, size = PHYSNET_SIZE): Float32Array | null {
    if (this.frames.length < Math.min(64, t)) return null;
    const use = this.frames.slice(-t);
    const T = use.length;
    // Pad/repeat to T=128 if short
    const frames: Uint8Array[] = [];
    for (let i = 0; i < t; i++) {
      frames.push(use[Math.min(use.length - 1, Math.floor((i * T) / t))]);
    }
    const out = new Float32Array(1 * 3 * t * size * size);
    const plane = t * size * size;
    for (let ti = 0; ti < t; ti++) {
      const f = frames[ti];
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const pi = (y * size + x) * 3;
          const base = ti * size * size + y * size + x;
          out[0 * plane + base] = f[pi] / 255;
          out[1 * plane + base] = f[pi + 1] / 255;
          out[2 * plane + base] = f[pi + 2] / 255;
        }
      }
    }
    // AC/DC per channel over time
    for (let c = 0; c < 3; c++) {
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          let mu = 0;
          for (let ti = 0; ti < t; ti++) {
            mu += out[c * plane + ti * size * size + y * size + x];
          }
          mu /= t;
          const den = mu + 1e-6;
          for (let ti = 0; ti < t; ti++) {
            const idx = c * plane + ti * size * size + y * size + x;
            out[idx] = (out[idx] - mu) / den;
          }
        }
      }
    }
    return out;
  }
}

function hrFromBvp(
  bvp: Float32Array | number[],
  fs = 30,
  priorHr: number | null = null,
): { hr: number | null; sqi: number } {
  const n = bvp.length;
  if (n < 32) return { hr: null, sqi: 0 };
  let m = 0;
  for (let i = 0; i < n; i++) m += bvp[i];
  m /= n;
  let s2 = 0;
  const x = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    x[i] = bvp[i] - m;
    s2 += x[i] * x[i];
  }
  const std = Math.sqrt(s2 / n);
  if (std < 1e-8) return { hr: null, sqi: 0 };
  for (let i = 0; i < n; i++) {
    const hann = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (n - 1)));
    x[i] = (x[i] / std) * hann;
  }
  const nFft = 8192;
  const bandP: number[] = [];
  const bandF: number[] = [];
  for (let k = 0; k < nFft / 2; k++) {
    const f = (k * fs) / nFft;
    if (f < 0.7 || f > 3.0) continue;
    let re = 0,
      im = 0;
    const ang = (-2 * Math.PI * k) / nFft;
    for (let t = 0; t < n; t++) {
      re += x[t] * Math.cos(ang * t);
      im += x[t] * Math.sin(ang * t);
    }
    let p = re * re + im * im;
    if (priorHr != null && priorHr >= 40 && priorHr <= 200) {
      const pf = priorHr / 60;
      const w = Math.exp(-0.5 * ((f - pf) / 0.08) ** 2);
      p *= 1 + POS_PRIOR_WEIGHT * w;
    }
    bandP.push(p);
    bandF.push(f);
  }
  if (!bandP.length) return { hr: null, sqi: 0 };
  let bestI = 0;
  for (let i = 1; i < bandP.length; i++) if (bandP[i] > bandP[bestI]) bestI = i;
  const peak = bandP[bestI];
  const noise = bandP.filter((_, i) => Math.abs(i - bestI) > 3);
  const floor =
    noise.length > 0 ? noise.reduce((a, b) => a + b, 0) / noise.length + 1e-12 : 1e-12;
  const sqi = Math.min(1, Math.log1p(peak / floor) / Math.log1p(80));
  return { hr: 60 * bandF[bestI], sqi };
}

export type PhysNetResult = {
  hr_bpm: number | null;
  source: "physnet" | "fallback_pos";
  error?: string;
};

/**
 * Run PhysNet ORT on crop ring. On any failure return fallback_pos (caller supplies POS BPM).
 */
export async function inferPhysNetHr(
  ring: CropRing,
  posFallback: number | null,
): Promise<PhysNetResult> {
  try {
    const input = ring.toInput();
    if (!input) {
      return { hr_bpm: posFallback, source: "fallback_pos", error: "short_buffer" };
    }
    const ort = await import("onnxruntime-web");
    const session = await getSession();
    const tensor = new ort.Tensor("float32", input, [
      1,
      3,
      PHYSNET_FRAMES,
      PHYSNET_SIZE,
      PHYSNET_SIZE,
    ]);
    const out = await session.run({ video: tensor });
    const bvp = out.bvp.data as Float32Array;
    const { hr, sqi } = hrFromBvp(bvp, 30, posFallback);
    if (hr === null || hr < 40 || hr > 200) {
      return { hr_bpm: posFallback, source: "fallback_pos", error: "bad_hr" };
    }
    if (sqi < SQI_GATE) {
      return { hr_bpm: posFallback, source: "fallback_pos", error: "low_sqi" };
    }
    return { hr_bpm: Math.round(hr), source: "physnet" };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "ort_error";
    return { hr_bpm: posFallback, source: "fallback_pos", error: msg };
  }
}

/** Warm-load model (optional, call after consent when toggle on). */
export function preloadPhysNet(): void {
  void getSession().catch(() => {});
}
