"use client";

import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useState } from "react";
import { USE_CLERK } from "@/lib/dev";
import { USE_CASES } from "@/lib/org";
import HomeActions from "./HomeActions";

export function ScanCta() {
  return USE_CLERK ? (
    <HomeActions />
  ) : (
    <Link href="/scan" className="fh-btn fh-btn-primary">
      Start your scan
    </Link>
  );
}

export function PageHead({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="fh-hero fh-page-head">
      <div className="fh-wrap">
        <h1 className="fh-title">{title}</h1>
        <p className="fh-lead">{children}</p>
      </div>
    </section>
  );
}

export function CloseBand() {
  return (
    <section className="fh-band fh-close">
      <div className="fh-wrap">
        <h2 className="fh-h2">Try a 30-second scan now</h2>
        <div className="fh-actions">
          <ScanCta />
          <Link href="/contact" className="fh-btn fh-btn-outline">
            Talk to us
          </Link>
        </div>
      </div>
    </section>
  );
}

const pulse = Array.from({ length: 151 }, (_, i) => {
  const ph = (i % 30) / 30;
  const y = 30 - 22 * Math.exp(-((ph - 0.25) ** 2) / 0.01) - 8 * Math.exp(-((ph - 0.55) ** 2) / 0.015);
  return `${i * 2},${y.toFixed(1)}`;
}).join(" ");

export function PulseLine({ className = "" }: { className?: string }) {
  return (
    <svg className={`fh-pulse ${className}`} viewBox="0 0 240 40" preserveAspectRatio="none" aria-hidden>
      <polyline points={pulse} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export function Tabs<T extends string>({
  items,
  value,
  onChange,
  label,
}: {
  items: readonly (readonly [T, string])[];
  value: T;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div className="fh-tabs" role="tablist" aria-label={label}>
      {items.map(([id, text]) => (
        <button key={id} role="tab" aria-selected={value === id} onClick={() => onChange(id)}>
          {value === id && <motion.span layoutId={`tab-${label}`} className="fh-tab-bg" />}
          <span>{text}</span>
        </button>
      ))}
    </div>
  );
}

export function UseCaseSwitcher() {
  const [id, setId] = useState(USE_CASES[0].id);
  const u = USE_CASES.find((c) => c.id === id)!;
  return (
    <div>
      <Tabs label="Use cases" items={USE_CASES.map((c) => [c.id, c.title] as const)} value={id} onChange={setId} />
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={id}
          className="fh-usecase"
          role="tabpanel"
          initial={{ opacity: 0, x: 16 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -16 }}
        >
          <div>
            <h3 className="fh-h3">{u.title}</h3>
            <p className="fh-body">{u.short}</p>
            <p className="fh-body muted">{u.how}</p>
            <Link href="/business" className="fh-link">See all business uses</Link>
          </div>
          <div>
            <p className="fh-kicker">Metrics that matter here</p>
            <ul className="fh-chips">
              {u.metrics.map((m) => <li key={m}>{m}</li>)}
            </ul>
          </div>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
