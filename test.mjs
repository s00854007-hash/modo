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
  "CASHFREE_APP_ID",
  "CASHFREE_SECRET_KEY",
  "RESEND_KEY",
  "ADMIN_EMAIL",
])
  delete process.env[key];
process.env.CASHFREE_SECRET_KEY = "unit";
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
      "x-webhook-timestamp": "12345",
      "x-webhook-signature": sig,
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
  assert.ok((await request("register", login)).error);
  assert.ok(
    (await request("register", { ...login, countryCode: "US", phone: "123" }))
      .error,
  );
  let r = await request("register", {
    ...login,
    countryCode: "US",
    phone: "2025550123",
  });
  assert.deepEqual(r, {});
  assert.equal((await db.query("select id from outbox")).rows.length, 0);
  assert.ok((await request("login", { ...login, password: "wrong" })).error);
  assert.deepEqual(await request("login", login), {});
  assert.equal((await request("me")).user.name, "Test");
  assert.equal(
    (await request("me")).user.data.internationalPhone,
    "+12025550123",
  );
  assert.ok((await request("login", { ...login, staff: true })).error);
  const address = {
    house: "15",
    street: "Main",
    city: "Boston",
    state: "MA",
    pin: "02108",
    country: "United States",
  };
  assert.deepEqual(await request("address", { address }), {});
  const saved = (await request("me")).addresses[0];
  assert.deepEqual(
    await request("address", {
      id: saved.id,
      address: { ...address, house: "16" },
    }),
    {},
  );
  assert.equal((await request("me")).addresses[0].data.house, "16");
  assert.ok((await request("address", { id: saved.id + 1, address })).error);
  assert.deepEqual(await request("address", { id: saved.id }), {});
  assert.equal((await request("me")).addresses.length, 0);
  assert.deepEqual(
    await request("profile", {
      name: "Alex",
      phone: "2025550123",
      countryCode: "US",
    }),
    {},
  );
  assert.equal((await request("me")).user.name, "Alex");
  assert.ok(
    (
      await request("password", {
        current: "incorrect",
        password: "another password",
      })
    ).error,
  );
  await db.exec("insert into user_roles(uid,role) values(1,1)");
  assert.ok((await request("login", { ...login, staff: true })).error);
  await db.exec("update users set verified=true where id=1");
  await db.exec(
    `update user_roles set data='{"adminId":"1234567890"}' where uid=1`,
  );
  const numericLogin = { ...login, email: "1234567890", staff: true };
  assert.ok((await request("login", { ...numericLogin, staff: false })).error);
  assert.ok(
    (await request("login", { ...numericLogin, password: "wrong" })).error,
  );
  assert.ok(!(await request("login", numericLogin)).error);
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
      countryCode: "IN",
      phone: "9876543210",
      pin: "560001",
    },
    nonce: crypto.randomUUID(),
    total: 2000,
  };
  assert.match((await request("place", order)).error, /delivery address/);
  await request("address", { address });
  for (const field of [
    "name",
    "countryCode",
    "phone",
    "street",
    "pin",
    "country",
  ]) {
    assert.ok(
      (
        await request("place", {
          ...order,
          address: { ...order.address, [field]: " " },
        })
      ).error,
    );
  }
  assert.ok((await request("place", { ...order, total: 1 })).error);
  let o = await request("place", order);
  assert.equal(o.amount, 2000);
  assert.equal(o.currency, "USD");
  assert.deepEqual(await request("place", order), o);
  const six = [
    { variant: 1, qty: 3 },
    { variant: 2, qty: 3 },
  ];
  assert.match(
    (
      await request("place", {
        ...order,
        items: six,
        total: 6000,
        nonce: crypto.randomUUID(),
      })
    ).error,
    /Maximum 5/,
  );
  assert.match(
    (await request("cart", { items: six, wishlist: [] })).error,
    /Maximum 5/,
  );
  assert.match(
    (await request("quote", { items: [{ variant: 1, qty: 6 }] })).error,
    /Maximum 5/,
  );
  assert.equal(
    (
      await request("quote", {
        items: [
          { variant: 1, qty: 3 },
          { variant: 2, qty: 2 },
        ],
      })
    ).total,
    5000,
  );
  await request("pay", { id: o.id, fail: true });
  assert.equal((await request("me")).orders[0].payment, "Failed");
  let hook = {
    type: "PAYMENT_SUCCESS_WEBHOOK",
    data: {
      order: {
        order_id: o.order_id,
        order_currency: "USD",
        order_amount: o.amount,
      },
      payment: {
        cf_payment_id: 123456,
        payment_amount: o.amount,
        payment_currency: "INR",
        payment_status: "SUCCESS",
        payment_group: "credit_card",
      },
    },
  };
  const sign = () =>
    createHmac("sha256", "unit")
      .update("12345" + JSON.stringify(hook))
      .digest("base64");
  assert.ok((await request("webhook", hook, "bad")).error);
  assert.ok((await request("webhook", hook, sign())).error);
  hook.data.payment.payment_currency = "USD";
  hook.data.payment.payment_group = "upi";
  assert.ok((await request("webhook", hook, sign())).error);
  hook.data.payment.payment_group = "debit_card";
  let sig = sign();
  for (let i = 0; i < 2; i++)
    assert.deepEqual(await request("webhook", hook, sig), {});
  let dash = await request("dashboard", { staff: true });
  assert.equal(dash.movements, undefined);
  assert.equal(dash.orders[0].status, "Confirmed");
  assert.equal(dash.inventory, undefined);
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
  assert.equal(attempts.filter((x) => x.status === "fulfilled").length, 2);
  for (const pending of attempts)
    assert.deepEqual(await request("cancel", { id: pending.value.id }), {});
  assert.equal((await request("me")).orders[0].status, "Cancelled");
  assert.equal(
    (await request("quote", { items: [{ variant: 2, qty: 2 }] })).total,
    2000,
  );
  process.env.CASHFREE_APP_ID = "sandbox-test";
  process.env.CASHFREE_MODE = "sandbox";
  let remote,
    attemptStatus = "FAILED";
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (url.startsWith("https://api.frankfurter.dev/"))
      return Response.json({
        base: "USD",
        amount: 1,
        date: new Date().toISOString().slice(0, 10),
        rates: { INR: 86.237 },
      });
    assert.ok(url.startsWith("https://sandbox.cashfree.com/pg/orders"));
    if (url.endsWith("/payments"))
      return Response.json([
        {
          ...hook.data.payment,
          payment_status: attemptStatus,
          error_details: { error_source: "bank" },
          payment_currency: "INR",
          payment_amount: 172480,
          order_id: remote.order_id,
          cf_payment_id: 567890,
        },
      ]);
    if (options.method === "GET")
      return Response.json({
        ...remote,
        order_status: "ACTIVE",
        payment_session_id: "retry",
      });
    const body = JSON.parse(options.body);
    if (url.endsWith("/refunds")) {
      assert.equal(body.refund_amount, 129360);
      return Response.json({ ...body, refund_status: "SUCCESS" });
    }
    assert.equal(body.order_amount, 172480);
    assert.equal(body.order_currency, "INR");
    // Leave authentication to Cashfree and the issuer, including frictionless payments.
    assert.deepEqual(body.order_meta, { payment_methods: "cc,dc" });
    assert.doesNotMatch(JSON.stringify(Object.keys(body)), /otp|3ds|authentication/i);
    remote = body;
    return Response.json({ ...body, payment_session_id: "session_test" });
  });
  await db.exec("update products set price=0.30");
  const small = await request("quote", {
    items: [{ variant: 2, qty: 1 }],
    payment: true,
  });
  assert.equal(small.subtotal, 0.3);
  assert.equal(small.shipping, 0);
  assert.equal(small.total, 0.3);
  assert.equal(small.charge.amount, 25.87);
  await db.exec("update products set price=1000");
  const priced = await request("quote", {
    items: [{ variant: 2, qty: 2 }],
    payment: true,
  });
  assert.equal(priced.charge.amount, 172480);
  assert.match(
    (
      await request("place", {
        ...order,
        nonce: crypto.randomUUID(),
        items: [{ variant: 2, qty: 2 }],
        inr: 1,
      })
    ).error,
    /Exchange rate/,
  );
  const session = await request("place", {
    inr: priced.charge.amount,
    ...order,
    nonce: crypto.randomUUID(),
    items: [{ variant: 2, qty: 2 }],
  });
  assert.equal(session.session, "session_test");
  await request("pay", { id: session.id });
  assert.equal((await request("me")).orders[0].payment_reason, "bank");
  assert.equal((await request("resume", { id: session.id })).session, "retry");
  attemptStatus = "PENDING";
  assert.equal(
    (await request("resume", { id: session.id })).state,
    "processing",
  );
  attemptStatus = "SUCCESS";
  assert.equal((await request("resume", { id: session.id })).state, "paid");
  assert.deepEqual(await request("pay", { id: session.id }), {});
  assert.equal((await request("me")).orders[0].status, "Confirmed");
  await db.exec("update user_roles set role=1");
  assert.deepEqual(await request("save", { ...refund, id: session.id }), {});
  assert.equal((await request("me")).orders[0].payment, "Partially Refunded");
  await t.test(
    "customer blocking, session revocation and deletion preserve order history",
    async () => {
      const customer = {
        ...login,
        email: "customer@example.com",
        countryCode: "US",
        phone: "2025550123",
      };
      assert.deepEqual(await request("register", customer), {});
      assert.deepEqual(await request("login", customer), {});
      const id = (await request("me")).user.id;
      const target = { staff: true, section: "customers", id };
      assert.ok(
        (await request("save", { ...target, id: 1, fields: { active: false } }))
          .error,
      );
      assert.ok(
        (
          await request("delete", {
            ...target,
            id: 1,
            fields: { confirmDelete: true },
          })
        ).error,
      );
      await request("address", { address });
      await request("cart", { items, wishlist: [1] });
      await db.query("update orders set uid=$1 where id=$2", [id, session.id]);
      assert.deepEqual(
        await request("save", { ...target, fields: { active: false } }),
        {},
      );
      assert.deepEqual(await request("me"), {});
      assert.equal((await request("login", customer)).error, "Invalid login");
      assert.deepEqual(await request("forgot", { email: customer.email }), {});
      assert.deepEqual(
        await request("save", { ...target, fields: { active: true } }),
        {},
      );
      assert.deepEqual(await request("me"), {});
      assert.deepEqual(await request("login", customer), {});
      assert.ok((await request("delete", target)).error);
      assert.deepEqual(
        await request("delete", { ...target, fields: { confirmDelete: true } }),
        {},
      );
      assert.deepEqual(await request("me"), {});
      assert.equal((await request("login", customer)).error, "Invalid login");
      const dashboard = await request("dashboard", { staff: true });
      assert.equal(dashboard.customers.length, 0);
      assert.equal(dashboard.orders.find((o) => o.id === session.id).uid, null);
      assert.deepEqual(await request("register", customer), {});
      await request("login", customer);
      assert.deepEqual((await request("me")).orders, []);
    },
  );
});

