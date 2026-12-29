"use client";

import { useState } from "react";
import { contactMailto, ORG, TOPICS, type Topic } from "@/lib/org";
import Icon from "../Icon";

export function CopyEmail() {
  const [state, setState] = useState<"idle" | "done" | "fail">("idle");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(ORG.email);
      setState("done");
    } catch {
      setState("fail");
    }
    setTimeout(() => setState("idle"), 2500);
  };
  return (
    <button type="button" className="fh-btn fh-btn-ghost fh-copy" onClick={copy}>
      <Icon name={state === "done" ? "check" : "copy"} size={18} />
      <span aria-live="polite">
        {state === "done" ? "Email copied" : state === "fail" ? "Could not copy" : "Copy email"}
      </span>
    </button>
  );
}

export default function ContactForm({ initial }: { initial: Topic }) {
  const [f, setF] = useState({ name: "", email: "", org: "", topic: initial, message: "" });
  const [sent, setSent] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setF({ ...f, [k]: e.target.value });

  return (
    <form
      className="fh-form fh-contact-form"
      onSubmit={(e) => {
        e.preventDefault();
        window.location.href = contactMailto(f);
        setSent(true);
      }}
    >
      <fieldset className="fh-topics">
        <legend>What is this about?</legend>
        {(Object.keys(TOPICS) as Topic[]).map((t) => (
          <label key={t}>
            <input type="radio" name="topic" value={t} checked={f.topic === t} onChange={() => setF({ ...f, topic: t })} />
            {TOPICS[t]}
          </label>
        ))}
      </fieldset>
      <div className="fh-form-row">
        <label className="fh-field">
          Name
          <input required autoComplete="name" value={f.name} onChange={set("name")} />
        </label>
        <label className="fh-field">
          Email
          <input required type="email" autoComplete="email" value={f.email} onChange={set("email")} />
        </label>
      </div>
      <label className="fh-field">
        Organisation (optional)
        <input autoComplete="organization" value={f.org} onChange={set("org")} />
      </label>
      <label className="fh-field">
        Message
        <textarea required rows={5} value={f.message} onChange={set("message")} />
      </label>
      <div>
        <button className="fh-btn fh-btn-primary">Write email</button>
        <p className="fh-note" aria-live="polite">
          {sent
            ? `Your email app should open with this message. If it does not, write to ${ORG.email}.`
            : "This opens a prefilled message in your email app. Nothing is sent from this site."}
        </p>
      </div>
    </form>
  );
}
