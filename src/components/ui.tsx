import Link from "next/link";
import type { ReactNode } from "react";

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-zinc-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

const STATUS: Record<string, string> = {
  PENDING: "bg-zinc-100 text-zinc-700", IN_PROGRESS: "bg-sky-100 text-sky-800", SUBMITTED: "bg-amber-100 text-amber-800",
  CHANGES_REQUESTED: "bg-orange-100 text-orange-800", APPROVED: "bg-emerald-100 text-emerald-800",
  ACTIVE: "bg-emerald-100 text-emerald-800", PAUSED: "bg-zinc-100 text-zinc-700", CLOSED: "bg-zinc-200 text-zinc-600", DRAFT: "bg-zinc-100 text-zinc-700",
  EXTRACTED: "bg-emerald-100 text-emerald-800", PROCESSING: "bg-sky-100 text-sky-800", UPLOADED: "bg-zinc-100 text-zinc-700", FAILED: "bg-red-100 text-red-800",
  ACCEPTED: "bg-emerald-100 text-emerald-800", REJECTED: "bg-red-100 text-red-800",
  pass: "bg-emerald-100 text-emerald-800", warn: "bg-amber-100 text-amber-800", fail: "bg-red-100 text-red-800",
  SENT: "bg-emerald-100 text-emerald-800", LOGGED: "bg-zinc-100 text-zinc-700", QUEUED: "bg-sky-100 text-sky-800",
};
export function StatusBadge({ status }: { status: string }) {
  return <span className={`badge ${STATUS[status] ?? "bg-zinc-100 text-zinc-700"}`}>{status.replace(/_/g, " ").toLowerCase()}</span>;
}

const GRADE: Record<string, string> = { A: "bg-emerald-600", B: "bg-lime-600", C: "bg-amber-500", D: "bg-orange-600", E: "bg-red-600", "N/A": "bg-zinc-400" };
export function GradeBadge({ grade, score }: { grade: string; score?: number | null }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={`inline-flex h-6 w-6 items-center justify-center rounded text-xs font-bold text-white ${GRADE[grade] ?? "bg-zinc-400"}`}>{grade}</span>
      {score !== undefined && score !== null && <span className="tabular-nums text-sm text-zinc-700">{score.toFixed(1)}</span>}
    </span>
  );
}

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: ReactNode }) {
  return (
    <div className="card p-4">
      <div className="text-xs font-semibold uppercase tracking-wide text-zinc-500">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div>
      {hint && <div className="mt-1 text-xs text-zinc-500">{hint}</div>}
    </div>
  );
}

export function Empty({ title, children, href, cta }: { title: string; children?: ReactNode; href?: string; cta?: string }) {
  return (
    <div className="card flex flex-col items-center p-10 text-center">
      <div className="font-medium">{title}</div>
      {children && <div className="mt-1 max-w-md text-sm text-zinc-500">{children}</div>}
      {href && cta && <Link href={href} className="btn-primary mt-4">{cta}</Link>}
    </div>
  );
}

/** Sparkline of score history (0-100). */
export function Sparkline({ values, width = 120, height = 28 }: { values: number[]; width?: number; height?: number }) {
  if (values.length < 2) return <span className="text-xs text-zinc-400">—</span>;
  const step = width / (values.length - 1);
  const pts = values.map((v, i) => `${(i * step).toFixed(1)},${(height - (v / 100) * height).toFixed(1)}`).join(" ");
  return (
    <svg width={width} height={height} className="overflow-visible" aria-label={`Trend: ${values.map((v) => v.toFixed(0)).join(", ")}`}>
      <polyline points={pts} fill="none" stroke="currentColor" strokeWidth="1.75" className="text-brand-600" />
    </svg>
  );
}

export const fmtDate = (d: Date | string | null | undefined) => (d ? new Date(d).toISOString().slice(0, 10) : "—");
