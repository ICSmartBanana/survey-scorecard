/** npm run seed  — (re)creates the demo org "acme"; sign in at /login?org=acme */
import { db } from "../src/lib/db";
import { seedDemo, DEMO_PASSWORD } from "../src/lib/demo-seed";

seedDemo({ reset: true })
  .then(async (r) => {
    if (r) {
      console.log(`Seeded org "acme": ${r.submissions} submissions across ${r.periods.length} quarters (${r.periods[0]} … ${r.periods.at(-1)}).`);
      console.log(`Sign in at /login?org=acme as owner@acme.test (or reviewer@, buyer@, cfo@, admin@northwind.test, data@bluepeak.test) — password: ${DEMO_PASSWORD}`);
      console.log(`Open survey links: ${r.links.slice(0, 2).join("  ")}`);
    }
    await db.$disconnect();
  })
  .catch(async (e) => { console.error(e); await db.$disconnect(); process.exit(1); });
