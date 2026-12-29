"use client";

import { FaceLandmarker, FilesetResolver } from "@mediapipe/tasks-vision";
import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import Icon from "../Icon";
import Report from "./Report";
import { analyzeScan, flashStage, levelFlashTrace, liveHrEstimate, type ScanResult } from "@/lib/rppg";
import { assessQuality, canStartScan, resetQualityState, type QualityFlags } from "@/lib/quality";
import { namedRoiPolygons, roiPolygons, sampleRoiRgb } from "@/lib/roi";
import { newRegionTrace, REGION_IDS, REGION_LABEL, regionScores, type RegionScores } from "@/lib/regions";
import FaceMap from "../three/FaceMap";
import { buildReport, type Profile, type Report as ReportData } from "@/lib/report";
import {
  CropRing,
  cropFaceRgb,
  inferFusedHr,
  isIos,
  preloadPhysNet,
  resetCropBox,
} from "@/lib/physnetOrt";

const SCAN_S = 30;
const MAX_S = 40;
const GOOD_SAMPLES = 120;
const MIN_SAMPLES = 90;
const CROP_WINDOW_S = 4.3;
const SAMPLE_W = 192;
const WASM_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3/wasm";
const MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";
const APP_VERSION = "1.0.0";
const FLASH = [
  ["#e5252a", "Red"],
  ["#22c55e", "Green"],
  ["#2f6bff", "Blue"],
  ["#ffffff", "White"],
] as const;

type Phase = "profile" | "loading" | "ready" | "scanning" | "processing" | "result" | "error";
type Lm = { x: number; y: number; z: number }[];
type Samples = { t: number[]; rgb: number[][]; missed: number; moving: number; checks: number; start: number };
const newSamples = (): Samples => ({ t: [], rgb: [], missed: 0, moving: 0, checks: 0, start: 0 });

async function createLandmarker(cpu: boolean): Promise<FaceLandmarker> {
  const fileset = await FilesetResolver.forVisionTasks(WASM_URL);
  const make = (delegate: "GPU" | "CPU") =>
    FaceLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: MODEL_URL, delegate },
      runningMode: "VIDEO",
      numFaces: 1,
    });
  if (cpu) return make("CPU");
  try {
    return await make("GPU");
  } catch {
    return make("CPU");
  }
}

function cameraError(e: unknown): string {
  const name = e instanceof DOMException ? e.name : "";
  const ios = isIos();
  if (!navigator.mediaDevices?.getUserMedia)
    return ios
      ? "This browser cannot open the camera. Open this page in Safari."
      : "This browser cannot open the camera. Use a current browser over HTTPS.";
  if (name === "NotAllowedError" || name === "SecurityError")
    return ios
      ? "Camera access is blocked. In Safari, tap the page menu, open Website Settings and allow Camera. If you opened this link inside another app, open it in Safari instead."
      : "Camera permission was denied. Allow camera access in your browser settings and try again.";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "No usable camera was found.";
  if (name === "NotReadableError") return "Your camera is being used by another app. Close it and try again.";
  return "Could not start the camera or load the face tracker. Check your connection and try again.";
}

function deviceClass(): string {
  const ua = navigator.userAgent;
  if (/iPad|Tablet/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1)) return "tablet";
  if (/Mobi|Android|iPhone/i.test(ua)) return "mobile";
  return "desktop";
}

