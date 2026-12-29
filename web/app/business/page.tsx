import type { Metadata } from "next";
import Link from "next/link";
import { ORG, USE_CASES } from "@/lib/org";
import { CloseBand, PageHead } from "../Site";

export const metadata: Metadata = { title: "Business | FaceHealth AI" };

export default function Business() {
  return (
    <div className="fh-home">
      <PageHead title="FaceHealth for organisations">
        No wearable and no app install. Anyone with a phone or laptop camera can take a wellness
        scan in the browser.
      </PageHead>
      <section className="fh-block">
        <div className="fh-wrap fh-biz">
          {USE_CASES.map((u) => (
            <article key={u.id} id={u.id} className="fh-biz-row">
              <div>
                <h2 className="fh-h3">{u.title}</h2>
                <p className="muted">{u.who}</p>
              </div>
              <div>
                <p>{u.short}</p>
                <p className="muted">{u.how}</p>
                <ul className="fh-chips">
                  {u.metrics.map((m) => <li key={m}>{m}</li>)}
                </ul>
              </div>
              <Link href={`/contact?topic=${u.topic}`} className="fh-btn fh-btn-ghost">
                Discuss {u.title.toLowerCase()}
              </Link>
            </article>
          ))}
        </div>
      </section>
      <section className="fh-block fh-tint">
        <div className="fh-wrap fh-split">
          <h2 className="fh-h2">Working with us</h2>
          <dl className="fh-rows">
            <div><dt>Pilot</dt><dd>Try FaceHealth with a small group and share feedback with our team.</dd></div>
            <div><dt>Partnership</dt><dd>Bring camera-based wellness check-ins into your programme or product.</dd></div>
            <div><dt>CSR</dt><dd>Run voluntary wellness programmes with {ORG.name}.</dd></div>
          </dl>
        </div>
      </section>
      <CloseBand />
    </div>
  );
}
