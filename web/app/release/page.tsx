import Link from "next/link";

export default function ReleasePage() {
  return (
    <article className="fh-prose fh-fade">
      <p className="fh-kicker">Release</p>
      <h1 className="fh-title" style={{ fontSize: "clamp(1.8rem, 3vw, 2.4rem)" }}>
        FaceHealth v0.3.0
      </h1>
      <p>
        PhysNetV2 + LSTM-SQA wellness ship (2026-11-23). Classical POS stays the default scan;
        PhysNet is optional in-browser ONNX with quality gates and POS fallback. Not a medical
        device.
      </p>

      <h2>What is new</h2>
      <ul>
        <li>
          <strong>PhysNetV2</strong> — 32-ch, motion stem, gated TCN; LOSO mean MAE ≈ 1.31 BPM
          (beats classical POS on UBFC-1).
        </li>
        <li>
          <strong>LSTM-SQA</strong> — signal quality gate (AUROC ≈ 0.973) so weak clips show
          honest &quot;—&quot; instead of fake confidence.
        </li>
        <li>
          <strong>Domain aug + fusion</strong> — webcam-oriented training noise; live TTA + POS
          prior + SQI/LSTM gates.
        </li>
        <li>
          <strong>Web ONNX</strong> — refreshed <code>/models/physnet_ubfc1.onnx</code> (~19 MB)
          with Torch/ORT parity.
        </li>
      </ul>

      <h2>Honest limits</h2>
      <ul>
        <li>
          Quote <strong>LOSO / watch trials</strong>, never in-sample <code>--train-all</code> MAE.
        </li>
        <li>Laptop watch MAE (G4) and phone checks (G5) are still user device QA.</li>
        <li>No diagnosis, screening, SpO2/BP as clinical claims.</li>
      </ul>

      <h2>Full notes</h2>
      <p>
        Markdown:{" "}
        <a href="/RELEASE_v0.3.0.md" target="_blank" rel="noreferrer">
          /RELEASE_v0.3.0.md
        </a>
        . Repo copy: <code>docs/RELEASE_v0.3.0.md</code>.
      </p>

      <p style={{ marginTop: "1.5rem", display: "flex", gap: "0.75rem", flexWrap: "wrap" }}>
        <Link href="/scan" className="fh-btn">
          Open scan
        </Link>
        <Link href="/" className="fh-btn fh-btn-ghost">
          Back home
        </Link>
      </p>
    </article>
  );
}
