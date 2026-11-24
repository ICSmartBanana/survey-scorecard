// Local Postgres-compatible database for development (same engine Netlify uses locally).
//   npm run db:local   -> prints DATABASE_URL; keep it running
import { NetlifyDB } from "@netlify/database-dev";
const db = new NetlifyDB({ directory: process.env.LOCAL_DB_DIR ?? ".localdb", port: Number(process.env.LOCAL_DB_PORT ?? 54329) });
const url = await db.start();
await db.applyMigrations("netlify/database/migrations");
console.log(`Local database ready. Put this in .env:\nDATABASE_URL="${url}?pgbouncer=true&connection_limit=1"`);
process.on("SIGINT", async () => { await db.stop(); process.exit(0); });
setInterval(() => {}, 1 << 30);
