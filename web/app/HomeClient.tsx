import Image from "next/image";
import Link from "next/link";
import { USE_CLERK } from "@/lib/dev";
import { DATASETS, LOSO_ACC_3, LOSO_MAE, LOSO_MEAN_MAE, SOURCES, TRAIN_LOSS } from "@/lib/research";
import HomeActions from "./HomeActions";
import Icon from "./Icon";

const STEPS = [
  { id: "details", icon: "user", title: "Your details", body: "Enter your age, gender, height and weight. They stay on your device." },
  { id: "lighting", icon: "sun", title: "Good light", body: "Sit in a well-lit room with light falling evenly on your face." },
  { id: "camera", icon: "camera", title: "Face the camera", body: "Center your face and keep still while the 30-second scan runs." },
  { id: "report", icon: "report", title: "Your report", body: "See your personal wellness report as soon as the scan finishes." },
] as const;

const DECISIONS = [
  ["Take a break", "Notice when a busy afternoon has left you tense and step away for a few minutes."],
  ["Slow down before a meeting", "Spot rushed breathing and take a moment to settle before you walk in."],
  ["Check recovery after exercise", "See whether your heart rate has come back down before your next activity."],
  ["Build steadier routines", "Compare scans across days to see how sleep, movement and rest line up."],
];

const USE_CASES = [
  ["Corporate wellness", "Voluntary check-ins that help employees notice stress and take timely breaks."],
  ["Gyms and fitness studios", "Quick recovery check-ins before or after a session, with no wearable needed."],
  ["Wellness and lifestyle apps", "A camera-based check-in feature that runs in the browser."],
  ["Hotels, spas and retreats", "A short guest wellness experience at the start of a stay or treatment."],
  ["Events and kiosks", "A 30-second interactive demo that visitors can try on a phone or laptop."],
];

const AREAS = [
  ["Heart", "Heart rate, beat-to-beat variation and a stress estimate."],
  ["Blood", "Wellness estimates for blood pressure and oxygen in blood."],
  ["Wellness", "Overall, mental, physical, cardiovascular and breathing scores."],
  ["Breathing", "How many breaths you take each minute."],
  ["Scan quality", "How clearly the camera captured your signal."],
];

const PIPELINE = [
  ["Camera", "30 seconds of video from a phone or laptop."],
  ["Face tracking", "478 facial points keep track of your face."],
  ["Skin signal", "Tiny colour changes are read from skin regions."],
  ["Signal analysis", "POS, CHROM and Green methods pull out the pulse."],
  ["PhysNetV2 fusion", "Our neural network adds a second heart-rate reading."],
  ["Report", "Each result is graded and explained in plain language."],
];

function MaeChart() {
  const max = 4;
  return (
    <figure className="fh-chart">
      <h3>Heart-rate error on unseen recordings</h3>
      <svg viewBox="0 0 400 200" role="img" aria-label={`Error per recording in BPM: ${LOSO_MAE.join(", ")}`}>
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
            <g key={i}>
              <rect x={x} y={170 - h} width="28" height={h} fill="var(--primary-strong)" />
              <text x={x + 14} y={164 - h} textAnchor="middle">{v.toFixed(1)}</text>
              <text x={x + 14} y="188" textAnchor="middle">{i + 1}</text>
            </g>
          );
        })}
      </svg>
      <figcaption>
        Mean absolute error in BPM for each of 8 lab recordings. Recording 8 was filmed after exercise.
      </figcaption>
    </figure>
  );
}

function LossChart() {
  const max = 2.4;
  const x = (i: number) => 28 + (i / (TRAIN_LOSS.length - 1)) * 360;
  const y = (v: number) => 170 - (v / max) * 150;
  return (
    <figure className="fh-chart">
      <h3>Training loss over 25 epochs</h3>
      <svg viewBox="0 0 400 200" role="img" aria-label="Training loss fell from 2.16 to 0.24 over 25 epochs">
        {[0, 0.8, 1.6, 2.4].map((t) => (
          <g key={t}>
            <line x1="28" x2="396" y1={y(t)} y2={y(t)} stroke="var(--line)" />
            <text x="20" y={y(t) + 4} textAnchor="end">{t}</text>
          </g>
        ))}
        <polyline points={TRAIN_LOSS.map((v, i) => `${x(i)},${y(v)}`).join(" ")} fill="none" stroke="var(--primary-strong)" strokeWidth="2.5" />
        {[1, 5, 10, 15, 20, 25].map((e) => (
          <text key={e} x={x(e - 1)} y="188" textAnchor="middle">{e}</text>
        ))}
      </svg>
      <figcaption>Training loss of the deployed model on the same 8 lab recordings.</figcaption>
    </figure>
  );
}

