"use client";

import { AnimatePresence, motion, useInView, useReducedMotion } from "motion/react";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import Icon from "./Icon";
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

const NetScene = dynamic(() => import("./three/NetScene"), { ssr: false, loading: () => <div className="fh-face-loading" /> });
const NET_STEP_S = 2.5;

export default function RegionExplorer() {
  const [layer, setLayer] = useState<"skin" | "model">("skin");
  const [region, setRegion] = useState<RegionId>("forehead");
  const skin = layer === "skin";
  const root = useRef<HTMLDivElement>(null);
  const inView = useInView(root);
  const still = useReducedMotion();
  const clock = useRef(0);
  const [step, setStep] = useState(0);
  const [choice, setPlaying] = useState<boolean | null>(null);
  const playing = choice ?? !still;
  const running = !skin && playing && inView;

  useEffect(() => {
    if (!running) return;
    let id = 0;
    let last = performance.now();
    const tick = (now: number) => {
      clock.current = (clock.current + Math.min(0.1, Math.max(0, (now - last) / 1000))) % (NET_STEP_S * NN.length);
      last = now;
      setStep(Math.floor(clock.current / NET_STEP_S));
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [running]);
  const chain = [REGION_LABEL[region], "Colour signal", "Combined pulse", "Heart rate, beat variation, breathing"];

  return (
    <div className="fh-explore" ref={root}>
      <div className="fh-explore-face">
        {skin ? (
          <>
            <Face3D heat active={region} onSelect={setRegion} />
            <p className="fh-hint">Illustrative heatmap. Drag to turn the face, tap a highlighted area</p>
          </>
        ) : (
          <>
            <div className="fh-face3d"><NetScene clock={clock} /></div>
            <p className="fh-hint">Illustration of how the reading is made</p>
          </>
        )}
      </div>
      <div>
        <Tabs label="Capture layer" items={[["skin", "Skin regions"], ["model", "Neural network"]] as const} value={layer} onChange={(l) => {
            clock.current = 0;
            setStep(0);
            setLayer(l);
          }} />
        {skin && (
          <div className="fh-region-btns" role="group" aria-label="Skin region">
            {REGION_IDS.map((r) => (
              <button key={r} aria-pressed={region === r} onClick={() => setRegion(r)}>{REGION_LABEL[r]}</button>
            ))}
          </div>
        )}
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={skin ? region : layer} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}>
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
                <div className="fh-nn">
                  <div className="fh-nn-head">
                    <button className="fh-round" aria-label={playing ? "Pause animation" : "Play animation"} onClick={() => setPlaying(!playing)}>
                      <Icon name={playing ? "pause" : "play"} />
                    </button>
                    <div>
                      <span className="fh-kicker num">Step {step + 1} of {NN.length}</span>
                      <strong>{NN[step][0]}</strong>
                    </div>
                  </div>
                  <div className="fh-progress" aria-hidden>
                    <span style={{ transform: `scaleX(${(step + 1) / NN.length})` }} />
                  </div>
                  <motion.p key={step} className="fh-body" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>{NN[step][1]}</motion.p>
                </div>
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
