import {
  cents,
  check,
  json,
  history,
  refund,
  cancelPending,
} from "./commerce.mjs";
export const ordersSQL = `select o.*,p.status payment,p.data->>'reason' as payment_reason,p.data->>'processing' as processing,p.method,p.pid,coalesce(u.email,o.data->'address'->>'email','Deleted customer') email,(select json_agg(h order by h.id) from order_status_history h where h.oid=o.id) timeline,(select data from shipments where oid=o.id) shipment,(select status from return_requests where oid=o.id) request,(select json_agg(r) from refunds r where r.oid=o.id) refunds from orders o left join users u on u.id=o.uid join payments p on p.oid=o.id`;
export async function admin(q, user, b) {
  let rights = user.rights,
    all = rights.includes("all"),
    can = (k) => all || rights.includes(k);
  let { section: k, id, fields: d = {}, action } = b;
  if (action === "dashboard") {
    let result = { rights };
    for (let [name, sql] of Object.entries({
      products: `select p.*, (select string_agg(url,',' order by id) from product_images where product=p.id) images,(select string_agg(name,',' order by id) from product_variants where product=p.id) variants from products p`,
      categories: "select * from categories",
      brands: "select * from brands",
      orders: ordersSQL,
      customers:
        "select id,email,name,active,verified,created,data from users where not exists(select 1 from user_roles where uid=users.id)",
      reviews: "select * from product_reviews",
      settings: "select * from website_banners",
      audit: "select * from audit_logs",
    })) {
      if (can(name) || can(name + "_read"))
        result[name] = await q(sql + " order by 1 desc");
    }
    return result;
  }
  check(can(k), "Access denied");
  await q(
    "insert into audit_logs(uid,name,data) values($1,$2,$3)",
    user.id,
    k,
    json({ id, action, fields: d }),
  );
  if (k === "customers") {
    const [customer] = await q(
      "select email from users where id=$1 and not exists(select 1 from user_roles where uid=$1) for update",
      id,
    );
    check(customer, "Customer unavailable");
    if (action === "save") {
      check(typeof d.active === "boolean");
      await q("update users set active=$2 where id=$1", id, d.active);
      if (!d.active) await q("delete from sessions where uid=$1", id);
      return {};
    }
    check(
      action === "delete" && d.confirmDelete === true,
      "Confirm customer deletion",
    );
    await q("delete from sessions where uid=$1", id);
    await q("delete from addresses where uid=$1", id);
    await q(
      "delete from cart_items where cart in (select id from carts where uid=$1)",
      id,
    );
    await q("delete from carts where uid=$1", id);
    await q(
      "delete from wishlist_items where wishlist in (select id from wishlists where uid=$1)",
      id,
    );
    await q("delete from wishlists where uid=$1", id);
    await q("delete from product_reviews where uid=$1", id);
    await q("delete from newsletter where email=$1", customer.email);
    await q(
      "delete from outbox where email=$1 and name='Modo · reset'",
      customer.email,
    );
    await q("update coupon_usage set uid=null where uid=$1", id);
    await q("update audit_logs set uid=null where uid=$1", id);
    await q("update orders set uid=null where uid=$1", id);
    await q("delete from users where id=$1", id);
    return {};
  }
  if (action === "delete") {
    check(["products", "categories", "brands", "reviews"].includes(k));
    if (k === "products") {
      await q("delete from product_images where product=$1", id);
      await q(
        "delete from inventory where variant in(select id from product_variants where product=$1)",
        id,
      );
      await q("delete from product_variants where product=$1", id);
    }
    await q(
      "delete from " +
        (k === "reviews" ? "product_reviews" : k) +
        " where id=$1",
      id,
    );
    return {};
  }
  if (k === "products") {
    let {
      name,
      price,
      original,
      brand,
      category,
      active,
      sku,
      images,
      variants,
      stock,
      min,
      ...meta
    } = d;
    check(
      name &&
        sku &&
        cents(price) > 0 &&
        cents(original) >= cents(price) &&
        +meta.gst >= 0 &&
        +meta.gst <= 100 &&
        images &&
        variants,
    );
    let [p] = await q(
      `insert into products(id,name,price,original,brand,category,active,sku,data) values(coalesce($1,nextval('products_id_seq')),$2,$3,$4,$5,$6,$7,$8,$9) on conflict(id) do update set name=$2,price=$3,original=$4,brand=$5,category=$6,active=$7,sku=$8,data=$9 returning id`,
      id || null,
      name,
      price,
      original,
      brand,
      category,
      !!active,
      sku,
      json(meta),
    );
    await q("delete from product_images where product=$1", p.id);
    for (let url of images.split(",")) {
      check(/^https:\/\/|^\/[\w.-]+$/.test(url.trim()));
      await q(
        "insert into product_images(product,url) values($1,$2)",
        p.id,
        url.trim(),
      );
    }
    for (let size of variants.split(","))
      await q(
        "insert into product_variants(product,name) values($1,$2) on conflict do nothing",
        p.id,
        size.trim(),
      );
  } else if (k === "orders") {
    let [o] = await q("select * from orders where id=$1 for update", id);
    if (o.status === "Pending Payment" && d.status === "Cancelled")
      await cancelPending(q, o);
    else if (d.amount) {
      check(can("refunds"));
      await refund(q, o, +d.amount);
    } else {
      if (d.tracking)
        await q(
          "insert into shipments(oid,data) values($1,$2) on conflict(oid) do update set data=$2",
          id,
          json(d),
        );
      if (d.status !== o.status) {
        let path = [
          "Confirmed",
          "Processing",
          "Packed",
          "Shipped",
          "Out for Delivery",
          "Delivered",
          "Returned",
        ];
        check(
          path.includes(o.status) &&
            (path[path.indexOf(o.status) + 1] === d.status ||
              (d.status === "Cancelled" && path.indexOf(o.status) < 3)),
          "Invalid status transition",
        );
        if (d.status === "Returned")
          check(
            (
              await q(
                "update return_requests set status='Approved' where oid=$1 returning id",
                id,
              )
            ).length,
          );
        await history(q, id, d.status);
      }
    }
  } else if (k === "reviews") {
    await q("update product_reviews set active=$2 where id=$1", id, !!d.active);
  } else if (k === "settings") {
    await q("update website_banners set data=$2 where id=$1", id, json(d));
  } else if (k === "brands") {
    if (id) await q("update brands set name=$2 where id=$1", id, d.name);
    else await q("insert into brands(name) values($1)", d.name);
  } else {
    check(k === "categories" && d.name);
    let { name, active, parent, ...data } = d;
    let [row] = await q(
      `insert into ${k}(id,name,active,data) values(coalesce($1,nextval('${k}_id_seq')),$2,$3,$4) on conflict(id) do update set name=$2,active=$3,data=$4 returning id`,
      id || null,
      name,
      !!active,
      json(data),
    );
    if (k === "categories")
      await q(
        "update categories set parent=$2 where id=$1",
        row.id,
        parent || null,
      );
  }
  return {};
}