import { checkoutDetails, contactError } from "./contact.mjs";
test("ordering requires complete profile contact details", () => {
  const profile = {
    name: "Alex",
    email: "alex@example.com",
    countryCode: "US",
    phone: "2025550123",
  };
  assert.equal(contactError(profile), "");
  for (const key of Object.keys(profile))
    assert.ok(contactError({ ...profile, [key]: " " }));
});
test("checkout combines profile and delivery address without mixing countries", () => {
  const user = {
    name: "Alex",
    email: "alex@example.org",
    data: { countryCode: "US", phone: "2025550123", country: "United States" },
  };
  const address = {
    house: "32",
    street: "Main",
    city: "Toronto",
    state: "ON",
    pin: "M5V 2T6",
    country: "Canada",
  };
  assert.deepEqual(checkoutDetails(user, address), {
    name: user.name,
    email: user.email,
    phone: user.data.phone,
    countryCode: "US",
    ...address,
  });
  const edited = checkoutDetails(user, address, {
    city: "Ottawa",
    email: "invalid",
  });
  assert.equal(edited.email, user.email);
  assert.equal(edited.city, "Ottawa");
  assert.equal(address.city, "Toronto");
});

test("preview browser registration and password login", async (t) => {
  const { browserProfile } = await import("./browser-profile.mjs");
  for (const k of ["localStorage", "sessionStorage"]) {
    const map = new Map(),
      old = Object.getOwnPropertyDescriptor(globalThis, k);
    Object.defineProperty(globalThis, k, {
      configurable: true,
      value: {
        getItem: (key) => map.get(key),
        setItem: (key, val) => map.set(key, val),
      },
    });
    t.after(() =>
      old ? Object.defineProperty(globalThis, k, old) : delete globalThis[k],
    );
  }
  const fields = {
    email: "buyer@example.org",
    name: "Alex",
    password: "a long password",
    countryCode: "US",
    phone: "2025550123",
  };
  await browserProfile("register", fields);
  await assert.rejects(browserProfile("register", fields));
  await assert.rejects(
    browserProfile("login", { ...fields, password: "wrong" }),
  );
  await browserProfile("login", fields);
  assert.equal(
    JSON.parse(sessionStorage.getItem("modo-browser-session")).name,
    "Alex",
  );
});

test("Cashfree failures keep customer and secret data out of diagnostics", async (t) => {
  const { gateway } = await import("./commerce.mjs");
  const log = t.mock.method(console, "error", () => {});
  t.mock.method(globalThis, "fetch", async () =>
    Response.json(
      { code: "order_currency_invalid", message: "USD disabled private-value" },
      { status: 400 },
    ),
  );
  await assert.rejects(gateway("orders", {}), /accept this order/);
  assert.deepEqual(log.mock.calls[0].arguments, [
    "Cashfree request rejected",
    400,
    "currency",
    "order_currency_invalid",
  ]);
});
