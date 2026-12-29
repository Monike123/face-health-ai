"use client";

import { useId, useState } from "react";
import Icon from "../Icon";
import { dailyActions, METRIC_INFO, metricTip, scaleBands } from "@/lib/metricInfo";
import { GRADE_LABEL, type Metric, type Profile, type Report as ReportData, type Section } from "@/lib/report";

const gradeColor = (m: Metric) => (m.grade ? `var(--${m.grade})` : "var(--muted)");
const fmt = (v: number) => v.toLocaleString("en-US", { maximumFractionDigits: 1 });

function Scale({ m, profile }: { m: Metric; profile: Profile }) {
  if (m.label === "Scan warning") {
    return (
      <div className="fh-toggle" role="img" aria-label={`Scan warning: ${m.display}`}>
        <span className={m.value ? undefined : "on"}>No warning</span>
        <span className={m.value ? "on" : undefined}>Warning</span>
      </div>
    );
  }
  const info = METRIC_INFO[m.label];
  const [lo, hi] = info.range;
  const pct = (v: number) => ((Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo)) * 100;
  const bands = scaleBands(m.label, profile);
  const [left, right] = info.ends ?? (bands.length ? [fmt(lo), fmt(hi)] : ["Lower", "Higher"]);
  const where = m.grade ? `, in the ${m.gradeLabel ?? GRADE_LABEL[m.grade]} range` : "";
  return (
    <div className="fh-scale" role="img" aria-label={`${m.label} ${m.display} on a scale from ${fmt(lo)} to ${fmt(hi)}${where}`}>
      <div className="fh-scale-track">
        {bands.map((b) => (
          <span key={b.from} style={{ flexGrow: b.to - b.from, background: `var(--${b.grade})` }} />
        ))}
        <i className="fh-scale-marker" style={{ transform: `translateX(${pct(m.value)}%)` }} />
      </div>
      <div className="fh-scale-ends num">
        <span>{left}</span>
        <span>{right}</span>
      </div>
    </div>
  );
}

function MetricCard({ m, profile, index }: { m: Metric; profile: Profile; index: number }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const info = METRIC_INFO[m.label];
  return (
    <div className="fh-metric" data-grade={m.grade} style={{ animationDelay: `${index * 30}ms` }}>
      <div className="fh-metric-top">
        <h3 className="fh-metric-label">{m.label}</h3>
        {m.grade && (
          <span className="fh-metric-grade">
            {m.gradeLabel ?? GRADE_LABEL[m.grade]}
            <Icon name={m.grade === "poor" || m.grade === "average" ? "alert" : "check"} size={18} />
          </span>
        )}
      </div>
      <p className="fh-metric-value num">
        {m.display}
        {m.unit && <span>{m.unit}</span>}
      </p>
      <Scale m={m} profile={profile} />
      <p className="fh-metric-about">{info.about}</p>
      <button className="fh-more" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        What this means
        <Icon name="down" size={18} />
      </button>
      <div id={id} className={`fh-collapse${open ? " open" : ""}`} inert={!open}>
        <div>
          <dl className="fh-metric-detail">
            <dt>How it helps</dt>
            <dd>{info.helps}</dd>
            <dt>Try this</dt>
            <dd>{metricTip(m)}</dd>
          </dl>
        </div>
      </div>
    </div>
  );
}

function Waveform({ data }: { data: number[] }) {
  const max = Math.max(...data.map(Math.abs)) || 1;
  const pts = data.map((v, i) => `${(i / (data.length - 1)) * 600},${40 - (v / max) * 34}`).join(" ");
  return (
    <figure className="fh-wave">
      <svg viewBox="0 0 600 80" preserveAspectRatio="none" role="img" aria-label="Pulse waveform from the last 10 seconds of your scan">
        <polyline points={pts} fill="none" stroke="var(--primary-strong)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      </svg>
      <figcaption>Your pulse signal over the last 10 seconds of the scan</figcaption>
    </figure>
  );
}