export default function HomeClient() {
  const cta = USE_CLERK ? (
    <HomeActions />
  ) : (
    <Link href="/scan" className="fh-btn fh-btn-primary">
      Start your scan
    </Link>
  );

  return (
    <div className="fh-home">
      <section className="fh-hero">
        <div className="fh-wrap">
          <h1 className="fh-title">A 30-second wellness check-in using only a camera</h1>
          <p className="fh-lead">
            FaceHealth reads tiny colour changes in your face and turns them into a simple wellness
            report you can act on today.
          </p>
          <div className="fh-actions">
            {cta}
            <a href="#how" className="fh-btn fh-btn-ghost">
              See how it works
            </a>
          </div>
          <nav className="fh-tiles" aria-label="How the scan works">
            {STEPS.map((s) => (
              <a key={s.id} href={`#${s.id}`} className="fh-tile">
                <Icon name={s.icon} size={30} />
                {s.title}
              </a>
            ))}
          </nav>
        </div>
      </section>

      <section className="fh-wrap fh-feature">
        <div>
          <p className="fh-eyebrow">Everyday decisions</p>
          <h2 className="fh-h2">Small choices a 30-second scan can help with</h2>
          <dl className="fh-list">
            {DECISIONS.map(([t, d]) => (
              <div key={t}>
                <dt>{t}</dt>
                <dd>{d}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="fh-photo">
          <div className="fh-photo-frame">
            <Image src="/face-guide.jpg" alt="A person facing the camera for a face scan" width={864} height={1152} loading="eager" sizes="(min-width: 800px) 360px, 80vw" />
            <span className="fh-sweep" aria-hidden />
            <div className="fh-brackets" aria-hidden />
          </div>
        </div>
      </section>

      <section id="use-cases" className="fh-block fh-tint">
        <div className="fh-wrap fh-split">
          <div>
            <h2 className="fh-h2">Where businesses can use FaceHealth</h2>
            <p className="fh-body">
              No wearable and no app install. Anyone with a phone or laptop camera can take a scan
              in the browser.
            </p>
          </div>
          <dl className="fh-rows">
            {USE_CASES.map(([t, d]) => (
              <div key={t}>
                <dt>{t}</dt>
                <dd>{d}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section className="fh-block">
        <div className="fh-wrap fh-split">
          <div>
            <h2 className="fh-h2">What your report covers</h2>
            <p className="fh-body">
              After the scan, each result comes with a scale showing where you sit and one simple
              thing to try.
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

      <section id="how" className="fh-band">
        <div className="fh-wrap">
          <h2 className="fh-h2">How your scan works</h2>
          <div className="fh-cards">
            {STEPS.map((s, i) => (
              <article key={s.id} id={s.id} className="fh-card">
                <span className="fh-card-step num">Step {i + 1}</span>
                <h3>{s.title}</h3>
                <p>{s.body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="fh-block">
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

      <section id="research" className="fh-block fh-tint">
        <div className="fh-wrap">
          <h2 className="fh-h2">The research behind FaceHealth</h2>
          <p className="fh-body">
            We built PhysNetV2, a 3D convolutional neural network with a motion-aware input stage and
            a gated temporal head. It reads 128 face frames at 96×96 pixels and outputs a pulse
            signal.
          </p>
          <dl className="fh-stats num">
            <div>
              <dt>Average heart-rate error</dt>
              <dd>{LOSO_MEAN_MAE} BPM</dd>
            </div>
            <div>
              <dt>Lab readings within 3 BPM</dt>
              <dd>{LOSO_ACC_3}%</dd>
            </div>
            <div>
              <dt>Model size in the browser</dt>
              <dd>19 MB</dd>
            </div>
          </dl>
          <div className="fh-charts">
            <MaeChart />
            <LossChart />
          </div>
          <dl className="fh-list fh-list-3">
            <div>
              <dt>Training</dt>
              <dd>A hybrid loss with a harmonic term, plus simulated flicker, compression, frame-rate and crop changes.</dd>
            </div>
            <div>
              <dt>Validation</dt>
              <dd>Each of 8 recordings was held out in turn while the model learned from the other 7.</dd>
            </div>
            <div>
              <dt>On-device delivery</dt>
              <dd>The ONNX model runs in a background browser worker. Classical analysis takes over if it is unavailable.</dd>
            </div>
            <div>
              <dt>Signal-quality research</dt>
              <dd>An LSTM model that flags noisy pulse signals, tested offline on synthetic data with an AUROC of 0.97.</dd>
            </div>
          </dl>

          <h3 className="fh-h3">Datasets</h3>
          <div className="fh-table-wrap">
            <table className="fh-table">
              <thead>
                <tr>
                  <th scope="col">Dataset</th>
                  <th scope="col">Role</th>
                  <th scope="col">Contents</th>
                </tr>
              </thead>
              <tbody>
                {DATASETS.map((d) => (
                  <tr key={d.name}>
                    <th scope="row">{d.name}</th>
                    <td>{d.use}</td>
                    <td>{d.note}</td>
                  </tr>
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

      <section className="fh-block">
        <div className="fh-wrap fh-split">
          <h2 className="fh-h2">Your video stays on your device</h2>
          <div>
            <p className="fh-body">
              Camera frames and the details you enter are processed in your browser. Nothing from a
              scan is sent to our servers unless you choose to share feedback.{" "}
              <Link href="/privacy" className="fh-link">Read the privacy details</Link>
            </p>
          </div>
        </div>
      </section>

      <section className="fh-band fh-close">
        <div className="fh-wrap">
          <h2 className="fh-h2">Try a 30-second scan now</h2>
          <div className="fh-actions">{cta}</div>
        </div>
      </section>
    </div>
  );
}
