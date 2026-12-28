import Icon from "../Icon";
import { GRADE_LABEL, type Metric, type Profile, type Report as ReportData, type Section } from "@/lib/report";

const gradeColor = (m: Metric) => (m.grade ? `var(--${m.grade})` : "var(--muted)");

export function MetricSection({ section }: { section: Section }) {
  return (
    <section className="fh-section">
      <h2 className="fh-section-bar">{section.title}</h2>
      <div className="fh-grid">
        {section.metrics.map((m) => (
          <div key={m.label} className="fh-metric" data-grade={m.grade}>
            <div className="fh-metric-top">
              {m.grade && (
                <>
                  <span>{m.gradeLabel ?? GRADE_LABEL[m.grade]}</span>
                  <Icon name={m.grade === "poor" || m.grade === "average" ? "alert" : "check"} size={18} />
                </>
              )}
            </div>
            <p className="fh-metric-value num">
              {m.display}
              {m.unit && <span>{m.unit}</span>}
            </p>
            <p className="fh-metric-label">{m.label}</p>
          </div>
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
    <>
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
    </>
  );
}

export default function Report({
  report,
  profile,
  date,
  onRescan,
  children,
}: {
  report: ReportData;
  profile: Profile;
  date: Date;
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

      <Gauge metric={report.wellness} />

      <dl className="fh-profile num">
        <div><dt>Age</dt><dd>{profile.age}</dd></div>
        <div><dt>Gender</dt><dd>{profile.gender === "male" ? "Male" : "Female"}</dd></div>
        <div><dt>Height</dt><dd>{profile.heightCm} cm</dd></div>
        <div><dt>Weight</dt><dd>{profile.weightKg} kg</dd></div>
      </dl>

      {report.sections.map((s) => (
        <MetricSection key={s.title} section={s} />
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
