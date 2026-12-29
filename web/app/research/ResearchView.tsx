"use client";

import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { LOSO_MAE, TRAIN_LOSS } from "@/lib/research";

const STAGES = [
  ["Input", "128 face frames at 96×96 pixels, about 4.3 seconds of video."],
  ["Motion stem", "Adds frame-to-frame differences so the network sees subtle changes."],
  ["3D convolutions", "Learn patterns across both the face and time."],
  ["Gated temporal head", "Dilated, gated convolutions follow the rhythm of the pulse."],
  ["Pulse output", "One pulse value per frame, turned into a heart rate."],
];

export function ModelDiagram() {
  const [i, setI] = useState(0);
  return (
    <div className="fh-model">
      <ol>
        {STAGES.map(([t], k) => (
          <li key={t}>
            <button aria-pressed={i === k} onClick={() => setI(k)}>{t}</button>
          </li>
        ))}
      </ol>
      <AnimatePresence mode="wait" initial={false}>
        <motion.p key={i} className="fh-body" aria-live="polite" initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }}>
          <strong>{STAGES[i][0]}.</strong> {STAGES[i][1]}
        </motion.p>
      </AnimatePresence>
    </div>
  );
}

export function MaeChart() {
  const [on, setOn] = useState<number | null>(null);
  const max = 4;
  return (
    <figure className="fh-chart">
      <h3>Heart-rate error on unseen recordings</h3>
      <p className="fh-tip num" aria-live="polite">
        {on === null ? "Hover or focus a bar" : `Recording ${on + 1}: ${LOSO_MAE[on].toFixed(2)} BPM error${on === 7 ? ", after exercise" : ""}`}
      </p>
      <svg viewBox="0 0 400 200" role="group" aria-label="Error per recording in BPM">
        {[0, 1, 2, 3, 4].map((t) => (
          <g key={t}>
            <line x1="28" x2="396" y1={170 - (t / max) * 150} y2={170 - (t / max) * 150} stroke="var(--line)" />
            <text x="20" y={174 - (t / max) * 150} textAnchor="end">{t}</text>
          </g>
        ))}
        {LOSO_MAE.map((v, i) => {
          const h = (v / max) * 150;
          const x = 40 + i * 45;
          return (
            <g key={i} tabIndex={0} role="img" aria-label={`Recording ${i + 1}: ${v} BPM`} className="fh-bar"
              onMouseEnter={() => setOn(i)} onMouseLeave={() => setOn(null)} onFocus={() => setOn(i)} onBlur={() => setOn(null)}>
              <rect x={x} y={170 - h} width="28" height={h} fill={on === i ? "var(--deep)" : "var(--primary-strong)"} />
              <text x={x + 14} y={164 - h} textAnchor="middle">{v.toFixed(1)}</text>
              <text x={x + 14} y="188" textAnchor="middle">{i + 1}</text>
            </g>
          );
        })}
      </svg>
      <figcaption>Mean absolute error in BPM for each of 8 lab recordings. Recording 8 was filmed after exercise.</figcaption>
    </figure>
  );
}

export function LossChart() {
  const [on, setOn] = useState<number | null>(null);
  const max = 2.4;
  const x = (i: number) => 28 + (i / (TRAIN_LOSS.length - 1)) * 360;
  const y = (v: number) => 170 - (v / max) * 150;
  const step = 360 / (TRAIN_LOSS.length - 1);
  return (
    <figure className="fh-chart">
      <h3>Training loss over 25 epochs</h3>
      <p className="fh-tip num" aria-live="polite">
        {on === null ? "Hover or focus the line" : `Epoch ${on + 1}: loss ${TRAIN_LOSS[on].toFixed(2)}`}
      </p>
      <svg viewBox="0 0 400 200" role="group" aria-label="Training loss fell from 2.16 to 0.24 over 25 epochs">
        {[0, 0.8, 1.6, 2.4].map((t) => (
          <g key={t}>
            <line x1="28" x2="396" y1={y(t)} y2={y(t)} stroke="var(--line)" />
            <text x="20" y={y(t) + 4} textAnchor="end">{t}</text>
          </g>
        ))}
        <polyline points={TRAIN_LOSS.map((v, i) => `${x(i)},${y(v)}`).join(" ")} fill="none" stroke="var(--primary-strong)" strokeWidth="2.5" />
        {on !== null && <circle cx={x(on)} cy={y(TRAIN_LOSS[on])} r="5" fill="var(--deep)" />}
        {TRAIN_LOSS.map((v, i) => (
          <rect key={i} x={x(i) - step / 2} y="20" width={step} height="150" fill="transparent"
            tabIndex={i % 6 === 0 ? 0 : -1} role="img" aria-label={`Epoch ${i + 1}: ${v}`}
            onMouseEnter={() => setOn(i)} onMouseLeave={() => setOn(null)} onFocus={() => setOn(i)} onBlur={() => setOn(null)} />
        ))}
        {[1, 5, 10, 15, 20, 25].map((e) => (
          <text key={e} x={x(e - 1)} y="188" textAnchor="middle">{e}</text>
        ))}
      </svg>
      <figcaption>Training loss of the deployed model on the same 8 lab recordings.</figcaption>
    </figure>
  );
}
