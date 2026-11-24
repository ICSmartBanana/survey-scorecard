// Netlify scheduled function: runs the Assay scheduler (issue surveys, reminders, overdue, retention).
import type { Config } from "@netlify/functions";

export default async () => {
  const res = await fetch(`${process.env.URL}/api/cron`, { method: "POST", headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } });
  console.log("scheduler", res.status, await res.text());
};

export const config: Config = { schedule: "*/15 * * * *" };
