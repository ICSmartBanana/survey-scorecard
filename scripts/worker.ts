/** Long-running scheduler for self-hosted deployments: issues surveys, reminders, retention every 5 minutes. */
import cron from "node-cron";
import { runScheduler } from "../src/lib/scheduler";

const tick = async () => {
  try { console.log(new Date().toISOString(), "scheduler", await runScheduler()); }
  catch (e) { console.error("scheduler failed", e); }
};
tick();
cron.schedule("*/5 * * * *", tick);
