import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHmac } from "node:crypto";
import { Readable } from "node:stream";
import handler from "./pages/api/[action].ts";
import { tx, database } from "./db.mjs";
import { place } from "./commerce.mjs";
process.env.TEST_DB = "1";
for (let key of [
  "DATABASE_URL",
  "SITE_URL",
  "RAZORPAY_KEY_ID",
  "RAZORPAY_KEY_SECRET",
  "RESEND_KEY",
  "ADMIN_EMAIL",
])
  delete process.env[key];
process.env.WEBHOOK_SECRET = "unit";
let db = (globalThis.shopDb = database());
let cookies = {};
async function request(action, b = {}, sig) {
  let req = Object.assign(Readable.from([Buffer.from(JSON.stringify(b))]), {
    method: "POST",
    query: { action },
    cookies,
    headers: {
      host: "test",
      origin: "http://test",
      "content-type": "application/json",
      "x-razorpay-signature": sig,
    },
    socket: { remoteAddress: "test" },
  });
  let result;
  await handler(req, {
    setHeader(k, v) {
      if (k === "Set-Cookie") {
        let [key, t] = v.split(";")[0].split("=");
        cookies[key] = t;
      }
    },
    status() {
      return this;
    },
    json(r) {
      result = r;
    },
  });
  return result;
}
test("full shopping flow", async (t) => {
  t.after(() => db.close());
  await db.exec(readFileSync("migration.sql", "utf8"));
  await db.exec(
    "insert into website_banners(name) values('Home');insert into roles(name) values('super'),('inventory');insert into permissions(role,name) values(1,'all'),(2,'inventory');insert into categories(name) values('Home');insert into brands(name) values('Modo')",
  );
  let login = { email: "a@b.in", name: "Test", password: "very long password" };
  let r = await request("register", login);
  assert.ok(r.link);
  assert.ok((await request("login", login)).error);
  await request("verify", { token: r.link.split("/").at(-1) });
  await request("login", login);
  assert.equal((await request("me")).user.name, "Test");
  assert.ok((await request("login", { ...login, staff: true })).error);
  await db.exec("insert into user_roles(uid,role) values(1,1)");
  await request("login", { ...login, staff: true });
  let product = {
    staff: true,
    section: "products",
    fields: {
      price: 1000,
      original: 1200,
      gst: 5,
      name: "Test",
      sku: "T",
      brand: 1,
      category: 1,
      variants: "S,M",
      stock: 2,
      active: true,
      images: "/0.webp",
    },
  };
  assert.deepEqual(await request("save", product), {});
  assert.equal((await request("catalog")).products.length, 1);
  let items = [{ variant: 1, qty: 1 }];
  await request("cart", { items, wishlist: [1] });
  await request("cart", { items, wishlist: [], merge: true });
  assert.equal((await request("me")).items[0].qty, 2);
  let order = {
    items: [{ variant: 1, qty: 2 }],
    address: {
      house: "1",
      street: "A",
      city: "A",
      state: "A",
      name: "T",
      country: "India",
      phone: "1234567890",
      pin: "560001",
    },
    nonce: crypto.randomUUID(),
    total: 2000,
  };
  assert.ok((await request("place", { ...order, total: 1 })).error);
  let o = await request("place", order);
  assert.equal(o.amount, 200000);
  assert.equal(o.currency,"USD");
  assert.deepEqual(await request("place", order), o);
  assert.ok(
    (await request("place", { ...order, nonce: crypto.randomUUID() })).error,
  );
  await request("pay", { id: o.id, fail: true });
  assert.equal((await request("me")).orders[0].payment, "Failed");
  let hook = {
    event: "payment.captured",
    payload: {
      payment: {
        entity: {
          id: "pay_test",
          order_id: o.order_id,
          amount: o.amount,
          currency: "INR",
          status: "captured",
          method: "card",
        },
      },
    },
  };
  assert.ok((await request("webhook", hook, "bad")).error);
  const wrong = createHmac("sha256","unit").update(JSON.stringify(hook)).digest("hex");
  assert.ok((await request("webhook",hook,wrong)).error);
  hook.payload.payment.entity.currency="USD";
  let sig = createHmac("sha256", "unit")
    .update(JSON.stringify(hook))
    .digest("hex");
  for (let i = 0; i < 2; i++)
    assert.deepEqual(await request("webhook", hook, sig), {});
  let dash = await request("dashboard", { staff: true });
  assert.equal(dash.movements.length, 1);
  assert.equal(dash.orders[0].status, "Confirmed");
  assert.equal(dash.inventory.find((i) => i.variant === 1).stock, 0);
  let refund = {
    staff: true,
    id: o.id,
    section: "orders",
    fields: { amount: 1500 },
  };
  assert.deepEqual(await request("save", refund), {});
  assert.ok((await request("save", refund)).error);
  assert.equal((await request("me")).orders[0].payment, "Partially Refunded");
  await db.exec("update user_roles set role=2");
  assert.ok((await request("save", product)).error);
  assert.equal(
    (await request("dashboard", { staff: true })).customers,
    undefined,
  );
  let attempts = await Promise.allSettled(
    [1, 2].map(() =>
      tx((q) =>
        place(q, 1, {
          ...order,
          items: [{ variant: 2, qty: 2 }],
          nonce: crypto.randomUUID(),
        }),
      ),
    ),
  );
  assert.equal(attempts.filter((x) => x.status === "fulfilled").length, 1);
  let pending = attempts.find((x) => x.status === "fulfilled").value;
  assert.deepEqual(await request("cancel", { id: pending.id }), {});
  assert.equal((await request("me")).orders[0].status, "Cancelled");
  assert.equal(
    (await request("quote", { items: [{ variant: 2, qty: 2 }] })).total,
    2000,
  );
});
