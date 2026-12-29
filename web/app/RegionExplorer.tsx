"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";
import { REGION_IDS, REGION_LABEL, type RegionId } from "@/lib/regions";
import { Tabs } from "./Site";
import Face3D from "./three/Face3D";

const NOTES: Record<RegionId, string> = {
  forehead: "A broad, evenly lit patch of skin above the eyebrows.",
  left_malar: "The upper cheek just below the eye on the left of the screen.",
  right_malar: "The upper cheek just below the eye on the right of the screen.",
};

const CHANNELS = [["Red", "#d64545", 0], ["Green", "#2e9e3a", 1], ["Blue", "#3b6fd8", 2]] as const;

function Channels({ seed }: { seed: number }) {
  return (
    <svg className="fh-channels" viewBox="0 0 300 90" preserveAspectRatio="none" aria-hidden>
      {CHANNELS.map(([n, c, k]) => (
        <motion.polyline
          key={`${n}${seed}`}
          points={Array.from({ length: 61 }, (_, i) => `${i * 5},${18 + k * 28 + Math.sin(i / 3 + seed + k) * (k === 1 ? 8 : 4)}`).join(" ")}
          fill="none"
          stroke={c}
          strokeWidth="2"
          vectorEffect="non-scaling-stroke"
          initial={{ opacity: 0, x: -10 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ delay: k * 0.08 }}
        />
      ))}
    </svg>
  );
}

const NN = [
  ["Face frames", "A short clip of your face is cut into frames."],
  ["Colour changes", "Tiny frame-to-frame shifts in skin colour are picked out."],
  ["Network layers", "Our custom neural network follows those shifts across the face and over time."],
  ["Pulse wave", "The network outputs one pulse wave for the clip."],
  ["Frequency peak", "The wave is split into frequencies, and the strongest peak stands out."],
  ["Heart rate", "That peak becomes a second heart-rate reading."],
];

function NetworkFlow() {
  const [on, setOn] = useState(0);
  const [held, setHeld] = useState(false);
  const still = useReducedMotion();
  useEffect(() => {
    if (held || still) return;
    const id = setInterval(() => setOn((i) => (i + 1) % NN.length), 1800);
    return () => clearInterval(id);
  }, [held, still]);
  return (
    <div className="fh-nn">
      <svg viewBox="0 0 360 110" aria-hidden>
        {[0, 1, 2].map((i) => (
          <rect key={i} x={8 + i * 6} y={30 + i * 6} width="30" height="38" rx="4" fill="var(--bg)" stroke="var(--primary-strong)" />
        ))}
        <polyline points="62,55 70,45 78,62 86,48 94,55" fill="none" stroke="var(--primary)" strokeWidth="2" />
        {[0, 1, 2].map((c) =>
          [0, 1, 2].map((r) => (
            <g key={`${c}${r}`}>
              {c < 2 && [0, 1, 2].map((q) => <line key={q} x1={118 + c * 26} y1={30 + r * 25} x2={144 + c * 26} y2={30 + q * 25} stroke="var(--bar)" />)}
              <circle className="fh-nn-node" cx={118 + c * 26} cy={30 + r * 25} r="5" fill="var(--primary-strong)" style={{ animationDelay: `${c * 0.3 + r * 0.1}s` }} />
            </g>
          )),
        )}
        <polyline points="188,55 198,55 204,35 210,70 216,50 226,55 232,35 238,70 244,55" fill="none" stroke="var(--deep)" strokeWidth="2" />
        {[10, 16, 12, 48, 14, 9].map((h, i) => (
          <rect key={i} className="fh-nn-bar" x={258 + i * 8} y={80 - h} width="6" height={h} fill={i === 3 ? "var(--deep)" : "var(--bar)"} style={{ animationDelay: `${i * 0.08}s` }} />
        ))}
        <path className="fh-nn-heart" d="M334 68 C318 56 320 42 328 42 C331 42 333 44 334 46 C335 44 337 42 340 42 C348 42 350 56 334 68 Z" fill="var(--primary-strong)" />
      </svg>
      <ol>
        {NN.map(([t], i) => (
          <li key={t}>
            <button aria-pressed={on === i} onClick={() => { setHeld(true); setOn(i); }}>{t}</button>
          </li>
        ))}
      </ol>
      <p className="fh-body">{NN[on][1]}</p>
      <p className="fh-hint">Illustration of how the reading is made</p>
    </div>
  );
}

export default function RegionExplorer() {
  const [layer, setLayer] = useState<"skin" | "model">("skin");
  const [region, setRegion] = useState<RegionId>("forehead");
  const skin = layer === "skin";
  const chain = [REGION_LABEL[region], "Colour signal", "Combined pulse", "Heart rate, beat variation, breathing"];

  return (
    <div className="fh-explore">
      <div className="fh-explore-face">
        <Face3D heat active={skin ? region : null} onSelect={skin ? setRegion : undefined} whole={!skin} />
        <p className="fh-hint">Illustrative heatmap. Drag to turn the face{skin ? ", tap a highlighted area" : ""}</p>
      </div>
      <div>
        <Tabs label="Capture layer" items={[["skin", "Skin regions"], ["model", "Neural network"]] as const} value={layer} onChange={setLayer} />
        {skin && (
          <div className="fh-region-btns" role="group" aria-label="Skin region">
            {REGION_IDS.map((r) => (
              <button key={r} aria-pressed={region === r} onClick={() => setRegion(r)}>{REGION_LABEL[r]}</button>
            ))}
          </div>
        )}
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={`${layer}${region}`} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}>
            {skin ? (
              <>
                <h3 className="fh-h3">{REGION_LABEL[region]}</h3>
                <p className="fh-body">{NOTES[region]} The scanner records the average red, green and blue colour of this skin over time.</p>
                <Channels seed={REGION_IDS.indexOf(region)} />
                <p className="fh-hint">Illustration of the three colour channels</p>
              </>
            ) : (
              <>
                <h3 className="fh-h3">Our custom neural network</h3>
                <p className="fh-body">It looks at the whole face near the end of the scan and estimates heart rate a second way.</p>
                <NetworkFlow />
              </>
            )}
          </motion.div>
        </AnimatePresence>
        {skin && (
          <ol className="fh-chain">
            {chain.map((c, i) => (
              <motion.li key={i} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.1 }}>
                {c}
              </motion.li>
            ))}
          </ol>
        )}
        {skin && <p className="fh-body muted">All three regions are combined into one pulse signal. Each result comes from that combined signal.</p>}
      </div>
    </div>
  );
}
