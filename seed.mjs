import { database, hash, tx } from "./db.mjs";
import { readFileSync } from "node:fs";
import env from "@next/env";
env.loadEnvConfig(process.cwd(), true);
const db = database();
const sql = readFileSync("migration.sql", "utf8");
if (db.begin) await db.unsafe(sql);
else await db.exec(sql);
await tx(async (q) => {
  if (!(await q("select id from roles")).length) {
    for (let [name, rights] of Object.entries({
      "Super Admin": "all",
      "Product Manager": "products categories brands coupons reviews settings",
      "Order Manager": "orders payments refunds returns shipping",
      "Inventory Manager": "inventory",
      "Support Staff": "customers orders_read returns_read reviews",
    })) {
      let [{ id }] = await q(
        "insert into roles(name) values($1) returning id",
        name,
      );
      for (let p of rights.split(" "))
        await q("insert into permissions(role,name) values($1,$2)", id, p);
    }
    for (let c of [
      "Footwear",
      "Electronics",
      "Bags",
      "Fashion",
      "Beauty",
      "Home & Living",
      "Accessories",
    ])
      await q("insert into categories(name) values($1)", c);
    for (let b of ["Stride", "Sonic", "Muse", "Forma", "Dew"])
      await q("insert into brands(name) values($1)", b);
    for (let [i, [name, c, b, price, original, description]] of [
      [
        "Aero Court Sneakers",
        1,
        1,
        29,
        45,
        "Cushioned low tops with a textured rubber sole.",
      ],
      [
        "Studio Wireless Headphones",
        2,
        2,
        42,
        60,
        "Over-ear cushions and a foldable headband.",
      ],
      [
        "Sienna Shoulder Bag",
        3,
        3,
        23,
        30,
        "A compact daily carry with a zip closure.",
      ],
      [
        "Relaxed Cotton Tee",
        4,
        4,
        10,
        16,
        "Soft cotton jersey with dropped shoulders.",
      ],
      [
        "Glow Face Serum",
        5,
        5,
        12,
        16,
        "Lightweight daily hydration in a 30 ml bottle.",
      ],
      [
        "Dome Table Lamp",
        6,
        4,
        19,
        24,
        "A softly diffused light for your bedside.",
      ],
      [
        "Noir Sunglasses",
        7,
        3,
        16,
        24,
        "Polished black frames with tinted lenses.",
      ],
      [
        "Classic Denim Jacket",
        4,
        4,
        28,
        36,
        "Washed denim with a relaxed fit.",
      ],
    ].entries()) {
      let [{ id }] = await q(
        "insert into products(name,category,brand,sku,price,original,data) values($1,$2,$3,$4,$5,$6,$7) returning id",
        name,
        c,
        b,
        "MO" + i,
        price,
        original,
        JSON.stringify({ description, featured: true, gst: 5, min: 3 }),
      );
      await q(
        "insert into product_images(product,url) values($1,$2)",
        id,
        "/" + i + ".webp",
      );
      for (let size of c === 1
        ? ["UK 7", "UK 8", "UK 9"]
        : c === 4
          ? ["S", "M", "L"]
          : ["Standard"])
        await q(
          "insert into inventory(variant,stock) values($1,12)",
          (
            await q(
              "insert into product_variants(product,name) values($1,$2) returning id",
              id,
              size,
            )
          )[0].id,
        );
    }
    await q(
      "insert into coupons(name,data) values('WELCOME10',$1)",
      JSON.stringify({ percent: 10, min: 50, cap: 10, per: 1 }),
    );
    await q(
      "insert into website_banners(name,data) values('Home',$1)",
      JSON.stringify({
        title: "The Summer Edit",
        subtitle: "Fresh styles, everyday essentials. Up to 50% off.",
        image: "/hero.webp",
        contact: "hello@modo.example",
        about: "Modo curates everyday fashion, home and technology.",
      }),
    );
  }
  // Only migrate unchanged demo prices from the original seed.
  await q(`update products p set price=v.usd, original=v.list_price
    from (values ('MO0',2499,3999,29,45),('MO1',3499,4999,42,60),
      ('MO2',1899,2499,23,30),('MO3',799,1299,10,16),
      ('MO4',999,1299,12,16),('MO5',1599,1999,19,24),
      ('MO6',1299,1999,16,24),('MO7',2299,2999,28,36))
    v(sku,old_price,old_original,usd,list_price)
    where p.sku=v.sku and p.price=v.old_price and p.original=v.old_original`);
  await q(`update coupons set data=data || '{"min":50,"cap":10}'::jsonb
    where name='WELCOME10' and data='{"percent":10,"min":999,"cap":500,"per":1}'::jsonb`);
  let { ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
  if (ADMIN_EMAIL && ADMIN_PASSWORD?.length >= 12)
    await q(
      "with u as (insert into users(email,password,name,verified) values($1,$2,'Administrator',true) on conflict do nothing returning id) insert into user_roles(uid,role) select id,1 from u",
      ADMIN_EMAIL.toLowerCase(),
      await hash(ADMIN_PASSWORD),
    );
}, db);
if (db.begin) await db.end();
else await db.close();