function drawGuide(
  ctx: CanvasRenderingContext2D,
  lm: Lm | null,
  ok: boolean,
  progress: number | null,
  scan?: { color: string; sweep: number | null },
) {
  const { width: w, height: h } = ctx.canvas;
  ctx.clearRect(0, 0, w, h);
  let cx = w / 2,
    cy = h / 2,
    rx = Math.min(w, h) * 0.28,
    ry = rx * 1.3;
  if (lm) {
    let x0 = 1,
      y0 = 1,
      x1 = 0,
      y1 = 0;
    for (const p of lm) {
      x0 = Math.min(x0, p.x);
      y0 = Math.min(y0, p.y);
      x1 = Math.max(x1, p.x);
      y1 = Math.max(y1, p.y);
    }
    cx = ((x0 + x1) / 2) * w;
    cy = ((y0 + y1) / 2) * h;
    rx = ((x1 - x0) / 2) * w * 1.15;
    ry = ((y1 - y0) / 2) * h * 1.2;
  }
  const lw = Math.max(3, w * 0.006);
  if (scan) {
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.clip();
    ctx.globalAlpha = scan.color === "#ffffff" ? 0.06 : 0.22;
    ctx.fillStyle = scan.color;
    ctx.fillRect(cx - rx, cy - ry, rx * 2, ry * 2);
    if (lm) {
      ctx.globalAlpha = 0.55;
      ctx.fillStyle = "#ffffff";
      const d = Math.max(1.5, w * 0.003);
      for (let i = 0; i < lm.length; i += 3) ctx.fillRect(lm[i].x * w, lm[i].y * h, d, d);
    }
    if (scan.sweep !== null) {
      const y = cy - ry + scan.sweep * ry * 2;
      const band = ry * 0.35;
      const g = ctx.createLinearGradient(0, y - band, 0, y);
      g.addColorStop(0, "rgba(156,228,82,0)");
      g.addColorStop(1, "rgba(156,228,82,0.55)");
      ctx.globalAlpha = 1;
      ctx.fillStyle = g;
      ctx.fillRect(cx - rx, y - band, rx * 2, band);
      ctx.fillStyle = "#c8f59a";
      ctx.fillRect(cx - rx, y - lw / 2, rx * 2, lw);
    }
    ctx.restore();
    if (lm) {
      ctx.lineWidth = lw * 0.6;
      ctx.strokeStyle = "rgba(255,255,255,0.9)";
      ctx.fillStyle = "rgba(156,228,82,0.18)";
      for (const poly of Object.values(namedRoiPolygons(lm, w, h))) {
        ctx.beginPath();
        poly.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }
    if (scan.sweep !== null) {
      const p = (scan.sweep * 2) % 1;
      ctx.globalAlpha = 0.7 * (1 - p);
      ctx.strokeStyle = scan.color === "#ffffff" ? "#9ce452" : "#ffffff";
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx * (1 + 0.18 * p), ry * (1 + 0.18 * p), 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }
  ctx.lineWidth = lw;
  ctx.strokeStyle = progress === null && ok ? "#9ce452" : "rgba(255,255,255,0.55)";
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.stroke();
  if (progress !== null) {
    ctx.strokeStyle = "#9ce452";
    ctx.lineCap = "round";
    ctx.lineWidth = lw * 1.6;
    ctx.beginPath();
    // Counter-clockwise because the canvas is mirrored.
    ctx.ellipse(cx, cy, rx, ry, 0, -Math.PI / 2, -Math.PI / 2 - progress * Math.PI * 2, true);
    ctx.stroke();
  }
}

const EMPTY_Q: QualityFlags = {
  face: false,
  centered: false,
  distance: false,
  framing: false,
  lighting: false,
  stillness: false,
  tip: null,
};

const CONDITIONS = [
  ["lighting", "Lighting", "Use a well-lit room."],
  ["centered", "Centered", "Keep your face in the middle."],
  ["distance", "Distance", "Fill the guide without getting too close."],
  ["stillness", "Movement", "Stay still during the scan."],
] as const;

const LIMITS = { age: [10, 100], heightCm: [100, 230], weightKg: [25, 250] } as const;
type Form = { age: string; gender: string; heightCm: string; weightKg: string };

function validateProfile(f: Form): Partial<Record<keyof Form, string>> {
  const errs: Partial<Record<keyof Form, string>> = {};
  for (const k of Object.keys(LIMITS) as (keyof typeof LIMITS)[]) {
    const v = Number(f[k]);
    const [lo, hi] = LIMITS[k];
    if (!f[k] || !Number.isFinite(v) || v < lo || v > hi) errs[k] = `Enter a value from ${lo} to ${hi}.`;
  }
  if (!f.gender) errs.gender = "Choose a gender.";
  return errs;
}

export default function ScanClient() {
  const [phase, setPhase] = useState<Phase>("profile");
  const [form, setForm] = useState<Form>({ age: "", gender: "", heightCm: "", weightKg: "" });
  const [errors, setErrors] = useState<Partial<Record<keyof Form, string>>>({});
  const [shake, setShake] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [quality, setQuality] = useState<QualityFlags>(EMPTY_Q);
  const [needsTap, setNeedsTap] = useState(false);
  const [ratio, setRatio] = useState(4 / 3);
  const [secondsLeft, setSecondsLeft] = useState(SCAN_S);
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState(0);
  const [liveBpm, setLiveBpm] = useState<number | null>(null);
  const [regions, setRegions] = useState<RegionScores>({ forehead: 0, left_malar: 0, right_malar: 0 });
  const [trace, setTrace] = useState<number[]>([]);
  const [result, setResult] = useState<{ scan: ScanResult; report: ReportData; date: Date; regions: RegionScores } | null>(null);
  const [error, setError] = useState("");

  const videoRef = useRef<HTMLVideoElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const landmarkerRef = useRef<Promise<FaceLandmarker> | null>(null);
  const loopRef = useRef(0);
  const scanningRef = useRef(false);
  const samplesRef = useRef<Samples>(newSamples());
  const regionRef = useRef(newRegionTrace());
  const profileRef = useRef<Profile | null>(null);
  const wakeRef = useRef<WakeLockSentinel | null>(null);
  const cropsRef = useRef(new CropRing());

  function loadLandmarker(cpu = isIos()) {
    landmarkerRef.current ??= createLandmarker(cpu).catch((e) => {
      landmarkerRef.current = null;
      throw e;
    });
    return landmarkerRef.current;
  }

  function closeLandmarker() {
    void landmarkerRef.current?.then((l) => l.close()).catch(() => {});
    landmarkerRef.current = null;
  }

  function stopCamera() {
    loopRef.current++;
    scanningRef.current = false;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    void wakeRef.current?.release().catch(() => {});
    wakeRef.current = null;
  }

  function fail(msg: string) {
    stopCamera();
    regionRef.current = newRegionTrace();
    setError(msg);
    setPhase("error");
  }

  useEffect(() => {
    void loadLandmarker().catch(() => {});
    const abort = () => {
      if (!streamRef.current) return;
      fail("The scan stopped because the page was hidden. Start again.");
    };
    const onVis = () => document.hidden && abort();
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pagehide", abort);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pagehide", abort);
      stopCamera();
      closeLandmarker();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function onProfile(e: FormEvent) {
    e.preventDefault();
    const errs = validateProfile(form);
    setErrors(errs);
    if (Object.keys(errs).length) {
      setShake(true);
      return;
    }
    const p: Profile = {
      age: Number(form.age),
      gender: form.gender as Profile["gender"],
      heightCm: Number(form.heightCm),
      weightKg: Number(form.weightKg),
    };
    profileRef.current = p;
    setProfile(p);
    void startCamera();
  }

  async function startCamera() {
    stopCamera();
    const id = loopRef.current;
    setPhase("loading");
    setError("");
    setResult(null);
    setNeedsTap(false);
    setQuality(EMPTY_Q);
    resetQualityState();
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("no_media");
      // Request the camera inside the tap handler; load the tracker alongside it.
      const streamP = navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 }, facingMode: "user" },
        audio: false,
      });
      const lmP = loadLandmarker();
      lmP.catch(() => {});
      const stream = await streamP;
      if (id !== loopRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      streamRef.current = stream;
      const video = videoRef.current!;
      video.muted = true;
      video.srcObject = stream;
      video.play().catch(() => setNeedsTap(true));
      setTimeout(() => id === loopRef.current && video.paused && setNeedsTap(true), 3000);
      const lm = await lmP;
      await waitForVideo(video);
      if (id !== loopRef.current) return;
      setNeedsTap(false);
      setRatio(video.videoWidth / video.videoHeight);
      setPhase("ready");
      startLoop(id, lm);
      preloadPhysNet();
    } catch (e) {
      if (id === loopRef.current) fail(cameraError(e));
    }
  }

  function startLoop(id: number, initial: FaceLandmarker) {
    let lmApi: FaceLandmarker | null = initial;
    let fellBack = isIos();
    const frame = document.createElement("canvas");
    const mask = document.createElement("canvas");
    const frameCtx = frame.getContext("2d", { willReadFrequently: true })!;
    const maskCtx = mask.getContext("2d", { willReadFrequently: true })!;
    let lastVideoTime = -1;
    let lastDetect = 0;
    let lastTs = 0;
    let lastHud = 0;
    let lastLive = 0;
    let face: Lm | null = null;
    let prevNose: { x: number; y: number } | null = null;
    let q = EMPTY_Q;
    let target = SCAN_S;
    let useRaf = false;
    let watchdog = 0;
    let pending = false;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let shownStage = -1;
    let lastRegion = 0;

    const schedule = () => {
      const v = videoRef.current;
      if (id !== loopRef.current || !v) return;
      pending = true;
      if (!useRaf && typeof v.requestVideoFrameCallback === "function") {
        const handle = v.requestVideoFrameCallback(() => run());
        watchdog = window.setTimeout(() => {
          v.cancelVideoFrameCallback(handle);
          useRaf = true;
          run();
        }, 500);
      } else {
        requestAnimationFrame(() => run());
      }
    };

    const run = () => {
      if (!pending) return;
      pending = false;
      clearTimeout(watchdog);
      try {
        tick(performance.now());
      } catch (e) {
        console.error(e);
        fail("The scan hit a problem on this device. Try again.");
      }
    };

    const tick = (now: number) => {
      const video = videoRef.current;
      const overlay = overlayRef.current;
      if (id !== loopRef.current || !video || !overlay) return;
      if (video.readyState < 2 || video.currentTime === lastVideoTime) return schedule();
      lastVideoTime = video.currentTime;

      const vw = video.videoWidth;
      const vh = video.videoHeight;
      if (overlay.width !== vw || overlay.height !== vh) {
        overlay.width = vw;
        overlay.height = vh;
        frame.width = mask.width = SAMPLE_W;
        frame.height = mask.height = Math.round((SAMPLE_W * vh) / vw);
        setRatio(vw / vh);
      }

      const scanning = scanningRef.current;
      const detected = Boolean(lmApi) && now - lastDetect >= (scanning ? 100 : 66);
      if (lmApi && detected) {
        lastDetect = now;
        lastTs = Math.max(lastTs + 1, Math.round(now));
        try {
          face = lmApi.detectForVideo(video, lastTs).faceLandmarks[0] ?? null;
        } catch (e) {
          if (fellBack) throw e;
          fellBack = true;
          lmApi = null;
          face = null;
          closeLandmarker();
          loadLandmarker(true).then(
            (l) => (lmApi = l),
            () => id === loopRef.current && fail("Could not load the face tracker. Try again."),
          );
        }
      }

      const sample = () => {
        if (!face) return null;
        frameCtx.drawImage(video, 0, 0, frame.width, frame.height);
        return sampleRoiRgb(frameCtx, maskCtx, roiPolygons(face, frame.width, frame.height))?.fused ?? null;
      };
      const octx = overlay.getContext("2d")!;

      if (!scanning) {
        if (now - lastHud >= 200) {
          lastHud = now;
          q = assessQuality({ landmarks: face, fusedRgb: sample(), sampleW: frame.width, sampleH: frame.height, now });
          setQuality(q);
        }
        drawGuide(octx, face, canStartScan(q), null);
        return schedule();
      }

      const s = samplesRef.current;
      if (!s.start) {
        s.start = now;
        target = SCAN_S;
        prevNose = null;
      }
      const elapsed = (now - s.start) / 1000;
      const k = flashStage(elapsed);
      if (k !== shownStage) {
        shownStage = k;
        setStage(k);
      }
      const rgb = sample();
      if (rgb && face) {
        s.t.push(now);
        s.rgb.push(rgb);
        if (detected) {
          const nose = face[1];
          s.checks++;
          if (prevNose && Math.hypot(nose.x - prevNose.x, nose.y - prevNose.y) > 0.015) s.moving++;
          prevNose = nose;
        }
        if (elapsed >= target - CROP_WINDOW_S - 0.3) {
          const crop = cropFaceRgb(video, face);
          if (crop) cropsRef.current.push(crop, now);
        }
      } else {
        s.missed++;
      }
      if (now - lastRegion >= 500) {
        lastRegion = now;
        const polys = rgb && face ? namedRoiPolygons(face, frame.width, frame.height) : null;
        const per = polys ? sampleRoiRgb(frameCtx, maskCtx, Object.values(polys), polys)?.regions : undefined;
        const rt = regionRef.current;
        rt.forehead.push(per?.forehead ?? null);
        // The preview is mirrored, so swap cheeks to match what the user sees.
        rt.left_malar.push(per?.right_malar ?? null);
        rt.right_malar.push(per?.left_malar ?? null);
        setRegions(regionScores({ forehead: rt.forehead.slice(-8), left_malar: rt.left_malar.slice(-8), right_malar: rt.right_malar.slice(-8) }));
        const g = s.rgb.slice(-90).map((c) => c[1]);
        const avg = g.reduce((a, b) => a + b, 0) / (g.length || 1);
        const peak = Math.max(0.5, ...g.map((v) => Math.abs(v - avg)));
        setTrace(g.map((v) => (v - avg) / peak));
      }

      if (elapsed >= target && target === SCAN_S && s.t.length < GOOD_SAMPLES) {
        target = MAX_S;
        cropsRef.current.clear();
      }
      const prog = Math.min(1, elapsed / target);
      drawGuide(octx, face, true, prog, { color: FLASH[k][0], sweep: still ? null : (elapsed % 2.4) / 2.4 });

      if (now - lastHud >= 200) {
        lastHud = now;
        setProgress(prog);
        setSecondsLeft(Math.max(0, Math.ceil(target - elapsed)));
      }
      if (now - lastLive >= 1000) {
        lastLive = now;
        const lv = levelFlashTrace(s.t, s.rgb, s.start);
        const bpm = liveHrEstimate(lv.t, lv.rgb);
        if (bpm !== null) setLiveBpm(bpm);
      }
      if (elapsed >= target) {
        void finish();
        return;
      }
      schedule();
    };

    schedule();
  }

  function beginScan() {
    samplesRef.current = newSamples();
    regionRef.current = newRegionTrace();
    setRegions({ forehead: 0, left_malar: 0, right_malar: 0 });
    setTrace([]);
    cropsRef.current.clear();
    resetCropBox();
    setSecondsLeft(SCAN_S);
    setProgress(0);
    setStage(0);
    setLiveBpm(null);
    scanningRef.current = true;
    setPhase("scanning");
    window.scrollTo({ top: 0 });
    void navigator.wakeLock?.request("screen").then(
      (w) => {
        if (scanningRef.current) wakeRef.current = w;
        else void w.release();
      },
      () => {},
    );
  }

  function stopScan() {
    scanningRef.current = false;
    regionRef.current = newRegionTrace();
    cropsRef.current.clear();
    void wakeRef.current?.release().catch(() => {});
    wakeRef.current = null;
    resetQualityState();
    setPhase("ready");
  }

  async function finish() {
    stopCamera();
    closeLandmarker();
    setPhase("processing");
    const s = samplesRef.current;
    const total = s.t.length + s.missed;
    const faceFrac = total ? s.t.length / total : 0;
    if (s.t.length < MIN_SAMPLES || faceFrac < 0.65)
      return fail("Your face was not visible for long enough. Keep your face centered and try again.");
    await new Promise((r) => setTimeout(r, 50));
    try {
      const t0 = s.t[0];
      const span = (s.t[s.t.length - 1] - t0) / 1000;
      const lv = levelFlashTrace(s.t, s.rgb, s.start);
      const scan = analyzeScan(
        lv.t.map((t) => t - lv.t[0]),
        lv.rgb,
        { faceFrac, measuredFps: s.t.length / Math.max(span, 1) },
      );
      const heartRate = await inferFusedHr(cropsRef.current, scan.hr_bpm!, scan.sqi);
      const fused = { ...scan, hr_bpm: Math.round(heartRate * 100) / 100 };
      const report = buildReport(fused, profileRef.current!, {
        heartRate: fused.hr_bpm,
        faceFrac,
        motionFrac: s.moving / Math.max(1, s.checks),
      });
      setResult({ scan: fused, report, date: new Date(), regions: regionScores(regionRef.current) });
      setPhase("result");
      window.scrollTo({ top: 0 });
    } catch (e) {
      console.error(e);
      fail("We could not analyze this scan. Try again in brighter light.");
    } finally {
      regionRef.current = newRegionTrace();
      setTrace([]);
    }
  }

  const field = (k: keyof typeof LIMITS, label: string) => (
    <label className="fh-field">
      {label}
      <input
        type="number"
        inputMode="decimal"
        min={LIMITS[k][0]}
        max={LIMITS[k][1]}
        step="any"
        value={form[k]}
        aria-invalid={Boolean(errors[k])}
        aria-describedby={errors[k] ? `${k}-err` : undefined}
        onChange={(e) => setForm({ ...form, [k]: e.target.value })}
      />
      {errors[k] && (
        <span id={`${k}-err`} className="fh-error">
          {errors[k]}
        </span>
      )}
    </label>
  );

  const capture = phase === "loading" || phase === "ready" || phase === "scanning";
  const scanning = phase === "scanning";

  return (
    <>
      {phase === "profile" && (
        <div className="fh-narrow fh-step">
          <h1 className="fh-h2">Tell us about yourself</h1>
          <p className="fh-sub">These details shape your report and stay on this device.</p>
          <form
            className={`fh-form${shake ? " fh-shake" : ""}`}
            onAnimationEnd={() => setShake(false)}
            noValidate
            onSubmit={onProfile}
          >
            <div className="fh-form-row">
              {field("age", "Age")}
              <label className="fh-field">
                Gender
                <select
                  value={form.gender}
                  aria-invalid={Boolean(errors.gender)}
                  aria-describedby={errors.gender ? "gender-err" : undefined}
                  onChange={(e) => setForm({ ...form, gender: e.target.value })}
                >
                  <option value="">Choose</option>
                  <option value="female">Female</option>
                  <option value="male">Male</option>
                </select>
                {errors.gender && (
                  <span id="gender-err" className="fh-error">
                    {errors.gender}
                  </span>
                )}
              </label>
            </div>
            <div className="fh-form-row">
              {field("heightCm", "Height (cm)")}
              {field("weightKg", "Weight (kg)")}
            </div>
            <button type="submit" className="fh-btn fh-btn-primary fh-btn-lg fh-btn-block">
              Continue to camera
            </button>
            <p className="fh-note" style={{ marginTop: 0 }}>
              By continuing you agree this is a wellness estimate and not a medical measurement.
            </p>
          </form>
        </div>
      )}

      {scanning && <div className="fh-flash" style={{ background: FLASH[stage][0] }} aria-hidden />}
      <div className={`fh-capture${scanning ? " fh-capture-center" : ""}`} hidden={!capture}>
        <div className="fh-cam" style={{ "--cam-ratio": ratio } as CSSProperties}>
          <video ref={videoRef} autoPlay playsInline muted />
          <canvas ref={overlayRef} aria-hidden />
          {scanning && (
            <>
              <div key={stage} className="fh-cam-tint" style={{ borderColor: FLASH[stage][0] }} aria-hidden />
              <div className="fh-brackets" aria-hidden />
              <span className="fh-cam-badge num">
                <i style={{ background: FLASH[stage][0] }} />
                {Math.round(progress * 100)}% · {FLASH[stage][1]} light
              </span>
            </>
          )}
          {phase === "loading" && (
            <div className="fh-cam-cover" role="status">
              {needsTap ? (
                <button
                  className="fh-btn fh-btn-primary"
                  onClick={() => void videoRef.current?.play().then(() => setNeedsTap(false), () => {})}
                >
                  Tap to start camera
                </button>
              ) : (
                <>
                  <div className="fh-spin" />
                  <span>Opening camera</span>
                </>
              )}
            </div>
          )}
        </div>

        {scanning ? (
          <div className="fh-step fh-scan-panel">
            <ol className="fh-stages" aria-label="Scan light">
              {FLASH.map(([color, name], i) => (
                <li key={name} className={i === stage ? "on" : i < stage ? "done" : undefined} aria-current={i === stage ? "step" : undefined}>
                  <span style={{ background: color }} />
                  {name}
                </li>
              ))}
            </ol>
            <div className="fh-progress" aria-hidden>
              <span style={{ transform: `scaleX(${progress})` }} />
            </div>
            <div className="fh-live num">
              <div>
                <span className="fh-live-value">{secondsLeft}</span>
                <small>Seconds remaining</small>
              </div>
              <div>
                <span className="fh-live-value fh-beat">
                  <Icon name="heart" size={26} />
                  {liveBpm ?? "…"}
                </span>
                <small>Live heart rate (bpm)</small>
              </div>
            </div>
            <div className="fh-regions-live">
              <FaceMap scores={regions} />
              <ul className="num">
                {REGION_IDS.map((id) => (
                  <li key={id}>
                    <span>{REGION_LABEL[id]}</span>
                    <i><b style={{ transform: `scaleX(${regions[id] / 100})` }} /></i>
                  </li>
                ))}
              </ul>
              <svg className="fh-live-trace" viewBox="0 0 180 40" preserveAspectRatio="none" role="img" aria-label="Live skin signal">
                {trace.length > 1 && (
                  <polyline points={trace.map((v, i) => `${(i / (trace.length - 1)) * 180},${20 - v * 17}`).join(" ")} fill="none" stroke="var(--primary-strong)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
                )}
              </svg>
            </div>
            <p className="muted" style={{ marginBottom: "0.6rem", textAlign: "center" }}>
              Stay centered and keep still
            </p>
            <button className="fh-btn fh-btn-ghost fh-btn-block" onClick={stopScan}>
              Stop
            </button>
          </div>
        ) : (
          capture && (
            <div className="fh-step">
              <h1 className="fh-h2">Get in position</h1>
              <p className="fh-sub" aria-live="polite">
                {phase === "loading" ? "Allow camera access when asked." : (quality.tip ?? "You are ready to scan.")}
              </p>
              <ul className="fh-conditions">
                {CONDITIONS.map(([k, title, hint]) => (
                  <li key={k} className={quality[k] ? "ok" : undefined}>
                    <Icon name={quality[k] ? "check" : "circle"} />
                    <span>
                      <strong>
                        {title}
                        <span className="sr-only">{quality[k] ? ", met" : ", not met"}</span>
                      </strong>
                      <small>{hint}</small>
                    </span>
                  </li>
                ))}
              </ul>
              <button
                className="fh-btn fh-btn-primary fh-btn-lg fh-btn-block"
                disabled={phase !== "ready" || !canStartScan(quality)}
                onClick={beginScan}
              >
                Start scan
              </button>
            </div>
          )
        )}
      </div>

      {phase === "processing" && (
        <div className="fh-center fh-step" role="status">
          <div className="fh-orb" aria-hidden>
            <span />
            <span />
            <Icon name="heart" size={34} />
          </div>
          <h1 className="fh-h2">Analyzing your scan</h1>
          <p className="muted">Building your wellness report.</p>
        </div>
      )}

      {phase === "result" && result && profile && (
        <Report report={result.report} profile={profile} date={result.date} waveform={result.scan.waveform} regions={result.regions} onRescan={startCamera}>
          <Feedback scan={result.scan} samples={samplesRef} />
        </Report>
      )}

      {phase === "error" && (
        <div className="fh-narrow fh-step" role="alert">
          <h1 className="fh-h2">Scan interrupted</h1>
          <p className="fh-sub" style={{ marginBottom: "1.5rem" }}>
            {error}
          </p>
          <button className="fh-btn fh-btn-primary fh-btn-lg fh-btn-block" onClick={startCamera}>
            Try again
          </button>
        </div>
      )}
    </>
  );
}

