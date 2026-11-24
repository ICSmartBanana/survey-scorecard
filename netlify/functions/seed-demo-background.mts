// Background function (up to 15 min): builds the public demo org without blocking a page request.
import { seedDemo } from "../../src/lib/demo-seed";

export default async (req: Request) => {
  if (req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) return;
  const r = await seedDemo({ reset: false });
  console.log("demo seed", r ? `${r.submissions} submissions` : "skipped (exists)");
};
