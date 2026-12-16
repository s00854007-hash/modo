import env from "@next/env";
import { database, tx } from "./db.mjs";
import { cancelPending } from "./commerce.mjs";
env.loadEnvConfig(process.cwd());
if (!process.env.DATABASE_URL)
  throw Error("Use hosted PostgreSQL for scheduled jobs");
const db = database();
try {
  await tx(async (q) => {
    let stale = await q(
      "select * from orders where status='Pending Payment' and created < now()-interval '1 hour' order by id limit 100 for update skip locked",
    );
    for (let o of stale) await cancelPending(q, o);
    await q("delete from sessions where expires<now()");
  }, db);
} finally {
  await db.end();
}