function waitForVideo(video: HTMLVideoElement): Promise<void> {
  return new Promise((resolve, reject) => {
    const started = performance.now();
    const check = () => {
      if (video.videoWidth > 0 && !video.paused) return resolve();
      if (performance.now() - started > 60_000) return reject(new Error("video_timeout"));
      setTimeout(check, 50);
    };
    check();
  });
}

function Feedback({ scan, samples }: { scan: ScanResult; samples: React.RefObject<Samples> }) {
  const [f, setF] = useState({ accuracy: "", experience: "", refBpm: "", refDevice: "", comment: "" });
  const [traceConsent, setTraceConsent] = useState(false);
  const [state, setState] = useState<"idle" | "busy" | "done" | "error">("idle");
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  async function send(e: FormEvent) {
    e.preventDefault();
    setState("busy");
    const s = samples.current;
    try {
      const res = await fetch("/api/v1/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scan_id: scan.scan_id,
          hr_bpm: scan.hr_bpm,
          hr_lo: scan.hr_lo,
          hr_hi: scan.hr_hi,
          confidence: scan.confidence,
          confidence_label: scan.confidence_label,
          sqi: scan.sqi,
          accuracy: f.accuracy,
          experience: Number(f.experience),
          reference_bpm: f.refBpm ? Number(f.refBpm) : null,
          reference_device: f.refDevice || null,
          comment: f.comment || null,
          trace_consent: traceConsent,
          trace: traceConsent ? { t_ms: s.t.map((t) => t - s.t[0]), rgb: s.rgb } : null,
          device_class: deviceClass(),
          app_version: APP_VERSION,
        }),
      });
      setState(res.ok ? "done" : "error");
    } catch {
      setState("error");
    }
  }

  if (state === "done") return <p role="status">Thanks. Your feedback was saved.</p>;

  return (
    <form className="fh-form" onSubmit={send}>
      <label className="fh-field">
        How accurate did this feel?
        <select required value={f.accuracy} onChange={set("accuracy")}>
          <option value="">Choose</option>
          <option value="accurate">Accurate</option>
          <option value="slightly_off">Slightly off</option>
          <option value="way_off">Way off</option>
          <option value="not_sure">Not sure</option>
        </select>
      </label>
      <label className="fh-field">
        Experience (1 to 5)
        <select required value={f.experience} onChange={set("experience")}>
          <option value="">Choose</option>
          {[1, 2, 3, 4, 5].map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </label>
      <div className="fh-form-row">
        <label className="fh-field">
          Reference heart rate (optional)
          <input type="number" min={30} max={220} value={f.refBpm} onChange={set("refBpm")} />
        </label>
        <label className="fh-field">
          Reference device (optional)
          <input type="text" maxLength={80} value={f.refDevice} onChange={set("refDevice")} />
        </label>
      </div>
      <label className="fh-field">
        Comment (optional)
        <textarea maxLength={500} rows={2} value={f.comment} onChange={set("comment")} />
      </label>
      <label className="fh-check">
        <input type="checkbox" checked={traceConsent} onChange={(e) => setTraceConsent(e.target.checked)} />
        <span>Share anonymous colour-signal data to improve FaceHealth</span>
      </label>
      {state === "error" && (
        <p className="fh-error" role="alert">
          Feedback could not be sent. Try again.
        </p>
      )}
      <button className="fh-btn fh-btn-primary" disabled={state === "busy"}>
        {state === "busy" ? "Sending" : "Send feedback"}
      </button>
    </form>
  );
}
