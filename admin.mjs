import { check, json, history, refund, cancelPending } from "./commerce.mjs";
export const ordersSQL = `select o.*,p.status payment,p.method,p.pid,u.email,(select json_agg(h order by h.id) from order_status_history h where h.oid=o.id) timeline,(select data from shipments where oid=o.id) shipment,(select status from return_requests where oid=o.id) request,(select json_agg(r) from refunds r where r.oid=o.id) refunds from orders o join users u on u.id=o.uid join payments p on p.oid=o.id`;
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
      inventory:
        "select i.*,p.name,v.name size,p.data->>'min' minimum from inventory i join product_variants v on v.id=i.variant join products p on p.id=v.product",
      movements: "select * from inventory_movements",
      orders: ordersSQL,
      customers: "select id,email,name,active,verified,created,data from users",
      coupons: "select * from coupons",
      reviews: "select * from product_reviews",
      settings: "select * from website_banners",
      staff: "select * from user_roles",
      roles: "select * from roles",
      permissions: "select * from permissions",
      audit: "select * from audit_logs",
      newsletter: "select * from newsletter",
    })) {
      if (
        can(name) ||
        can(name + "_read") ||
        (name === "movements" && can("inventory"))
      )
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
  if (action === "delete") {
    check(
      [
        "products",
        "categories",
        "brands",
        "coupons",
        "reviews",
        "staff",
      ].includes(k),
    );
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
        (k === "staff"
          ? "user_roles"
          : k === "reviews"
            ? "product_reviews"
            : k) +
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
      ...meta
    } = d;
    check(
      name &&
        sku &&
        +price > 0 &&
        +original >= +price &&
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
        "with v as (insert into product_variants(product,name) values($1,$2) on conflict do nothing returning id) insert into inventory(variant,stock) select id,$3 from v",
        p.id,
        size.trim(),
        stock || 0,
      );
  } else if (k === "inventory") {
    let [row] = await q(
      "update inventory set stock=stock+$2 where id=$1 and stock+$2>=coalesce((select sum(qty) from order_items join orders on orders.id=oid where variant=inventory.variant and status='Pending Payment'),0) returning variant",
      id,
      d.qty,
    );
    check(row, "Stock reserved or unavailable");
    await q(
      "insert into inventory_movements(variant,qty,reason) values($1,$2,$3)",
      row.variant,
      d.qty,
      d.reason,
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
        if (["Returned", "Cancelled"].includes(d.status))
          for (let l of o.data.lines) {
            await q(
              "update inventory set stock=stock+$1 where variant=$2",
              l.qty,
              l.variant,
            );
            await q(
              "insert into inventory_movements(variant,qty,reason) values($1,$2,$3)",
              l.variant,
              l.qty,
              d.status,
            );
          }
        await history(q, id, d.status);
      }
    }
  } else if (k === "customers" || k === "reviews") {
    if (k === "customers")
      check(
        !(await q("select id from user_roles where uid=$1", id)).length,
        "Remove staff role first",
      );
    await q(
      "update " +
        (k === "customers" ? "users" : "product_reviews") +
        " set active=$2 where id=$1",
      id,
      !!d.active,
    );
  } else if (k === "staff") {
    await q(
      "insert into user_roles(uid,role) values($1,$2) on conflict(uid) do update set role=$2",
      d.uid,
      d.role,
    );
  } else if (k === "settings") {
    await q("update website_banners set data=$2 where id=$1", id, json(d));
  } else if (k === "brands") {
    if (id) await q("update brands set name=$2 where id=$1", id, d.name);
    else await q("insert into brands(name) values($1)", d.name);
  } else {
    check(["categories", "coupons"].includes(k) && d.name);
    let { name, active, parent, ...data } = d;
    if (k === "coupons") name = name.toUpperCase();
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
