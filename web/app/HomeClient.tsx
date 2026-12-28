"use client";

import Link from "next/link";
import { USE_CLERK } from "@/lib/dev";
import type { Section } from "@/lib/report";
import HomeActions from "./HomeActions";
import { MetricSection } from "./scan/Report";

const SAMPLE: Section = {
  title: "Heart",
  metrics: [
    { label: "Heart rate", value: 68.4, display: "68.40", unit: "bpm", grade: "good" },
    { label: "RMSSD", value: 52.1, display: "52.10", unit: "ms", grade: "excellent" },
    { label: "Inter-beat interval", value: 877.19, display: "877.19", unit: "ms" },
  ],
};

export default function HomeClient() {
  return (
    <section className="fh-home">
      <div>
        <h1 className="fh-title">A 30-second wellness scan with your camera</h1>
        <p className="fh-lead">
          Face your phone or laptop camera and hold still. FaceHealth reads tiny colour changes in
          your skin and turns them into a wellness report.
        </p>
        <div className="fh-actions">
          {USE_CLERK ? (
            <HomeActions />
          ) : (
            <Link href="/scan" className="fh-btn fh-btn-primary fh-btn-lg">
              Start your scan
            </Link>
          )}
        </div>
        <p className="fh-note">Video stays on your device. No account needed.</p>
      </div>

      <aside className="fh-preview" aria-label="Sample report">
        <p className="fh-preview-label">Sample report values</p>
        <MetricSection section={SAMPLE} />
      </aside>
    </section>
  );
}
