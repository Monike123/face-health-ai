/**
 * In-browser PhysNet via ONNX Runtime Web in a worker.
 * Video and crops never leave the device.
 */

import { DISAGREE_BPM, POS_PRIOR_WEIGHT, SQI_GATE } from "@/lib/fusionGates";

export const PHYSNET_FRAMES = 128;
export const PHYSNET_SIZE = 96;
export const PHYSNET_MODEL_URL = "/models/physnet_ubfc1.onnx";
const FPS = 30;
const TIMEOUT_MS = 8000;
const GUARD_KEY = "fh-physnet-busy";

let modelPromise: Promise<ArrayBuffer> | null = null;
let disabled = false;

export function isIos(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
}

function guarded(): boolean {
  try {
    if (sessionStorage.getItem(GUARD_KEY)) disabled = true;
  } catch {
    /* storage blocked */
  }
  return disabled;
}

function setGuard(on: boolean) {
  try {
    if (on) sessionStorage.setItem(GUARD_KEY, "1");
    else sessionStorage.removeItem(GUARD_KEY);
  } catch {
    /* storage blocked */
  }
}

function loadModel(): Promise<ArrayBuffer> {
  modelPromise ??= fetch(PHYSNET_MODEL_URL)
    .then((r) => {
      if (!r.ok) throw new Error(`model_${r.status}`);
      return r.arrayBuffer();
    })
    .catch((err) => {
      modelPromise = null;
      throw err;
    });
  return modelPromise;
}

/** Download model bytes ahead of inference. */
export function preloadPhysNet(): void {
  if (guarded()) return;
  void loadModel().catch(() => {});
}

let cropCtx: CanvasRenderingContext2D | null = null;
let cropBox: [number, number, number, number] | null = null;

export function resetCropBox() {
  cropBox = null;
}

/** Smoothed face crop → 96×96 RGBA. */
export function cropFaceRgb(
  video: HTMLVideoElement,
  landmarks: { x: number; y: number }[],
  size = PHYSNET_SIZE,
  pad = 0.05,
): Uint8ClampedArray | null {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!landmarks.length || vw < 2) return null;
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const p of landmarks) {
    x0 = Math.min(x0, p.x * vw);
    y0 = Math.min(y0, p.y * vh);
    x1 = Math.max(x1, p.x * vw);
    y1 = Math.max(y1, p.y * vh);
  }
  const bw = x1 - x0;
  const bh = y1 - y0;
  const next: [number, number, number, number] = [
    x0 - pad * bw,
    y0 - pad * bh,
    x1 + pad * bw,
    y1 + pad * bh,
  ];
  cropBox = cropBox ? (cropBox.map((v, i) => v + 0.15 * (next[i] - v)) as typeof next) : next;
  const sx = Math.max(0, cropBox[0]);
  const sy = Math.max(0, cropBox[1]);
  const sw = Math.min(vw, cropBox[2]) - sx;
  const sh = Math.min(vh, cropBox[3]) - sy;
  if (sw < 8 || sh < 8) return null;

  if (!cropCtx || cropCtx.canvas.width !== size) {
    const c = document.createElement("canvas");
    c.width = c.height = size;
    cropCtx = c.getContext("2d", { willReadFrequently: true });
  }
  if (!cropCtx) return null;
  cropCtx.drawImage(video, sx, sy, sw, sh, 0, 0, size, size);
  return cropCtx.getImageData(0, 0, size, size).data;
}

/** Timestamped crop buffer resampled onto a fixed 30 fps grid. */
export class CropRing {
  private frames: { t: number; rgb: Uint8Array }[] = [];

  push(rgba: Uint8ClampedArray, tMs: number, size = PHYSNET_SIZE) {
    const n = size * size;
    const rgb = new Uint8Array(n * 3);
    for (let i = 0; i < n; i++) {
      rgb[i * 3] = rgba[i * 4];
      rgb[i * 3 + 1] = rgba[i * 4 + 1];
      rgb[i * 3 + 2] = rgba[i * 4 + 2];
    }
    this.frames.push({ t: tMs, rgb });
    const keepFrom = tMs - (PHYSNET_FRAMES / FPS) * 1000 - 200;
    while (this.frames.length > 1 && this.frames[1].t < keepFrom) this.frames.shift();
  }

  get length() {
    return this.frames.length;
  }

  clear() {
    this.frames = [];
  }

  /** (1,3,T,H,W) float32 AC/DC — matches Python prepare. */
  toInput(t = PHYSNET_FRAMES, size = PHYSNET_SIZE): Float32Array | null {
    const f = this.frames;
    const spanMs = ((t - 1) / FPS) * 1000;
    if (f.length < 30 || f[f.length - 1].t - f[0].t < spanMs * 0.9) return null;
    const px = size * size;
    const plane = t * px;
    const out = new Float32Array(3 * plane);
    const start = f[f.length - 1].t - spanMs;
    let j = 0;
    for (let ti = 0; ti < t; ti++) {
      const at = start + (ti / FPS) * 1000;
      while (j < f.length - 2 && f[j + 1].t < at) j++;
      const a = f[j];
      const b = f[j + 1];
      const w = Math.min(1, Math.max(0, (at - a.t) / Math.max(1e-3, b.t - a.t)));
      for (let i = 0; i < px; i++) {
        for (let c = 0; c < 3; c++) {
          const k = i * 3 + c;
          out[c * plane + ti * px + i] = (a.rgb[k] + w * (b.rgb[k] - a.rgb[k])) / 255;
        }
      }
    }
    for (let c = 0; c < 3; c++) {
      for (let i = 0; i < px; i++) {
        const base = c * plane + i;
        let mu = 0;
        for (let ti = 0; ti < t; ti++) mu += out[base + ti * px];
        mu /= t;
        for (let ti = 0; ti < t; ti++) out[base + ti * px] = (out[base + ti * px] - mu) / (mu + 1e-6);
      }
    }
    return out;
  }
}

