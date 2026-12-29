import type { Metadata } from "next";
import Link from "next/link";
import RegionExplorer from "../RegionExplorer";
import { CloseBand, PageHead } from "../Site";
import Walkthrough from "../Walkthrough";

export const metadata: Metadata = { title: "How it works | FaceHealth AI" };

const PIPELINE = [
  ["Camera", "30 seconds of video from a phone or laptop."],
  ["Face tracking", "478 facial points keep track of your face."],
  ["Skin signal", "Tiny colour changes are read from skin regions."],
  ["Signal analysis", "POS, CHROM and Green methods pull out the pulse."],
  ["Custom model", "Our custom neural network adds a second heart-rate reading."],
  ["Report", "Each result is graded and explained in plain language."],
];

const AREAS = [
  ["Heart", "Heart rate, beat-to-beat variation and a stress estimate."],
  ["Blood", "Wellness estimates for blood pressure and oxygen in blood."],
  ["Wellness", "Overall, mental, physical, cardiovascular and breathing scores."],
  ["Breathing", "How many breaths you take each minute."],
  ["Scan quality", "How clearly the camera captured your signal."],
];

export default function HowItWorks() {
  return (
    <div className="fh-home">
      <PageHead title="How FaceHealth works">
        Four short steps for you, and a signal pipeline that runs entirely in your browser.
      </PageHead>
      <section className="fh-block">
        <div className="fh-wrap">
          <Walkthrough />
        </div>
      </section>
      <section className="fh-block fh-tint">
        <div className="fh-wrap">
          <h2 className="fh-h2">From camera to report</h2>
          <ol className="fh-pipeline">
            {PIPELINE.map(([t, d]) => (
              <li key={t}>
                <strong>{t}</strong>
                <span>{d}</span>
              </li>
            ))}
          </ol>
        </div>
      </section>
      <section className="fh-block">
        <div className="fh-wrap">
          <h2 className="fh-h2">Explore the capture regions</h2>
          <RegionExplorer />
        </div>
      </section>
      <section className="fh-block fh-tint">
        <div className="fh-wrap fh-split">
          <div>
            <h2 className="fh-h2">What your report covers</h2>
            <p className="fh-body">
              After the scan, each result comes with a scale showing where you sit and one simple
              thing to try.
            </p>
            <p className="fh-body">
              Camera frames and your details stay in your browser.{" "}
              <Link href="/privacy" className="fh-link">Read the privacy details</Link>
            </p>
          </div>
          <dl className="fh-rows">
            {AREAS.map(([t, d]) => (
              <div key={t}>
                <dt>{t}</dt>
                <dd>{d}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>
      <CloseBand />
    </div>
  );
}
