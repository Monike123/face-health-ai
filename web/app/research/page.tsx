import type { Metadata } from "next";
import { DATASETS, LOSO_ACC_3, LOSO_MEAN_MAE, SOURCES } from "@/lib/research";
import { CloseBand, PageHead } from "../Site";
import { LossChart, MaeChart, ModelDiagram } from "./ResearchView";

export const metadata: Metadata = { title: "Research | FaceHealth AI" };

export default function Research() {
  return (
    <div className="fh-home">
      <PageHead title="The research behind FaceHealth">
        We built PhysNetV2, a 3D convolutional neural network with a motion-aware input stage and a
        gated temporal head that turns face video into a pulse signal.
      </PageHead>
      <section className="fh-block">
        <div className="fh-wrap">
          <dl className="fh-stats num">
            <div><dt>Average heart-rate error</dt><dd>{LOSO_MEAN_MAE} BPM</dd></div>
            <div><dt>Lab readings within 3 BPM</dt><dd>{LOSO_ACC_3}%</dd></div>
            <div><dt>Model size in the browser</dt><dd>19 MB</dd></div>
          </dl>
          <h2 className="fh-h2">Inside PhysNetV2</h2>
          <ModelDiagram />
          <div className="fh-charts">
            <MaeChart />
            <LossChart />
          </div>
          <dl className="fh-list fh-list-3">
            <div><dt>Training</dt><dd>A hybrid loss with a harmonic term, plus simulated flicker, compression, frame-rate and crop changes.</dd></div>
            <div><dt>Validation</dt><dd>Each of 8 recordings was held out in turn while the model learned from the other 7.</dd></div>
            <div><dt>On-device delivery</dt><dd>The ONNX model runs in a background browser worker. Classical analysis takes over if it is unavailable.</dd></div>
            <div><dt>Signal-quality research</dt><dd>An LSTM model that flags noisy pulse signals, tested offline on synthetic data with an AUROC of 0.97.</dd></div>
          </dl>
        </div>
      </section>
      <section className="fh-block fh-tint">
        <div className="fh-wrap">
          <h2 className="fh-h2">Datasets</h2>
          <div className="fh-table-wrap">
            <table className="fh-table">
              <thead>
                <tr><th scope="col">Dataset</th><th scope="col">Role</th><th scope="col">Contents</th></tr>
              </thead>
              <tbody>
                {DATASETS.map((d) => (
                  <tr key={d.name}><th scope="row">{d.name}</th><td>{d.use}</td><td>{d.note}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <h3 className="fh-h3">Published work we build on</h3>
          <ul className="fh-sources">
            {SOURCES.map((s) => (
              <li key={s.name}>
                <strong>{s.name}</strong> <span className="muted">{s.cite}</span>
                <p>{s.note}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>
      <CloseBand />
    </div>
  );
}
