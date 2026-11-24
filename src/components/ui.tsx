import Link from "next/link";
import type { ReactNode } from "react";

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="squiggle inline-block text-4xl leading-none text-ink">{title}</h1>
        {subtitle && <p className="mt-2 max-w-3xl text-sm text-stone-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

const STATUS: Record<string, string> = {
  PENDING: "bg-stone-100 text-stone-600", IN_PROGRESS: "bg-sky text-sky-800", SUBMITTED: "bg-butter text-amber-800",
  CHANGES_REQUESTED: "bg-peach text-orange-800", APPROVED: "bg-mint text-emerald-800",
  ACTIVE: "bg-mint text-emerald-800", INACTIVE: "bg-stone-100 text-stone-500", PAUSED: "bg-stone-100 text-stone-600", CLOSED: "bg-stone-200 text-stone-600", DRAFT: "bg-stone-100 text-stone-600",
  EXTRACTED: "bg-mint text-emerald-800", PROCESSING: "bg-sky text-sky-800", UPLOADED: "bg-stone-100 text-stone-600", FAILED: "bg-rose-100 text-rose-800",
  ACCEPTED: "bg-mint text-emerald-800", REJECTED: "bg-rose-100 text-rose-800",
  pass: "bg-mint text-emerald-800", warn: "bg-butter text-amber-800", fail: "bg-rose-100 text-rose-800",
  SENT: "bg-mint text-emerald-800", LOGGED: "bg-lavender text-violet-800", QUEUED: "bg-sky text-sky-800",
};
export function StatusBadge({ status }: { status: string }) {
  return <span className={`badge ${STATUS[status] ?? "bg-stone-100 text-stone-700"}`}>{status.replace(/_/g, " ").toLowerCase()}</span>;
}

const GRADE: Record<string, string> = { A: "bg-mint text-emerald-800 ring-emerald-300", B: "bg-[#e6f2cf] text-lime-800 ring-lime-300", C: "bg-butter text-amber-800 ring-amber-300", D: "bg-peach text-orange-800 ring-orange-300", E: "bg-rose-100 text-rose-800 ring-rose-300", "N/A": "bg-stone-100 text-stone-500 ring-stone-300" };
export function GradeBadge({ grade, score }: { grade: string; score?: number | null }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={`font-hand inline-flex h-7 w-7 items-center justify-center rounded-full text-lg font-bold ring-1 ${GRADE[grade] ?? GRADE["N/A"]}`}>{grade}</span>
      {score !== undefined && score !== null && <span className="tabular-nums text-sm text-stone-600">{score.toFixed(1)}</span>}
    </span>
  );
}

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: ReactNode }) {
  return (
    <div className="card p-4">
      <div className="text-xs font-bold uppercase tracking-wide text-stone-500">{label}</div>
      <div className="font-hand mt-1 text-4xl font-bold tabular-nums leading-none">{value}</div>
      {hint && <div className="mt-1 text-xs text-stone-500">{hint}</div>}
    </div>
  );
}

export function Empty({ title, children, href, cta }: { title: string; children?: ReactNode; href?: string; cta?: string }) {
  return (
    <div className="card flex flex-col items-center p-10 text-center">
      <div className="font-hand text-2xl">{title}</div>
      {children && <div className="mt-1 max-w-md text-sm text-stone-500">{children}</div>}
      {href && cta && <Link href={href} className="btn-primary mt-4">{cta}</Link>}
    </div>
  );
}

/** Sparkline of score history (0-100). */
export function Sparkline({ values, width = 120, height = 28 }: { values: number[]; width?: number; height?: number }) {
  if (values.length < 2) return <span className="text-xs text-stone-400">—</span>;
  const step = width / (values.length - 1);
  const pts = values.map((v, i) => `${(i * step).toFixed(1)},${(height - (v / 100) * height).toFixed(1)}`).join(" ");
  return (
    <svg width={width} height={height} className="overflow-visible" aria-label={`Trend: ${values.map((v) => v.toFixed(0)).join(", ")}`}>
      <polyline points={pts} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-brand-500" />
    </svg>
  );
}

export const fmtDate = (d: Date | string | null | undefined) => (d ? new Date(d).toISOString().slice(0, 10) : "—");
