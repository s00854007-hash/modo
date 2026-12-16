import { createHmac, timingSafeEqual } from "node:crypto";
export const json = JSON.stringify;
export function check(x, msg = "Invalid request") {
  if (!x) throw Object.assign(Error(msg), { safe: true });
}
export function verify(secret, raw, sig) {
  check(
    secret &&
      typeof sig === "string" &&
      /^[a-f0-9]{64}$/.test(sig) &&
      timingSafeEqual(
        createHmac("sha256", secret).update(raw).digest(),
        Buffer.from(sig, "hex"),
      ),
    "Signature rejected",
  );
}
export const env = process.env;
export const demo = () => env.NODE_ENV !== "production" && !env.RAZORPAY_KEY_ID;
export async function gateway(path, body) {
  let r = await fetch("https://api.razorpay.com/v1/" + path, {
    headers: {
      Authorization:
        "Basic " +
        Buffer.from(
          env.RAZORPAY_KEY_ID + ":" + env.RAZORPAY_KEY_SECRET,
        ).toString("base64"),
      "Content-Type": "application/json",
    },
    method: body ? "POST" : "GET",
    body: json(body),
    signal: AbortSignal.timeout(12000),
  });
  check(r.ok, "Gateway unavailable. Check order status before retrying.");
  return r.json();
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
export async function quote(q, uid, items, code) {
  check(
    Array.isArray(items) && items.length && items.length <= 60,
    "Your bag is empty",
  );
  let lines = [],
    subtotal = 0,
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
    subtotal += p.price * qty;
  }
  let discount = 0,
    coupon = null;
  if (code) {
    let [c] = await q(
      "select * from coupons where active and name=$1 for update",
      code.trim().toUpperCase(),
    );
    check(c, "Unknown coupon");
    let d = c.data,
      now = Date.now();
    let [n] = await q(
      "select count(*) used,count(*) filter(where uid=$2) mine from coupon_usage where coupon=$1",
      c.id,
      uid,
    );
    check(
      subtotal >= Number(d.min || 0) &&
        (!d.start || Date.parse(d.start) <= now) &&
        (!d.end || Date.parse(d.end) + 86400000 > now) &&
        (!d.limit || n.used * 1 < +d.limit) &&
        (!d.per || n.mine * 1 < +d.per),
      "Coupon conditions not met",
    );
    discount = Math.min(
      subtotal - 1,
      Number(d.cap || subtotal),
      Math.round(+d.fixed || (subtotal * d.percent) / 100),
    );
    coupon = c.id;
  }
  let shipping = subtotal >= 50 ? 0 : 5,
    total = subtotal - discount + shipping;
  check(Number.isSafeInteger(total) && total > 0 && discount >= 0);
  let gst =
    Math.round(
      ((lines.reduce(
        (a, l) => a + (l.price * l.qty * (+l.gst || 0)) / (100 + (+l.gst || 0)),
        0,
      ) *
        (subtotal - discount)) /
        subtotal) *
        100,
    ) / 100;
  return { currency:"USD", subtotal, discount, shipping, gst, total, lines, coupon };
}
export async function place(q, uid, b) {
  await q("select id from users where id=$1 for update", uid);
  let [old] = await q(
    "select * from orders where nonce=$1 and uid=$2",
    b.nonce,
    uid,
  );
  if (old) return old;
  let a = b.address;
  check(
    a &&
      ["name", "house", "street", "city", "state", "country"].every(
        (k) => typeof a[k] === "string" && a[k].trim(),
      ) &&
      /^\d{6}$/.test(a.pin) &&
      /^\d{10}$/.test(a.phone),
    "Check delivery details",
  );
  let bill = await quote(q, uid, b.items, b.code);
  check(b.total === bill.total, "Total changed. Review your bag.");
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
  if (bill.coupon)
    await q(
      "insert into coupon_usage(coupon,oid,uid) values($1,$2,$3)",
      bill.coupon,
      o.id,
      uid,
    );
  await q("insert into payments(oid) values($1)", o.id);
  await history(q, o.id, o.status);
  o.gateway = demo()
    ? "demo_" + o.id
    : (
        await gateway("orders", {
          amount: o.total * 100,
          currency: "USD",
          receipt: String(o.id),
        })
      ).id;
  await q("update orders set gateway=$1 where id=$2", o.gateway, o.id);
  return o;
}
export async function cancelPending(q, o) {
  check(o?.status === "Pending Payment", "Check order status");
  await q("update payments set status='Cancelled' where oid=$1", o.id);
  await q("delete from coupon_usage where oid=$1", o.id);
  await history(q, o.id, "Cancelled");
}
export async function settle(q, o, p) {
  check(
    p.order_id === o.gateway &&
      o.data.currency === "USD" && p.currency === "USD" &&
      p.amount === o.total * 100 &&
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
    await q(
      "update payments set status='Failed',data=$2 where oid=$1",
      o.id,
      json({ attempt: p.id }),
    );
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
  let [{ used }] = await q(
    "select coalesce(sum(amount),0) used from refunds where oid=$1 and status!='failed'",
    o.id,
  );
  check(
    p.pid &&
      Number.isInteger(amount) &&
      amount > 0 &&
      +used + amount <= o.total,
    "Refund exceeds balance",
  );
  let r = demo()
    ? { id: crypto.randomUUID(), status: "processed" }
    : await gateway("payments/" + p.pid + "/refund", { amount: amount * 100 });
  await q(
    "insert into refunds(oid,rid,amount,status) values($1,$2,$3,$4)",
    o.id,
    r.id,
    amount,
    r.status,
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
      +paid === o.total ? "Refunded" : "Partially Refunded",
    );
  await q(
    "insert into outbox(email,name) select email,$2 from users where id=$1",
    o.uid,
    "Refund update #" + o.id + " · USD " + paid + " processed",
  );
}
