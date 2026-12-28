import Link from "next/link";

export default function ReleasePage() {
  return (
    <article className="fh-prose">
      <h1>FaceHealth AI 1.0</h1>
      <p>A redesigned 30-second wellness face scan for phones and computers.</p>
      <h2>What is new</h2>
      <ul>
        <li>A graded wellness report covering heart, blood, wellness and scan quality.</li>
        <li>Live heart rate during the scan and a guided camera check.</li>
        <li>Improved camera handling on iPhone and iPad.</li>
        <li>Analysis runs entirely on your device.</li>
        <li>Save your report as a PDF.</li>
      </ul>
      <p style={{ marginTop: "1.5rem" }}>
        Wellness estimates only. Not a medical device and not a substitute for medical advice.
      </p>
      <div className="fh-actions">
        <Link href="/scan" className="fh-btn fh-btn-primary">
          Start your scan
        </Link>
        <Link href="/" className="fh-btn fh-btn-ghost">
          Back home
        </Link>
      </div>
    </article>
  );
}
