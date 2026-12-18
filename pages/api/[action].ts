import { MAX_PIECES, limitMessage } from "../../limits.mjs";
import { hash, tx } from "../../db.mjs";
import { contact, addressError } from "../../contact.mjs";
import {
  check,
  json,
  env,
  demo,
  place,
  quote,
  charge,
  inrCharge,
  settle,
  syncRefund,
  verify,
  mode,
  cardPayment,
  checkCardAttempts,
  refundStatus,
  gateway,
  cancelPending,
} from "../../commerce.mjs";
import { ordersSQL, admin } from "../../admin.mjs";
import { randomBytes, createHash } from "node:crypto";
import sharp from "sharp";
export const config = { api: { bodyParser: false } };
const random = () => randomBytes(32).toString("hex"),
  digest = (s) =>
    createHash("sha256")
      .update(s || "")
      .digest("hex");
const rates = new Map();
async function run(q, req, res, action, b, raw) {
  const staff = !!b.staff,
    key = staff ? "staff" : "shop",
    cookie = digest(req.cookies[key]);
  let [u] = await q(
    `select u.id,u.email,u.name,u.data,u.verified,(select json_agg(p.name) from user_roles r join permissions p on p.role=r.role where r.uid=u.id) rights from users u join sessions s on s.uid=u.id where s.token=$1 and s.expires>now() and u.active and s.kind=$2`,
    cookie,
    key,
  );
  let { id, items = [], password, email, token } = b;
  if (action === "webhook") {
    const { order, payment, refund } = b.data || {};
    if (payment && order) {
      const [o] = await q(
        "select * from orders where gateway=$1 for update",
        order.order_id,
      );
      check(
        o &&
          order.order_currency === charge(o).currency &&
          order.order_amount === charge(o).amount,
      );
      const attempt = cardPayment({ ...payment, order_id: order.order_id });
      if (attempt.status !== "pending") await settle(q, o, attempt);
    } else if (refund) {
      const [o] = await q(
        "select o.* from orders o join refunds r on r.oid=o.id where r.rid=$1 and o.gateway=$2 and coalesce((r.data->>'amount')::numeric,r.amount)=$3 for update",
        refund.refund_id,
        refund.order_id,
        refund.refund_amount,
      );
      check(o);
      const changed = await q(
        "update refunds set status=$2 where rid=$1 and status!='processed' and status!=$2 returning id",
        refund.refund_id,
        refundStatus(refund.refund_status),
      );
      if (changed.length) await syncRefund(q, o);
    }
    return {};
  }
  if (action === "catalog") {
    return {
      demo: demo(),
      paymentsUnavailable:
        !demo() && !(env.CASHFREE_APP_ID && env.CASHFREE_SECRET_KEY),
      products:
        await q(`select (select coalesce(sum(l.qty),0) from order_items l join orders o on l.oid=o.id join product_variants pv on pv.id=l.variant where pv.product=p.id and o.status not in ('Pending Payment','Cancelled','Returned')) sold,p.id,p.name,p.price,p.original,p.category,p.sku,p.data-'cost'-'barcode'-'min' data,b.name brand,
(select json_agg(url order by id) from product_images where product=p.id) images,
(select json_agg(json_build_object('id',v.id,'name',v.name) order by v.id) from product_variants v where v.product=p.id) variants,
(select json_agg(json_build_object('name',u.name,'rating',r.rating,'text',r.data->>'text')) from product_reviews r join users u on u.id=r.uid where r.active and r.product=p.id) reviews
from products p join brands b on b.id=p.brand join categories c on c.id=p.category where c.active and p.active order by p.id`),
      categories: await q("select * from categories where active order by id"),
      site: (await q("select data from website_banners order by id"))[0].data,
    };
  }
  if (action === "logout") {
    await q("delete from sessions where token=$1", cookie);
    res.setHeader("Set-Cookie", key + "=; Path=/; HttpOnly; Max-Age=0");
    return {};
  }
  if (action === "me" && !u) return {};
  if (["register", "login", "forgot", "subscribe"].includes(action)) {
    email = email?.trim().toLowerCase();
    if (staff && action === "login" && /^\d{10}$/.test(email)) {
      const matches = await q(
        "select u.email from users u join user_roles r on r.uid=u.id where r.data->>'adminId'=$1 or u.email=$2",
        email,
        email + "@modo.local",
      );
      check(matches.length === 1, "Invalid login");
      email = matches[0].email;
    }
    check(
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length < 255,
      "Check email",
    );
    if (action === "subscribe") {
      await q(
        "insert into newsletter(email) values($1) on conflict do nothing",
        email,
      );
      return {};
    }
    let [a] = await q("select * from users where email=$1 for share", email);
    if (action === "register") {
      check(
        !a && password?.length >= 10 && b.name,
        "Use a new email and at least 10 password characters",
      );
      const details = contact(b);
      check(details, "Select a country and enter a valid mobile number");
      await q(
        "insert into users(email,name,password,data) values($1,$2,$3,$4)",
        email,
        b.name,
        await hash(password),
        json(details),
      );
      return {};
    }
    if (action === "login") {
      check(typeof password === "string", "Invalid login");
      const candidate = await hash(password, a?.password?.split(":")[0]);
      check(a?.active && a.password === candidate, "Invalid login");
      if (staff)
        check(
          a.verified &&
            (await q("select id from user_roles where uid=$1", a.id)).length,
          "Staff access required",
        );
      let t = random();
      await q(
        "insert into sessions(uid,token,kind,expires) values($1,$2,$3,now()+interval '7 days')",
        a.id,
        digest(t),
        key,
      );
      res.setHeader(
        "Set-Cookie",
        key +
          "=" +
          t +
          "; HttpOnly; SameSite=Lax; Path=/; Max-Age=604800" +
          (env.NODE_ENV === "production" ? "; Secure" : ""),
      );
      return {};
    }
    if (a?.active) {
      let t = random(),
        kind = "reset";
      await q(
        "insert into sessions(uid,token,kind,expires) values($1,$2,$3,now()+interval '30 minutes')",
        a.id,
        digest(t),
        kind,
      );
      let link =
        (env.SITE_URL || "http://" + req.headers.host) + "/#" + kind + "/" + t;
      if (!env.RESEND_KEY && env.NODE_ENV !== "production") {
        console.info("Local mail:", link);
        return {};
      }
      check(env.RESEND_KEY && env.SITE_URL, "Email service unavailable");
      await q(
        "insert into outbox(email,name,data) values($1,$2,$3)",
        email,
        "Modo · " + kind,
        json({ link }),
      );
    }
    return {};
  }
  if (["verify", "reset"].includes(action)) {
    let [s] = await q(
      "delete from sessions where token=$1 and kind=$2 and expires>now() returning uid",
      digest(token),
      action,
    );
    check(s, "Invalid or expired link");
    if (action === "reset") {
      check(password?.length >= 10);
      await q(
        "update users set password=$2,verified=true where id=$1",
        s.uid,
        await hash(password),
      );
      await q("delete from sessions where uid=$1", s.uid);
    } else await q("update users set verified=true where id=$1", s.uid);
    return {};
  }
  if (action === "quote") {
    const bill = await quote(q, items);
    if (b.payment && !demo() && env.CASHFREE_APP_ID && env.CASHFREE_SECRET_KEY)
      return { ...bill, charge: await inrCharge(bill.total) };
    return bill;
  }
  check(u, "Please sign in");
  if (staff) {
    check(u.rights, "Staff access required");
    if (action === "upload") {
      check(
        u.rights.some((x) => ["all", "products", "settings"].includes(x)) &&
          env.SUPABASE_URL,
        "Configure storage or use an image URL",
      );
      let buf = await sharp(Buffer.from(b.file, "base64"), {
        limitInputPixels: 24000000,
      })
        .resize(1600, 1600, { fit: "inside", withoutEnlargement: true })
        .webp()
        .toBuffer();
      let path = "products/" + random() + ".webp",
        base = env.SUPABASE_URL + "/storage/v1/object/";
      check(
        (
          await fetch(base + path, {
            method: "POST",
            headers: {
              Authorization: "Bearer " + env.SUPABASE_SERVICE_ROLE_KEY,
              "Content-Type": "image/webp",
            },
            body: buf,
          })
        ).ok,
        "Upload failed",
      );
      return { url: base + "public/" + path };
    }
    check(["dashboard", "save", "delete"].includes(action));
    return admin(q, u, { ...b, action });
  }
  let uid = u.id;
  if (action === "me")
    return {
      user: u,
      orders: await q(ordersSQL + " where o.uid=$1 order by o.id desc", uid),
      addresses: await q(
        "select * from addresses where uid=$1 order by id desc",
        uid,
      ),
      items: await q(
        "select qty,variant from cart_items join carts on carts.id=cart where uid=$1",
        uid,
      ),
      wishlist: (
        await q(
          "select product from wishlist_items join wishlists on wishlists.id=wishlist where uid=$1",
          uid,
        )
      ).map((x) => x.product),
    };
  if (action === "cart") {
    check(items.length <= 60);
    let [{ id: c }] = await q(
      "insert into carts(uid) values($1) on conflict(uid) do update set uid=$1 returning id",
      uid,
    );
    check(items.every((l) => Number.isInteger(l.qty) && l.qty > 0));
    const incoming = items.reduce((sum, l) => sum + l.qty, 0);
    if (incoming > MAX_PIECES) {
      const [previous] = await q(
        "select coalesce(sum(qty),0) as pieces from cart_items where cart=$1",
        c,
      );
      check(!b.merge && incoming < Number(previous.pieces), limitMessage);
    }
    if (!b.merge) await q("delete from cart_items where cart=$1", c);
    for (let l of items)
      await q(
        "insert into cart_items(cart,variant,qty) values($1,$2,$3) on conflict(cart,variant) do update set qty=least(99,cart_items.qty+excluded.qty)",
        c,
        l.variant,
        l.qty,
      );
    let [{ id: w }] = await q(
      "insert into wishlists(uid) values($1) on conflict(uid) do update set uid=$1 returning id",
      uid,
    );
    if (!b.merge) await q("delete from wishlist_items where wishlist=$1", w);
    for (let p of b.wishlist)
      await q(
        "insert into wishlist_items(wishlist,product) values($1,$2) on conflict do nothing",
        w,
        p,
      );
  } else if (action === "profile" || action === "password") {
    if (action === "profile") {
      check(typeof b.name === "string" && b.name.trim(), "Enter your name");
      const details = contact(b);
      check(details, "Select a country and enter a valid mobile number");
      await q(
        "update users set name=$2,data=$3 where id=$1",
        uid,
        b.name,
        json(details),
      );
    }
    if (password || action === "password") {
      check(
        typeof password === "string" && typeof b.current === "string",
        "Enter both passwords",
      );
      let [a] = await q("select password from users where id=$1", uid);
      check(
        password.length >= 10 &&
          a.password === (await hash(b.current, a.password.split(":")[0])),
        "Check passwords",
      );
      await q(
        "update users set password=$2 where id=$1",
        uid,
        await hash(password),
      );
      await q("delete from sessions where uid=$1 and token<>$2", uid, cookie);
    }
  } else if (action === "address") {
    if (b.address || !id) {
      const error = addressError(b.address);
      check(!error, error);
    }
    if (id && b.address)
      check(
        (
          await q(
            "update addresses set data=$3,updated=now() where id=$1 and uid=$2 returning id",
            id,
            uid,
            json(b.address),
          )
        ).length,
        "Address unavailable",
      );
    else if (id)
      await q("delete from addresses where id=$1 and uid=$2", id, uid);
    else
      await q(
        "insert into addresses(uid,data) values($1,$2)",
        uid,
        json(b.address),
      );
  } else if (action === "review") {
    await q(
      "insert into product_reviews(uid,product,rating,data) values($1,$2,$3,$4) on conflict(uid,product) do update set rating=$3,data=$4",
      uid,
      id,
      b.rating,
      json({ text: b.text }),
    );
  } else if (action === "return") {
    check(
      (
        await q(
          "insert into return_requests(oid,status,data) select id,'Requested',$3 from orders where id=$1 and uid=$2 and status='Delivered' returning id",
          id,
          uid,
          json({ reason: b.reason }),
        )
      ).length,
    );
    if (env.ADMIN_EMAIL)
      await q(
        "insert into outbox(email,name) values($1,$2)",
        env.ADMIN_EMAIL,
        "Return requested #" + id,
      );
  } else if (action === "place" || action === "resume") {
    let o =
      action === "place"
        ? await place(q, uid, b)
        : (
            await q(
              "select * from orders where id=$1 and uid=$2 for update",
              id,
              uid,
            )
          )[0];
    check(
      o?.status === "Pending Payment" && o.data.currency === "USD",
      "Check order history",
    );
    if (!demo() && !o.session) {
      const state = await checkCardAttempts(q, o);
      if (state !== "open") return { id: o.id, state };
      const remote = await gateway("orders/" + o.gateway);
      check(
        remote.order_status === "ACTIVE" &&
          remote.order_id === o.gateway &&
          remote.order_currency === charge(o).currency &&
          remote.order_amount === charge(o).amount &&
          remote.payment_session_id,
        "Checkout is no longer active. Check your order status.",
      );
      o.session = remote.payment_session_id;
    }
    return {
      id: o.id,
      mode: mode(),
      session: demo() ? null : o.session,
      currency: charge(o).currency,
      order_id: o.gateway,
      amount: charge(o).amount,
    };
  } else if (action === "cancel") {
    let [o] = await q(
      "select * from orders where uid=$1 and id=$2 for update",
      uid,
      id,
    );
    await cancelPending(q, o);
  } else if (action === "pay") {
    let [o] = await q(
      "select * from orders where uid=$1 and id=$2 for update",
      uid,
      id,
    );
    check(o);
    if (demo() && o.gateway === "demo_" + id)
      await settle(q, o, {
        id: "test_" + id,
        status: b.fail ? "failed" : "captured",
        order_id: o.gateway,
        currency: "USD",
        amount: +o.total,
        method: "Simulation",
      });
    else {
      await checkCardAttempts(q, o);
    }
  } else check(false);
  return {};
}
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  try {
    let action = req.query.action;
    check(req.method === "POST");
    if (action !== "webhook") {
      check(
        req.headers.origin ===
          (env.SITE_URL?.replace(/\/$/, "") ||
            (env.NODE_ENV === "production" || env.VERCEL
              ? "https://"
              : "http://") + req.headers.host) &&
          req.headers["content-type"] === "application/json",
        "Origin rejected",
      );
      let key = req.socket.remoteAddress + action,
        count = rates.get(key);
      if (!count || count.until < Date.now())
        rates.set(key, (count = { until: Date.now() + 60000, n: 0 }));
      check(
        ++count.n <
          (["login", "register", "forgot"].includes(action) ? 16 : 500),
        "Try again later",
      );
    }
    let chunks = [],
      n = 0;
    for await (let c of req) {
      n += c.length;
      check(n < (action === "upload" ? 4200000 : 100000));
      chunks.push(c);
    }
    let raw = Buffer.concat(chunks);
    if (action === "webhook") verify(raw, req.headers);
    if ((env.NODE_ENV === "production" || env.VERCEL) && !env.DATABASE_URL) {
      if (action === "catalog") return res.json(require("../../preview.json"));
      const reviewer = "testcashfreelogin@gmail.com";
      const enabled = Date.now() < Date.parse("2027-01-17T00:00:00Z");
      const authorized = (token: string) =>
        enabled &&
        digest(token) ===
          "81a122bc0081d9ba97865682f8e58303c4efb77a1ea75c61994c6add917bc3b1";
      if (action === "login") {
        const { email, password, staff } = JSON.parse(raw.toString());
        check(
          !staff &&
            email?.trim().toLowerCase() === reviewer &&
            typeof password === "string" &&
            password.length <= 128,
          "Invalid reviewer login",
        );
        const token = await hash(password, "modo-review-20261217");
        check(authorized(token), "Invalid or expired reviewer login");
        res.setHeader(
          "Set-Cookie",
          "__Host-review=" +
            token +
            "; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=3600",
        );
        return res.json({ review: true });
      }
      if (action === "logout") {
        res.setHeader(
          "Set-Cookie",
          "__Host-review=; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=0",
        );
        return res.json({});
      }
      if (action === "me")
        return res.json(
          authorized(req.cookies["__Host-review"])
            ? {
                user: { name: "", email: reviewer, review: true, data: {} },
                addresses: [],
                orders: [],
              }
            : {},
        );
      if (action === "quote") {
        const { products } = require("../../preview.json");
        const rows = products.flatMap((p) =>
          p.variants.map((v) => ({
            variant: v.id,
            price: p.price,

            gst: p.data.gst,
          })),
        );
        return res.json(
          await quote(
            async (_, id) => rows.filter((row) => row.variant === id),
            JSON.parse(raw.toString()).items,
          ),
        );
      }
      check(false, "Store preview · accounts and checkout are unavailable");
    }
    let result = await tx((q) =>
      run(q, req, res, action, JSON.parse(raw.toString()), raw),
    );
    res.json(result);
  } catch (e) {
    if (!e.safe) console.error(e.code || e.message);
    res.status(400).json({
      error: e.safe
        ? e.message
        : "Unable to complete request. Check fields or linked records.",
    });
  }
}
