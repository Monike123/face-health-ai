import type { Metadata } from "next";
import { LOSO_ACC_3, LOSO_MEAN_MAE, SOURCES } from "@/lib/research";
import { CloseBand, PageHead } from "../Site";

export const metadata: Metadata = { title: "Research | FaceHealth AI" };

export default function Research() {
  return (
    <div className="fh-home">
      <PageHead title="The research behind FaceHealth">
        FaceHealth uses our custom neural network, which turns face video into a pulse signal
        directly in your browser.
      </PageHead>
      <section className="fh-block">
        <div className="fh-wrap">
          <dl className="fh-stats num">
            <div><dt>Average heart-rate error</dt><dd>{LOSO_MEAN_MAE} BPM</dd></div>
            <div><dt>Lab readings within 3 BPM</dt><dd>{LOSO_ACC_3}%</dd></div>
            <div><dt>Model size in the browser</dt><dd>19 MB</dd></div>
          </dl>
          <p className="fh-note">Measured on a small set of lab recordings.</p>
          <h2 className="fh-h3">Published work we build on</h2>
          <ul className="fh-sources">
            {SOURCES.map((s) => (
              <li key={s.name}>
                <a href={s.url} className="fh-link" target="_blank" rel="noreferrer">{s.name}</a>{" "}
                <span className="muted">{s.cite}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>
      <CloseBand />
    </div>
  );
}
