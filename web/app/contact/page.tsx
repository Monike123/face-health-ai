import type { Metadata } from "next";
import { ORG, TOPICS, type Topic } from "@/lib/org";
import Icon from "../Icon";
import { PageHead } from "../Site";
import ContactForm, { CopyEmail } from "./ContactForm";

export const metadata: Metadata = { title: "Contact | FaceHealth AI" };

export default async function Contact({ searchParams }: { searchParams: Promise<{ topic?: string }> }) {
  const { topic } = await searchParams;
  const initial: Topic = topic && Object.hasOwn(TOPICS, topic) ? (topic as Topic) : "general";
  return (
    <div className="fh-home">
      <PageHead title="Talk to us">
        FaceHealth AI is built by {ORG.name}, the team behind {ORG.project}. We reply within {ORG.response}.
      </PageHead>
      <section className="fh-block">
        <div className="fh-wrap fh-split">
          <div className="fh-contact-info">
            <h2 className="fh-h2">{ORG.name}</h2>
            <p className="fh-body">
              The team behind{" "}
              <a href={ORG.url} className="fh-link" target="_blank" rel="noreferrer">{ORG.project}</a>.
            </p>
            <dl className="fh-list">
              <div>
                <dt><Icon name="mail" size={18} /> Email</dt>
                <dd><a href={`mailto:${ORG.email}`} className="fh-link">{ORG.email}</a></dd>
                <dd><CopyEmail /></dd>
              </div>
              <div>
                <dt><Icon name="pin" size={18} /> Address</dt>
                <dd><address>{ORG.address}</address></dd>
              </div>
              <div>
                <dt>Response time</dt>
                <dd>{ORG.response}</dd>
              </div>
            </dl>
          </div>
          <ContactForm key={initial} initial={initial} />
        </div>
      </section>
    </div>
  );
}
