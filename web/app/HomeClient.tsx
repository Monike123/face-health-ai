import Image from "next/image";
import Link from "next/link";
import { USE_CLERK } from "@/lib/dev";
import HomeActions from "./HomeActions";
import Icon from "./Icon";

const STEPS = [
  { id: "details", icon: "user", title: "Your details", body: "Enter your age, gender, height and weight. They stay on your device." },
  { id: "lighting", icon: "sun", title: "Good light", body: "Sit in a well-lit room with light falling evenly on your face." },
  { id: "camera", icon: "camera", title: "Face the camera", body: "Center your face and keep still while the 30-second scan runs." },
  { id: "report", icon: "report", title: "Your report", body: "See your personal wellness report as soon as the scan finishes." },
] as const;

export default function HomeClient() {
  const cta = (
    <div className="fh-actions">
      {USE_CLERK ? (
        <HomeActions />
      ) : (
        <Link href="/scan" className="fh-btn fh-btn-primary">
          Start your scan
        </Link>
      )}
    </div>
  );

  return (
    <div className="fh-home">
      <section className="fh-hero">
        <div className="fh-wrap">
          <h1 className="fh-title">Check in on your wellness with your camera</h1>
          <p className="fh-lead">
            One 30-second face scan on your phone or laptop. Try it for yourself.
          </p>
          {cta}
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
          <p className="fh-eyebrow">Face scan</p>
          <h2 className="fh-h2">A 30-second video scan is all you need.</h2>
          <p className="fh-feature-copy">
            Face your camera and hold still. FaceHealth reads tiny colour changes in your skin and
            builds your wellness report once the scan is done. Your video stays on your device.
          </p>
          {cta}
        </div>
        <div className="fh-photo">
          <div className="fh-photo-frame">
            <Image src="/face-guide.jpg" alt="A person facing the camera for a face scan" width={864} height={1152} loading="eager" sizes="(min-width: 800px) 360px, 80vw" />
            <span className="fh-sweep" aria-hidden />
            <div className="fh-brackets" aria-hidden />
          </div>
        </div>
      </section>

      <section className="fh-band">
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
    </div>
  );
}
