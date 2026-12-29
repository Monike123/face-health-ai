"use client";

import { AnimatePresence, motion, useInView, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import Icon from "./Icon";
import { PulseLine } from "./Site";
import Face3D from "./three/Face3D";

const STEPS = [
  { icon: "user", title: "Your details", body: "Enter your age, gender, height and weight. They stay on your device." },
  { icon: "sun", title: "Good light", body: "Sit in a well-lit room with light falling evenly on your face. Drag the light to try it." },
  { icon: "camera", title: "Face the camera", body: "Center your face and keep still while the 30-second scan reads your forehead and cheeks." },
  { icon: "report", title: "Your report", body: "See your personal wellness report as soon as the scan finishes." },
] as const;

const FIELDS = [["Age", "30"], ["Gender", "Female"], ["Height", "165 cm"], ["Weight", "60 kg"]];

function Details() {
  return (
    <div className="fh-demo-form">
      {FIELDS.map(([k, v], i) => (
        <motion.div key={k} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.25 }}>
          <span>{k}</span>
          <motion.b initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.4 + i * 0.35 }}>{v}</motion.b>
        </motion.div>
      ))}
      <motion.p initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 1.9 }}>
        <Icon name="lock" size={18} /> Stays on your device
      </motion.p>
    </div>
  );
}

function Light({ onTouch, playing }: { onTouch: () => void; playing: boolean }) {
  const [x, setX] = useState(-0.8);
  const [held, setHeld] = useState(false);
  const pos = useRef(-0.8);
  const still = useReducedMotion();
  useEffect(() => {
    if (held || still || !playing) return;
    const from = pos.current;
    const t0 = performance.now();
    let id = 0;
    const tick = (now: number) => {
      const k = Math.min(1, (now - t0) / 2200);
      pos.current = from * (1 - k * (2 - k));
      setX(pos.current);
      if (k < 1) id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [held, still, playing]);
  const ok = Math.abs(x) < 0.3;
  return (
    <div className="fh-demo-light">
      <Face3D light={x} />
      <label className="fh-light-ctl">
        <Icon name="sun" size={20} />
        <input
          type="range"
          min={-1}
          max={1}
          step={0.01}
          value={x}
          aria-label="Light position"
          onPointerDown={() => {
            setHeld(true);
            onTouch();
          }}
          onChange={(e) => {
            setHeld(true);
            onTouch();
            setX(Number(e.target.value));
          }}
        />
        <span className={ok ? "ok" : undefined} aria-live="polite">
          <Icon name={ok ? "check" : "circle"} size={18} />
          {ok ? "Good light" : "Move the light in front"}
        </span>
      </label>
    </div>
  );
}

function Camera() {
  return (
    <div className="fh-demo-cam">
      <Face3D rays />
      <div className="fh-brackets" aria-hidden />
      <motion.div className="fh-demo-wave" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.8 }}>
        <PulseLine />
      </motion.div>
    </div>
  );
}

function ReportDemo() {
  return (
    <div className="fh-demo-report">
      {["Heart rate", "Breathing", "Stress score", "Wellness"].map((l, i) => (
        <motion.div key={l} initial={{ opacity: 0, y: 20, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ delay: i * 0.12 }}>
          <b>{l}</b>
          <span className="fh-demo-bar" />
          <span className="fh-demo-line" />
        </motion.div>
      ))}
    </div>
  );
}

export default function Walkthrough() {
  const [[step, dir], setStep] = useState<[number, number]>([0, 1]);
  const [choice, setPlaying] = useState<boolean | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { amount: "some" });
  const still = useReducedMotion();
  const playing = choice ?? !(still && inView);
  const auto = playing && inView;

  useEffect(() => {
    if (!auto) return;
    const t = setTimeout(() => setStep(([s]) => [(s + 1) % STEPS.length, 1]), 6000);
    return () => clearTimeout(t);
  }, [auto, step]);

  const go = (n: number, d = n > step ? 1 : -1) => {
    setPlaying(false);
    setStep([(n + STEPS.length) % STEPS.length, d]);
  };
  const s = STEPS[step];

  return (
    <div ref={ref} className="fh-walk" id="walkthrough">
      <div className="fh-walk-side">
        <ol className="fh-walk-steps">
          {STEPS.map((st, i) => (
            <li key={st.title}>
              <button aria-current={i === step ? "step" : undefined} onClick={() => go(i)}>
                <Icon name={st.icon} size={22} />
                <span>
                  <small className="num">Step {i + 1}</small>
                  {st.title}
                </span>
              </button>
            </li>
          ))}
        </ol>
        <div className="fh-progress" aria-hidden>
          <span
            key={`${step}${auto}`}
            className={auto ? "run" : undefined}
            style={{ "--from": step / STEPS.length, "--to": (step + 1) / STEPS.length } as React.CSSProperties}
          />
        </div>
        <p className="fh-body" aria-live="polite">{s.body}</p>
        <div className="fh-walk-ctl">
          <button className="fh-round" aria-label="Previous step" onClick={() => go(step - 1, -1)}><Icon name="left" /></button>
          <button className="fh-round" aria-label={playing ? "Pause walkthrough" : "Play walkthrough"} onClick={() => setPlaying(!playing)}>
            <Icon name={playing ? "pause" : "play"} />
          </button>
          <button className="fh-round" aria-label="Next step" onClick={() => go(step + 1, 1)}><Icon name="right" /></button>
        </div>
      </div>
      <div className="fh-walk-stage">
        <AnimatePresence mode="wait" custom={dir} initial={false}>
          <motion.div
            key={step}
            className="fh-walk-panel"
            custom={dir}
            variants={{
              in: (d: number) => ({ opacity: 0, x: d * 40 }),
              on: { opacity: 1, x: 0 },
              out: (d: number) => ({ opacity: 0, x: d * -40 }),
            }}
            initial="in"
            animate="on"
            exit="out"
          >
            {step === 0 && <Details />}
            {step === 1 && <Light playing={auto} onTouch={() => setPlaying(false)} />}
            {step === 2 && <Camera />}
            {step === 3 && <ReportDemo />}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
