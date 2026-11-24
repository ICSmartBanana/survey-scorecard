// Background function (up to 15 min): builds the public demo org without blocking a page request.
import { seedDemo } from "../../src/lib/demo-seed";
import { ensureDemoExtras } from "../../src/lib/connectors/demo-setup";
import { runScheduler } from "../../src/lib/scheduler";
import { db } from "../../src/lib/db";

export default async (req: Request) => {
  if (req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) return;
  const r = await seedDemo({ reset: false });
  console.log("demo seed", r ? `${r.submissions} submissions` : "skipped (exists)");
  if (!r) {
    // Existing demo org: add newer demo features (connectors, dictionary, surveys) idempotently.
    const org = await db.organization.findUnique({ where: { slug: "acme" } });
    if (org) { await ensureDemoExtras(org.id); for (let i = 0; i < 3; i++) console.log("scheduler", await runScheduler()); }
  }
};
