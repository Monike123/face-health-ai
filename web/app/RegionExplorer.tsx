"use client";

import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { REGION_IDS, REGION_LABEL, type RegionId } from "@/lib/regions";
import { PulseLine, Tabs } from "./Site";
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

export default function RegionExplorer() {
  const [layer, setLayer] = useState<"skin" | "model">("skin");
  const [region, setRegion] = useState<RegionId>("forehead");
  const skin = layer === "skin";
  const chain = skin
    ? [REGION_LABEL[region], "Colour signal", "Combined pulse", "Heart rate, beat variation, breathing"]
    : ["Whole face", "128 frames", "PhysNetV2", "Second heart-rate reading"];

  return (
    <div className="fh-explore">
      <div className="fh-explore-face">
        <Face3D active={skin ? region : null} onSelect={skin ? setRegion : undefined} rays={skin} whole={!skin} />
        <p className="fh-hint">Drag to turn the face{skin ? ", tap a highlighted area" : ""}</p>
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
                <h3 className="fh-h3">PhysNetV2</h3>
                <p className="fh-body">Our neural network looks at the whole face for the final 4.3 seconds of the scan and estimates heart rate a second way.</p>
                <PulseLine className="fh-explore-pulse" />
              </>
            )}
          </motion.div>
        </AnimatePresence>
        <ol className="fh-chain">
          {chain.map((c, i) => (
            <motion.li key={`${layer}${i}`} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.1 }}>
              {c}
            </motion.li>
          ))}
        </ol>
        {skin && <p className="fh-body muted">All three regions are combined into one pulse signal. Each result comes from that combined signal.</p>}
      </div>
    </div>
  );
}
