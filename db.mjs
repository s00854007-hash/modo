import postgres from "postgres";
import ca from "./supabase-ca.mjs";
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
  if (process.env.DATABASE_URL) {
    const url = new URL(process.env.DATABASE_URL);
    const hosted = /\.supabase\.(co|com)$/.test(url.hostname);
    if (hosted) url.searchParams.delete("sslmode");
    return postgres(url.href, {
      prepare: false,
      max: 3,
      idle_timeout: 15,
      types: {
        decimal: { to: 1700, from: [1700], parse: Number, serialize: String },
        jsonText: {
          to: 3802,
          from: [3802],
          parse: JSON.parse,
          serialize: (value) =>
            typeof value === "string" ? value : JSON.stringify(value),
        },
      },
      ...(hosted ? { ssl: { ca, rejectUnauthorized: true } } : {}),
    });
  }
  if (process.env.NODE_ENV === "production") throw Error("Set DATABASE_URL");
  return new PGlite(process.env.TEST_DB ? "memory://" : ".data");
}
export function tx(fn, db = (globalThis.shopDb ??= database())) {
  if (db.begin)
    return db.begin(async (s) => {
      if (isSupabase()) await s.unsafe("set local search_path to modo");
      return fn((sql, ...args) => s.unsafe(sql, args));
    });
  return db.transaction((s) =>
    fn(async (sql, ...args) => (await s.query(sql, args)).rows),
  );
}
export function isSupabase() {
  return (
    !!process.env.DATABASE_URL &&
    /\.supabase\.(co|com)$/.test(new URL(process.env.DATABASE_URL).hostname)
  );
}
