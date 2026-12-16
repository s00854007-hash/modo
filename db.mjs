import postgres from "postgres";
import { PGlite } from "@electric-sql/pglite";
import { randomBytes, scrypt } from "node:crypto";
import { promisify } from "node:util";
export async function hash(password, salt = randomBytes(16).toString("hex")) {
  return (
    salt +
    ":" +
    (
      await promisify(scrypt)(password, salt, 64, {
        N: 32768,
        maxmem: 67108864,
      })
    ).toString("hex")
  );
}
export function database() {
  if (process.env.DATABASE_URL)
    return postgres(process.env.DATABASE_URL, { prepare: false });
  if (process.env.NODE_ENV === "production") throw Error("Set DATABASE_URL");
  return new PGlite(process.env.TEST_DB ? "memory://" : ".data");
}
export function tx(fn, db = (globalThis.shopDb ??= database())) {
  if (db.begin)
    return db.begin((s) => fn((sql, ...args) => s.unsafe(sql, args)));
  return db.transaction((s) =>
    fn(async (sql, ...args) => (await s.query(sql, args)).rows),
  );
}