function MetricSection({ section, profile, waveform }: { section: Section; profile: Profile; waveform?: number[] }) {
  return (
    <section className="fh-section">
      <h2 className="fh-section-bar">{section.title}</h2>
      {waveform && waveform.length > 1 && <Waveform data={waveform} />}
      <div className="fh-grid">
        {section.metrics.map((m, i) => (
          <MetricCard key={m.label} m={m} profile={profile} index={i} />
        ))}
      </div>
    </section>
  );
}

function Gauge({ metric }: { metric: Metric }) {
  const len = Math.PI * 80;
  const frac = metric.value / 100;
  const a = Math.PI * (1 + frac);
  return (
    <div>
      <div className="fh-gauge" role="img" aria-label={`General wellness ${metric.display} out of 100`}>
        <svg viewBox="15 0 170 100">
          <defs>
            <linearGradient id="gauge">
              <stop offset="0%" stopColor="var(--deep)" />
              <stop offset="50%" stopColor="var(--lime)" />
              <stop offset="100%" stopColor="var(--primary)" />
            </linearGradient>
          </defs>
          <path d="M20 90A80 80 0 0 1 180 90" fill="none" stroke="var(--track)" strokeWidth="4" />
          <path
            className="fh-gauge-arc"
            d="M20 90A80 80 0 0 1 180 90"
            fill="none"
            stroke="url(#gauge)"
            strokeWidth="4"
            strokeLinecap="round"
            strokeDasharray={`${len * frac} ${len}`}
          />
          <circle cx={100 + 80 * Math.cos(a)} cy={90 + 80 * Math.sin(a)} r="5" fill="white" stroke="var(--primary)" />
        </svg>
        <div className="fh-gauge-inner" style={{ color: gradeColor(metric) }}>
          <span className="fh-gauge-grade">{GRADE_LABEL[metric.grade!]}</span>
          <span className="fh-gauge-value num">{metric.display}</span>
        </div>
      </div>
      <p className="fh-gauge-caption">General wellness out of 100</p>
    </div>
  );
}

export default function Report({
  report,
  profile,
  date,
  waveform,
  onRescan,
  children,
}: {
  report: ReportData;
  profile: Profile;
  date: Date;
  waveform: number[];
  onRescan: () => void;
  children: React.ReactNode;
}) {
  return (
    <article className="fh-step">
      <header className="fh-report-head">
        <h1 className="fh-h2">Your wellness report</h1>
        <p className="muted num">
          {date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}
        </p>
      </header>

      <div className="fh-summary">
        <Gauge metric={report.wellness} />
        <div className="fh-today">
          <h2>Simple things to try today</h2>
          <ul>
            {dailyActions(report).map((a) => (
              <li key={a.label}>
                <strong>{a.label}</strong>
                {a.tip}
              </li>
            ))}
          </ul>
          <p className="muted">Small everyday habits, not medical advice.</p>
        </div>
      </div>

      <dl className="fh-profile num">
        <div><dt>Age</dt><dd>{profile.age}</dd></div>
        <div><dt>Gender</dt><dd>{profile.gender === "male" ? "Male" : "Female"}</dd></div>
        <div><dt>Height</dt><dd>{profile.heightCm} cm</dd></div>
        <div><dt>Weight</dt><dd>{profile.weightKg} kg</dd></div>
      </dl>

      {report.sections.map((s) => (
        <MetricSection key={s.title} section={s} profile={profile} waveform={s.title === "Heart" ? waveform : undefined} />
      ))}

      <p className="fh-disclaimer">
        Wellness estimates only. Not a medical device and not a substitute for medical advice.
      </p>

      <div className="fh-actions fh-report-actions">
        <button className="fh-btn fh-btn-primary fh-btn-lg" onClick={onRescan}>
          Scan again
        </button>
        <button className="fh-btn fh-btn-ghost fh-btn-lg" onClick={() => window.print()}>
          Save as PDF
        </button>
      </div>

      <details className="fh-feedback">
        <summary>
          Share feedback
          <Icon name="down" />
        </summary>
        {children}
      </details>
    </article>
  );
}
