import { createHmac, timingSafeEqual } from "node:crypto";
import { contact, contactError, addressError } from "./contact.mjs";
export const json = JSON.stringify;
export function check(x, msg = "Invalid request") {
  if (!x) throw Object.assign(Error(msg), { safe: true });
}
export const env = process.env;
export const demo = () =>
  env.NODE_ENV !== "production" && !env.DATABASE_URL && !env.CASHFREE_APP_ID;
export const mode = () =>
  env.CASHFREE_MODE === "production" ? "production" : "sandbox";
export function verify(raw, headers) {
  const stamp = headers["x-webhook-timestamp"],
    sig = headers["x-webhook-signature"];
  check(
    env.CASHFREE_SECRET_KEY &&
      typeof stamp === "string" &&
      /^\d+$/.test(stamp) &&
      typeof sig === "string",
    "Missing signature",
  );
  const expected = createHmac("sha256", env.CASHFREE_SECRET_KEY)
    .update(stamp)
    .update(raw)
    .digest();
  const actual = Buffer.from(sig, "base64");
  check(
    actual.length === expected.length && timingSafeEqual(actual, expected),
    "Invalid signature",
  );
}
export async function gateway(path, body, key) {
  check(
    env.CASHFREE_APP_ID && env.CASHFREE_SECRET_KEY,
    "Cashfree not configured",
  );
  const url =
    mode() === "production"
      ? "https://api.cashfree.com/pg/"
      : "https://sandbox.cashfree.com/pg/";
  const r = await fetch(url + path, {
    method: body ? "POST" : "GET",
    headers: {
      "x-client-id": env.CASHFREE_APP_ID.trim(),
      "x-client-secret": env.CASHFREE_SECRET_KEY.trim(),
      "x-api-version": "2025-01-01",
      "Content-Type": "application/json",
      ...(key ? { "x-idempotency-key": key } : {}),
    },
    body: json(body),
    signal: AbortSignal.timeout(12000),
  });
  if (!r.ok) {
    const error = await r.json().catch(() => null);
    const reason = [error?.code, error?.message].join(" ");
    const category =
      r.status === 401 || /authentication|invalid.client/i.test(reason)
        ? "authentication"
        : /currency|international|USD/i.test(reason)
          ? "currency"
          : /customer_phone|customer.phone/i.test(reason)
            ? "phone"
            : r.status === 403
              ? "access"
              : "gateway";
    const code = /^[a-z_]{2,64}$/.test(error?.code || "")
      ? error.code
      : "unknown";
    console.error("Cashfree request rejected", r.status, category, code);
    if (path === "orders" && r.status >= 400 && r.status < 500) {
      if (category === "currency")
        check(
          false,
          "Cashfree could not accept this order. Please contact the store.",
        );
      if (category === "phone")
        check(
          false,
          "Check your mobile number and country code before paying.",
        );
      if (category === "authentication" || category === "access")
        check(
          false,
          "Card payments are unavailable. Please contact the store.",
        );
    }
    check(false, "Cashfree unavailable. Check your order before retrying.");
  }
  return r.json();
}
export function cardPayment(p) {
  check(
    p.cf_payment_id &&
      (p.payment_method?.card ||
        ["credit_card", "debit_card", "card"].includes(p.payment_group)),
    "Card payment required",
  );
  return {
    order_id: p.order_id,
    id: String(p.cf_payment_id),
    amount: p.payment_amount,
    reason:
      p.payment_status === "USER_DROPPED"
        ? "closed"
        : String(p.error_details?.error_source).toLowerCase() === "bank"
          ? "bank"
          : p.error_details?.error_code === "TRANSACTION_DECLINED"
            ? "declined"
            : "failed",
    currency: p.payment_currency,
    method: "Card · Cashfree",
    status:
      p.payment_status === "SUCCESS"
        ? "captured"
        : ["FAILED", "USER_DROPPED", "CANCELLED"].includes(p.payment_status)
          ? "failed"
          : "pending",
  };
}
export async function checkCardAttempts(q, o) {
  check(o.gateway.startsWith("modo_"));
  const attempts = await gateway("orders/" + o.gateway + "/payments");
  check(Array.isArray(attempts));
  const success = attempts.find((p) => p.payment_status === "SUCCESS");
  if (success) {
    await settle(q, o, cardPayment(success));
    return "paid";
  }
  if (
    attempts.some(
      (p) =>
        !["FAILED", "USER_DROPPED", "CANCELLED", "VOID"].includes(
          p.payment_status,
        ),
    )
  ) {
    await q(
      "update payments set status='Pending',data=$2 where oid=$1 and pid is null and status in ('Failed','Pending')",
      o.id,
      json({ processing: true }),
    );
    return "processing";
  }
  if (attempts.length && o.status === "Pending Payment") {
    const latest = attempts
      .slice()
      .sort(
        (a, b) => Date.parse(b.payment_time) - Date.parse(a.payment_time),
      )[0];
    const failed = cardPayment(latest);
    if (failed.status === "failed") {
      await settle(q, o, failed);
    }
  }
  return "open";
}
export function refundStatus(s) {
  return s === "SUCCESS"
    ? "processed"
    : ["FAILED", "CANCELLED"].includes(s)
      ? "failed"
      : "pending";
}
export async function history(q, id, status) {
  await q("update orders set status=$2 where id=$1", id, status);
  await q(
    "insert into order_status_history(oid,status) values($1,$2)",
    id,
    status,
  );
  await q(
    "insert into outbox(email,name) select email,$2 from users join orders on users.id=orders.uid where orders.id=$1",
    id,
    "Order #" + id + " · " + status,
  );
  if (env.ADMIN_EMAIL)
    await q(
      "insert into outbox(email,name) values($1,$2)",
      env.ADMIN_EMAIL,
      "Order #" + id + " · " + status,
    );
}
export function cents(usd) {
  const n = Math.round(Number(usd) * 100);
  check(
    Number.isSafeInteger(n) && n / 100 === Number(usd),
    "Use at most two decimal places.",
  );
  return n;
}
function convert(usd, paise) {
  const scaled = cents(usd) * paise;
  check(Number.isSafeInteger(scaled));
  return Math.round(scaled / 100) / 100;
}
let cachedRate;
export async function inrCharge(total) {
  const now = Date.now();
  if (!cachedRate || cachedRate.until <= now) {
    const message = "INR conversion unavailable. Please try again later.";
    let data;
    try {
      const response = await fetch(
        "https://api.frankfurter.dev/v1/latest?base=USD&symbols=INR",
        { signal: AbortSignal.timeout(5000) },
      );
      if (response.ok) data = await response.json();
    } catch {
      check(false, message);
    }
    const age = now - Date.parse(data?.date);
    const paise = Math.round(data?.rates?.INR * 100);
    check(
      data?.base === "USD" &&
        data.amount === 1 &&
        age >= 0 &&
        age < 7 * 86400000 &&
        Number.isSafeInteger(paise) &&
        paise > 0,
      message,
    );
    cachedRate = { paise, date: data.date, until: now + 300000 };
  }
  const { paise, date } = cachedRate;
  return { currency: "INR", amount: convert(total, paise), paise, date };
}
export function charge(o) {
  return o.data.charge ?? { currency: "USD", amount: +o.total };
}
export async function quote(q, items) {
  check(
    Array.isArray(items) && items.length && items.length <= 60,
    "Your bag is empty",
  );
  let lines = [],
    subtotalCents = 0,
    seen = new Set();
  for (let { variant, qty } of [...items].sort(
    (a, b) => a.variant - b.variant,
  )) {
    check(
      Number.isInteger(qty) &&
        qty > 0 &&
        qty <= 99 &&
        Number.isInteger(variant) &&
        !seen.has(variant),
    );
    seen.add(variant);
    let [p] = await q(
      `select p.name,p.price,p.category,p.data->>'gst' gst,v.name size,i.stock-coalesce((select sum(l.qty) from order_items l join orders o on o.id=l.oid where o.status='Pending Payment' and l.variant=i.variant),0) available from inventory i join product_variants v on v.id=i.variant join products p on p.id=v.product join categories c on p.category=c.id where p.active and c.active and i.variant=$1 for update of i,p`,
      variant,
    );
    check(p && +p.available >= qty, "Stock changed. Please update your bag.");
    lines.push({ ...p, variant, qty });
    subtotalCents += cents(p.price) * qty;
  }
  const subtotal = subtotalCents / 100;
  const shipping = 0;
  const total = subtotal;
  check(cents(total) > 0);
  const gst =
    Math.round(
      lines.reduce(
        (sum, l) =>
          sum + (l.price * l.qty * (+l.gst || 0)) / (100 + (+l.gst || 0)),
        0,
      ) * 100,
    ) / 100;
  return { currency: "USD", subtotal, shipping, gst, total, lines };
}
export async function place(q, uid, b) {
  const [profile] = await q(
    "select name,email,data from users where id=$1 and active for update",
    uid,
  );
  check(profile, "Please sign in");
  let [old] = await q(
    "select * from orders where nonce=$1 and uid=$2",
    b.nonce,
    uid,
  );
  if (old) {
    check(
      +old.total === b.total && old.data.charge?.amount === b.inr,
      "Check your existing order before retrying.",
    );
    return old;
  }
  const [saved] = await q(
    "select data from addresses where uid=$1 order by id desc limit 1 for share",
    uid,
  );
  const missing =
    contactError({
      ...profile.data,
      name: profile.name,
      email: profile.email,
    }) || addressError(saved?.data);
  check(!missing, missing);
  const a = { ...b.address, email: profile.email };
  const invalid = contactError(a) || addressError(a);
  check(!invalid, invalid);
  const mobile = contact(a);
  a.phone = mobile.internationalPhone;
  let bill = await quote(q, b.items);
  check(b.total === bill.total, "Total changed. Review your bag.");
  if (!demo()) {
    bill.charge = await inrCharge(bill.total);
    check(
      b.inr === bill.charge.amount,
      "Exchange rate changed. Refresh your payment quote.",
    );
  }
  let [o] = await q(
    "insert into orders(uid,total,nonce,data) values($1,$2,$3,$4) returning *",
    uid,
    bill.total,
    b.nonce,
    json({ ...bill, address: a }),
  );
  for (let l of bill.lines)
    await q(
      "insert into order_items(oid,variant,qty,price,data) values($1,$2,$3,$4,$5)",
      o.id,
      l.variant,
      l.qty,
      l.price,
      json(l),
    );
  await q("insert into payments(oid) values($1)", o.id);
  await history(q, o.id, o.status);
  o.gateway = demo() ? "demo_" + o.id : "modo_" + b.nonce.replaceAll("-", "");
  if (!demo()) {
    const order = await gateway(
      "orders",
      {
        order_id: o.gateway,
        order_amount: bill.charge.amount,
        order_currency: bill.charge.currency,
        customer_details: {
          customer_id: "user_" + uid,
          customer_email: profile.email,
          customer_name: a.name.trim(),
          customer_phone:
            mobile.countryCode === "IN"
              ? mobile.phone
              : mobile.internationalPhone,
        },
        order_meta: { payment_methods: "cc,dc" },
      },
      b.nonce,
    );
    check(
      order.order_id === o.gateway &&
        order.payment_session_id &&
        order.order_currency === bill.charge.currency &&
        order.order_amount === bill.charge.amount,
    );
    o.session = order.payment_session_id;
  }
  await q("update orders set gateway=$1 where id=$2", o.gateway, o.id);
  return o;
}
export async function cancelPending(q, o) {
  check(o?.status === "Pending Payment", "Check order status");
  await q("update payments set status='Cancelled' where oid=$1", o.id);
  await history(q, o.id, "Cancelled");
}
export async function settle(q, o, p) {
  check(
    p.order_id === o.gateway &&
      o.data.currency === "USD" &&
      p.currency === charge(o).currency &&
      p.amount === charge(o).amount &&
      p.id,
  );
  if (o.status === "Cancelled" && p.status === "captured") {
    let changed = await q(
      "update payments set pid=$2,status='Refund required',method=$3 where oid=$1 and pid is null returning id",
      o.id,
      p.id,
      p.method,
    );
    if (changed.length)
      await q(
        "insert into outbox(email,name) values($1,$2)",
        env.ADMIN_EMAIL || null,
        "Late payment · refund required #" + o.id,
      );
    return;
  }
  if (o.status !== "Pending Payment") return;
  if (p.status === "failed") {
    const changed = await q(
      "update payments set status='Failed',data=$2 where oid=$1 and (status!='Failed' or data->>'attempt' is distinct from $3) returning id",
      o.id,
      json({ attempt: p.id, reason: p.reason }),
      p.id,
    );
    if (!changed.length) return;
    await q(
      "insert into outbox(email,name) select email,'Payment failed' from users where id=$1",
      o.uid,
    );
    return;
  }
  check(p.status === "captured", "Payment pending");
  await q(
    "update payments set pid=$2,status='Successful',method=$3 where oid=$1",
    o.id,
    p.id,
    p.method,
  );
  for (let l of o.data.lines) {
    let [i] = await q(
      "update inventory set stock=stock-$1 where variant=$2 returning stock",
      l.qty,
      l.variant,
    );
    await q(
      "insert into inventory_movements(variant,qty,reason) values($1,$2,'Sold')",
      l.variant,
      -l.qty,
    );
    if (i.stock <= 3 && env.ADMIN_EMAIL)
      await q(
        "insert into outbox(email,name) values($1,$2)",
        env.ADMIN_EMAIL,
        "Low stock · " + l.name + " · " + i.stock,
      );
    await q(
      "delete from cart_items where cart=(select id from carts where uid=$1) and variant=$2",
      o.uid,
      l.variant,
    );
  }
  await history(q, o.id, "Confirmed");
}
export async function refund(q, o, amount) {
  check(o.data.currency === "USD");
  let [p] = await q("select * from payments where oid=$1", o.id);
  let [{ used, returned }] = await q(
    "select coalesce(sum(amount),0) used, coalesce(sum((data->>'amount')::numeric),0) returned from refunds where oid=$1 and status!='failed'",
    o.id,
  );
  check(
    p.pid && cents(amount) > 0 && cents(used) + cents(amount) <= cents(o.total),
    "Refund exceeds balance",
  );
  const refundAmount = o.data.charge
    ? (cents(
        convert((cents(used) + cents(amount)) / 100, o.data.charge.paise),
      ) -
        cents(returned)) /
      100
    : amount;
  let r = { id: crypto.randomUUID(), status: "processed" };
  if (!demo()) {
    check(o.gateway.startsWith("modo_"));
    const [{ n }] = await q(
      "select count(*) n from refunds where oid=$1",
      o.id,
    );
    const rid = "refund_" + o.id + "_" + n;
    const response = await gateway("orders/" + o.gateway + "/refunds", {
      refund_id: rid,
      refund_amount: refundAmount,
      refund_note: "Store refund",
    });
    check(
      response.refund_id === rid && response.refund_amount === refundAmount,
    );
    r = { id: rid, status: refundStatus(response.refund_status) };
  }
  await q(
    "insert into refunds(oid,rid,amount,status,data) values($1,$2,$3,$4,$5)",
    o.id,
    r.id,
    amount,
    r.status,
    json({ currency: charge(o).currency, amount: refundAmount }),
  );
  await syncRefund(q, o);
}
export async function syncRefund(q, o) {
  let [{ paid }] = await q(
    "select coalesce(sum(amount),0) paid from refunds where oid=$1 and status='processed'",
    o.id,
  );
  if (+paid)
    await q(
      "update payments set status=$2 where oid=$1",
      o.id,
      +paid === +o.total ? "Refunded" : "Partially Refunded",
    );
  await q(
    "insert into outbox(email,name) select email,$2 from users where id=$1",
    o.uid,
    "Refund update #" + o.id + " · USD " + paid + " processed",
  );
}