function hrFromBvp(
  bvp: Float32Array,
  fs: number,
  priorHr: number,
): { hr: number | null; sqi: number } {
  const n = bvp.length;
  if (n < 32) return { hr: null, sqi: 0 };
  let m = 0;
  for (let i = 0; i < n; i++) m += bvp[i];
  m /= n;
  let s2 = 0;
  for (let i = 0; i < n; i++) s2 += (bvp[i] - m) ** 2;
  const std = Math.sqrt(s2 / n);
  if (std < 1e-8) return { hr: null, sqi: 0 };
  const x = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    x[i] = ((bvp[i] - m) / std) * (0.5 * (1 - Math.cos((2 * Math.PI * i) / (n - 1))));
  }
  const nFft = 8192;
  const bandP: number[] = [];
  const bandF: number[] = [];
  for (let k = Math.ceil((0.7 * nFft) / fs); (k * fs) / nFft <= 3.0; k++) {
    const f = (k * fs) / nFft;
    let re = 0,
      im = 0;
    const ang = (-2 * Math.PI * k) / nFft;
    for (let t = 0; t < n; t++) {
      re += x[t] * Math.cos(ang * t);
      im += x[t] * Math.sin(ang * t);
    }
    const w = Math.exp(-0.5 * ((f - priorHr / 60) / 0.08) ** 2);
    bandP.push((re * re + im * im) * (1 + POS_PRIOR_WEIGHT * w));
    bandF.push(f);
  }
  let bestI = 0;
  for (let i = 1; i < bandP.length; i++) if (bandP[i] > bandP[bestI]) bestI = i;
  const noise = bandP.filter((_, i) => Math.abs(i - bestI) > 3);
  const floor = noise.reduce((a, b) => a + b, 0) / Math.max(1, noise.length) + 1e-12;
  const sqi = Math.min(1, Math.log1p(bandP[bestI] / floor) / Math.log1p(80));
  return { hr: 60 * bandF[bestI], sqi };
}

/** SQI-weighted blend; on strong disagreement the cleaner estimate wins. */
export function fuseHr(classical: number, classicalSqi: number, phys: number, physSqi: number): number {
  const a = Math.max(0.01, classicalSqi);
  const b = Math.max(0.01, physSqi);
  if (Math.abs(classical - phys) > DISAGREE_BPM) return b > a ? phys : classical;
  return (classical * a + phys * b) / (a + b);
}

function runWorker(model: ArrayBuffer, input: Float32Array): Promise<Float32Array> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./physnet.worker.ts", import.meta.url), { type: "module" });
    const done = (fn: () => void) => {
      clearTimeout(timer);
      worker.terminate();
      fn();
    };
    const timer = setTimeout(() => done(() => reject(new Error("timeout"))), TIMEOUT_MS);
    worker.onmessage = (e: MessageEvent<{ bvp?: Float32Array; error?: string }>) =>
      done(() => (e.data.bvp ? resolve(e.data.bvp) : reject(new Error(e.data.error))));
    worker.onerror = () => done(() => reject(new Error("worker_error")));
    const copy = model.slice(0);
    worker.postMessage(
      {
        model: copy,
        input,
        dims: [1, 3, PHYSNET_FRAMES, PHYSNET_SIZE, PHYSNET_SIZE],
        threads: isIos() ? 1 : Math.min(4, navigator.hardwareConcurrency || 1),
      },
      [copy, input.buffer],
    );
  });
}

/** Fused heart rate; returns the classical estimate whenever PhysNet is unusable. */
export async function inferFusedHr(ring: CropRing, classical: number, classicalSqi: number): Promise<number> {
  if (guarded() || typeof Worker === "undefined") return classical;
  const input = ring.toInput();
  ring.clear();
  if (!input) return classical;
  let model: ArrayBuffer;
  try {
    model = await Promise.race([
      loadModel(),
      new Promise<never>((_, rej) => setTimeout(() => rej(new Error("timeout")), TIMEOUT_MS)),
    ]);
  } catch {
    return classical;
  }
  setGuard(true);
  try {
    const bvp = await runWorker(model, input);
    const { hr, sqi } = hrFromBvp(bvp, FPS, classical);
    if (hr === null || hr < 45 || hr > 180 || sqi < SQI_GATE) return classical;
    return fuseHr(classical, classicalSqi, hr, sqi);
  } catch {
    disabled = true;
    return classical;
  } finally {
    setGuard(false);
  }
}
