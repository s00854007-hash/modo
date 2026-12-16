import env from "@next/env";
import { database, tx } from "./db.mjs";
env.loadEnvConfig(process.cwd());
const { RESEND_KEY, MAIL_FROM, DATABASE_URL } = process.env;
if (!RESEND_KEY || !MAIL_FROM || !DATABASE_URL)
  throw Error("Set DATABASE_URL, RESEND_KEY and MAIL_FROM");
let db = database();
try {
  for (let n = 0; n < 100; n++) {
    let sent = await tx(async (q) => {
      let [m] = await q(
        "select * from outbox where not sent order by id limit 1 for update skip locked",
      );
      if (!m) return false;
      let res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: "Bearer " + RESEND_KEY,
          "Content-Type": "application/json",
          "Idempotency-Key": "modo-" + m.id,
        },
        body: JSON.stringify({
          from: MAIL_FROM,
          to: m.email,
          subject: m.name,
          text: m.name + "\n" + (m.data.link || "Sign in to Modo for details."),
        }),
      });
      if (!res.ok) throw Error("Mail failed " + res.status);
      await q("update outbox set sent=true,data='{}' where id=$1", m.id);
      return true;
    }, db);
    if (!sent) break;
  }
} finally {
  await db.end();
}
