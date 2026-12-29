"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { REGION_IDS, REGION_LABEL, type RegionId } from "@/lib/regions";
import RegionExplorer from "./RegionExplorer";
import { CloseBand, PulseLine, ScanCta, UseCaseSwitcher } from "./Site";
import Face3D from "./three/Face3D";
import Walkthrough from "./Walkthrough";

const DECISIONS = [
  ["Take a break", "Notice when a busy afternoon has left you tense."],
  ["Slow down before a meeting", "Spot rushed breathing and settle before you walk in."],
  ["Check recovery after exercise", "See whether your heart rate has come back down."],
  ["Build steadier routines", "Compare scans across days of sleep, movement and rest."],
];

const OLD_ANCHORS: Record<string, string> = { "#use-cases": "/business", "#research": "/research", "#how": "/how-it-works" };

export default function HomeClient() {
  const router = useRouter();
  const [region, setRegion] = useState<RegionId | null>(null);

  useEffect(() => {
    const to = OLD_ANCHORS[window.location.hash];
    if (to) router.replace(to);
  }, [router]);

  return (
    <div className="fh-home">
      <section className="fh-hero fh-hero3d">
        <div className="fh-wrap fh-hero-grid">
          <div>
            <h1 className="fh-title">A 30-second wellness check-in using only a camera</h1>
            <p className="fh-lead">
              FaceHealth reads tiny colour changes in your face and turns them into a simple wellness
              report you can act on today.
            </p>
            <div className="fh-actions">
              <ScanCta />
              <a href="#walkthrough" className="fh-btn fh-btn-ghost">
                See how it works
              </a>
            </div>
          </div>
          <div className="fh-hero-face">
            <Face3D follow rays active={region} onSelect={setRegion} />
            <div className="fh-readout">
              <span className="fh-kicker">Illustration</span>
              <PulseLine />
              <div className="fh-region-btns" role="group" aria-label="Highlight a skin region">
                {REGION_IDS.map((r) => (
                  <button key={r} aria-pressed={region === r} onClick={() => setRegion(region === r ? null : r)}>
                    {REGION_LABEL[r]}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="fh-block">
        <div className="fh-wrap">
          <h2 className="fh-h2">How your scan works</h2>
          <Walkthrough />
        </div>
      </section>

      <section className="fh-block fh-tint">
        <div className="fh-wrap">
          <h2 className="fh-h2">Where the signal comes from</h2>
          <RegionExplorer />
          <Link href="/how-it-works" className="fh-link">Follow the full path from camera to report</Link>
        </div>
      </section>

      <section className="fh-block">
        <div className="fh-wrap">
          <h2 className="fh-h2">Small choices a scan can help with</h2>
          <dl className="fh-list fh-list-4">
            {DECISIONS.map(([t, d]) => (
              <div key={t}>
                <dt>{t}</dt>
                <dd>{d}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section className="fh-block fh-tint">
        <div className="fh-wrap">
          <h2 className="fh-h2">Where businesses can use FaceHealth</h2>
          <UseCaseSwitcher />
        </div>
      </section>

      <CloseBand />
    </div>
  );
}
