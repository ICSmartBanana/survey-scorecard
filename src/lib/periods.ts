export type Frequency = "ONCE" | "MONTHLY" | "QUARTERLY" | "YEARLY";
export interface Period { key: string; start: Date; end: Date; label: string }

const DAY = 86400000;
const utc = (y: number, m: number, d = 1) => new Date(Date.UTC(y, m, d));
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** The reporting period containing `d`. End is the last millisecond of the period. */
export function periodContaining(freq: Frequency, d: Date): Period {
  const y = d.getUTCFullYear(), m = d.getUTCMonth();
  if (freq === "MONTHLY") {
    const start = utc(y, m), end = new Date(utc(y, m + 1).getTime() - 1);
    return { key: `${y}-${String(m + 1).padStart(2, "0")}`, start, end, label: `${MONTHS[m]} ${y}` };
  }
  if (freq === "QUARTERLY") {
    const q = Math.floor(m / 3);
    const start = utc(y, q * 3), end = new Date(utc(y, q * 3 + 3).getTime() - 1);
    return { key: `${y}-Q${q + 1}`, start, end, label: `Q${q + 1} ${y}` };
  }
  const start = utc(y, 0), end = new Date(utc(y + 1, 0).getTime() - 1);
  return { key: `${y}`, start, end, label: `FY ${y}` };
}

/**
 * Periods a campaign should have issued by `now`.
 * Recurring campaigns collect data for *completed* periods: the first is the last period that
 * ended before the campaign start, then each subsequent period as soon as it ends.
 * ONCE campaigns issue a single request at start, covering [start, endDate ?? start].
 */
export function duePeriods(freq: Frequency, start: Date, endDate: Date | null, now: Date): (Period & { issueDate: Date })[] {
  if (freq === "ONCE") {
    if (start > now) return [];
    const end = endDate ?? start;
    return [{ key: "ONCE", start, end, label: "One-time", issueDate: start }];
  }
  const out: (Period & { issueDate: Date })[] = [];
  let p = periodContaining(freq, new Date(start.getTime() - 1));
  if (p.end.getTime() >= start.getTime()) p = periodContaining(freq, new Date(p.start.getTime() - DAY));
  // p is now the last period fully ended before start
  for (let guard = 0; guard < 500; guard++) {
    const issueDate = new Date(Math.max(start.getTime(), p.end.getTime() + 1));
    if (issueDate > now) break;
    if (endDate && p.start > endDate) break;
    out.push({ ...p, issueDate });
    p = periodContaining(freq, new Date(p.end.getTime() + 1));
  }
  return out;
}

export const addDays = (d: Date, n: number) => new Date(d.getTime() + n * DAY);
export const daysBetween = (a: Date, b: Date) => Math.floor((b.getTime() - a.getTime()) / DAY);
