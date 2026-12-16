import { useState, useEffect } from "react";
import { api, Button, Receipt, Fields, values, money } from "../components/ui";
import { Bell, Download } from "lucide-react";
const forms: any = {
  products:
    "name sku barcode description category brand cost price original gst min variants stock attributes images seo featured active",
  categories: "name parent description image active",
  brands: "name",
  inventory: "qty reason",
  customers: "active",
  reviews: "active",
  orders: "status courier tracking amount",
  coupons: "name percent fixed min cap start end limit per active",
  staff: "uid role",
  settings:
    "title subtitle image contact social about terms privacy returns shipping",
};
const create = ["products", "categories", "brands", "coupons", "staff"];
const labels: any = {
  stock: "Opening stock per new variant",
  variants: "Variants · comma separated, additions only",
  images: "Image URLs · comma separated",
  min: "Minimum",
  price:"Selling price (USD)", original:"Original price (USD)", cost:"Cost (USD)", amount: "Refund USD · leave empty to change status",
  qty: "Adjustment (+ or −)",
  per: "Uses per customer",
  limit: "Total uses",
  uid: "Customer ID",
};
const paid = (o: any) =>
  o.pid
    ? o.total -
      (o.refunds || []).reduce(
        (a: number, r: any) => a + (r.status === "processed" ? r.amount : 0),
        0,
      )
    : 0;
export default function Admin() {
  let [data, D] = useState<any>(),
    [section, S] = useState("dashboard"),
    [edit, E] = useState<any>(),
    [term, T] = useState(""),
    [start, A] = useState(""),
    [end, Z] = useState(""),
    [page, P] = useState(0),
    [notice, N] = useState(""),
    [busy, B] = useState(false),
    [period, H] = useState("Daily");
  async function call(a: string, b: any = {}) {
    return api(a, { ...b, staff: true });
  }
  async function run(f: () => any) {
    B(true);
    try {
      await f();
    } catch (e: any) {
      N(e.message);
    } finally {
      B(false);
    }
  }
  async function refresh() {
    D(await call("dashboard"));
  }
  useEffect(() => {
    refresh().catch(() => D(false));
  }, []);
  useEffect(() => {
    if (!data) return;
    let t = setInterval(() => refresh().catch(() => D(false)), 30000);
    return () => clearInterval(t);
  }, [!!data]);
  useEffect(() => {
    let t = setTimeout(() => N(""), 4000);
    return () => clearTimeout(t);
  }, [notice]);
  let toast = (notice || busy) && (
    <div className="toast">{busy ? "Working…" : notice}</div>
  );
  if (!data)
    return (
      <form
        className="panel narrow"
        onSubmit={(e) => {
          let v = values(e);
          run(async () => {
            await call("login", v);
            await refresh();
          });
        }}
      >
        <h2>modo / Staff sign in</h2>
        <Fields names="email password" />
        <Button>Sign in</Button>
        {toast}
      </form>
    );
  let rights = data.rights,
    can = (k: string) => rights.includes("all") || rights.includes(k);
  let filter = (r: any) =>
    (!start || r.created.slice(0, 10) >= start) &&
    (!end || r.created.slice(0, 10) <= end);
  let orders: any[] = data.orders?.filter(filter) || [],
    sales = orders.filter((o) => o.pid),
    inventory = data.inventory || [],
    low = inventory.filter((x: any) => x.stock <= +(x.minimum || 0));
  let performance: any = {},
    cats: any = {},
    time: any = {};
  for (let o of orders) {
    let date = new Date(o.created),
      day = o.created.slice(0, 10);
    date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
    let k =
      period === "Weekly"
        ? date.toISOString().slice(0, 10)
        : day.slice(0, period === "Yearly" ? 4 : period === "Monthly" ? 7 : 10);
    time[k] ??= { date: k, revenue: 0, orders: 0 };
    time[k].orders++;
    time[k].revenue += paid(o);
    if (o.pid)
      for (let l of o.data.lines) {
        let p = (performance[l.variant] ??= {
          name: l.name,
          size: l.size,
          units: 0,
          gross: 0,
        });
        p.units += l.qty;
        p.gross += l.qty * l.price;
        let c = (cats[l.category] ??= {
          category:
            data.categories?.find((r: any) => r.id === l.category)?.name ||
            l.category,
          gross: 0,
        });
        c.gross += l.price * l.qty;
      }
  }
  let stats: any = {};
  if (data.orders)
    stats = {
      "Net revenue": money(orders.reduce((a, o) => a + paid(o), 0)),
      "Gross sales": money(sales.reduce((a, o) => a + o.total, 0)),
      Orders: orders.length,
      Pending: orders.filter((o) => o.status === "Pending Payment").length,
      Delivered: orders.filter((o) => o.status === "Delivered").length,
      Cancelled: orders.filter((o) => o.status === "Cancelled").length,
      "Payment success":
        (orders.length ? Math.round((100 * sales.length) / orders.length) : 0) +
        "%",
    };
  if (data.products) stats.Products = data.products.length;
  if (data.customers) stats.Customers = data.customers.length;
  if (data.inventory) stats["Low stock"] = low.length;
  let tables: any = { ...data };
  delete tables.rights;
  if (data.inventory) tables.alerts = low;
  if (data.orders)
    Object.assign(tables, {
      orders,
      payments: orders.map(
        ({ id, email, pid, payment, method, total, created }) => ({
          id,
          email,
          pid,
          payment,
          method,
          total,
          created,
        }),
      ),
      refunds: orders.flatMap((o) => o.refunds || []),
      returns: orders.filter((o) => o.request),
      shipping: orders.filter((o) => o.shipment),
      reports: Object.values(time),
      performance: Object.values(performance),
      categories_sales: Object.values(cats),
      GST: sales.map((o) => ({
        id: o.id,
        date: o.created,
        gst: o.data.gst,
        total: o.total,
      })),
    });
  if (data.customers)
    tables.customers = data.customers.map((u: any) => ({
      ...u,
      spend: data.orders
        .filter((o: any) => o.uid === u.id)
        .reduce((a: number, o: any) => a + paid(o), 0),
    }));
  let rows = (tables[section] || []).filter(
    (r: any) =>
      (!r.created || filter(r)) &&
      JSON.stringify(r).toLowerCase().includes(term.toLowerCase()),
  );
  let keys = Object.keys(rows[0] || {}),
    fmt = (v: any) =>
      typeof v === "object" ? JSON.stringify(v) : String(v ?? "");
  function select(k: string) {
    S(k);
    T("");
    P(0);
    E(null);
  }
  async function download(excel: boolean) {
    let matrix = [
      keys,
      ...rows.map((r: any) =>
        keys.map((k) => fmt(r[k]).replace(/^[=+@\-\t\r]/, "'$&")),
      ),
    ];
    let blob;
    if (excel) {
      let { Workbook } = await import("exceljs");
      let book = new Workbook();
      book.addWorksheet(section).addRows(matrix);
      blob = new Blob([await book.xlsx.writeBuffer()]);
    } else
      blob = new Blob([
        matrix
          .map((r) =>
            r.map((v: string) => '"' + v.replaceAll('"', '""') + '"').join(","),
          )
          .join("\r\n"),
      ]);
    let a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = section + (excel ? ".xlsx" : ".csv");
    a.click();
    URL.revokeObjectURL(a.href);
  }
  let k = ["returns", "shipping"].includes(section) ? "orders" : section;
  function mutate(action: string) {
    if (!confirm("Confirm " + action + "?")) return;
    run(async () => {
      let fields = Object.fromEntries(
        forms[k].split(" ").map((f: string) => [f, edit[f] ?? ""]),
      );
      await call(action, { section: k, id: edit.id, fields });
      await refresh();
      E(null);
      N("Saved");
    });
  }
  function chart(
    title: string,
    list: any[],
    field: string,
    label: string,
    dest: string,
  ) {
    let max = Math.max(1, ...list.map((x) => x[field]));
    return (
      <section className="panel mt-5">
        <h3>{title}</h3>
        {!list.length && "No data in this period"}
        {list.slice(0, 10).map((x, i) => (
          <button
            key={i}
            className="row w-full my-3"
            onClick={() => {
              select(dest);
              T(String(x[label]));
            }}
          >
            <span className="w-36 text-left">{x[label]}</span>
            <span className="flex-1">
              <i
                className="block rounded bg-blue-500 h-3"
                style={{ width: (x[field] / max) * 100 + "%" }}
              />
            </span>
            {x[field]}
          </button>
        ))}
      </section>
    );
  }
  return (
    <div className="admin">
      <aside>
        <h3>modo / Admin</h3>
        {["dashboard", ...Object.keys(tables)].map((x) => (
          <button
            className={x === section ? "selected" : ""}
            key={x}
            onClick={() => select(x)}
          >
            {x.replace("_", " ")}
          </button>
        ))}
      </aside>
      <main>
        <div className="row">
          <h2 className="capitalize">{section}</h2>
          <button
            className="flex"
            onClick={() =>
              select(
                data.inventory
                  ? "alerts"
                  : data.orders
                    ? "returns"
                    : "dashboard",
              )
            }
          >
            <Bell />
            {low.length +
              orders.filter((o) => o.request === "Requested").length}
          </button>
          <button
            onClick={() =>
              run(async () => {
                await call("logout");
                D(false);
                select("dashboard");
              })
            }
          >
            Sign out
          </button>
        </div>
        <div className="filters">
          {[A, Z].map((f, i) => (
            <input
              key={i}
              type="date"
              value={i ? end : start}
              onChange={(e) => {
                f(e.target.value);
                P(0);
              }}
            />
          ))}
          <select value={period} onChange={(e) => H(e.target.value)}>
            {["Daily", "Weekly", "Monthly", "Yearly"].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
          <button onClick={() => window.print()}>Print PDF</button>
        </div>
        {section === "dashboard" ? (
          <>
            <div className="grid sm:grid-cols-3 gap-4">
              {Object.entries(stats).map(([name, v]) => (
                <div className="panel" key={name}>
                  {name}
                  <h2>{String(v)}</h2>
                </div>
              ))}
            </div>
            {data.orders && (
              <>
                {chart(
                  period + " revenue (USD)",
                  Object.values(time),
                  "revenue",
                  "date",
                  "reports",
                )}
                {chart(
                  "Order trends",
                  Object.values(time),
                  "orders",
                  "date",
                  "reports",
                )}
                {chart(
                  "Top products",
                  Object.values(performance).sort(
                    (a: any, b: any) => b.units - a.units,
                  ),
                  "units",
                  "name",
                  "performance",
                )}
                {chart(
                  "Category sales (USD)",
                  Object.values(cats),
                  "gross",
                  "category",
                  "categories_sales",
                )}
              </>
            )}
          </>
        ) : (
          <>
            <div className="filters">
              <input
                placeholder="Search records"
                value={term}
                onChange={(e) => {
                  T(e.target.value);
                  P(0);
                }}
              />
              <button onClick={() => run(() => download(false))}>CSV</button>
              <button onClick={() => run(() => download(true))}>Excel</button>
              {create.includes(section) && (
                <Button
                  onClick={() =>
                    E({ active: true, gst: 0, variants: "Standard" })
                  }
                >
                  Add new
                </Button>
              )}
            </div>
            <div className="panel overflow-auto">
              <table>
                <thead>
                  <tr>
                    <th></th>
                    {keys.map((x) => (
                      <th key={x}>{x}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows
                    .slice(page * 12, page * 12 + 12)
                    .map((r: any, i: number) => (
                      <tr key={i}>
                        <td>
                          <button
                            className="link"
                            onClick={() =>
                              E({ ...r.data, ...r, ...r.shipment })
                            }
                          >
                            Open
                          </button>
                        </td>
                        {keys.map((x) => (
                          <td key={x}>{fmt(r[x])}</td>
                        ))}
                      </tr>
                    ))}
                </tbody>
              </table>
              {!rows.length && "No records"}
              <div className="row mt-4">
                <button disabled={!page} onClick={() => P(page - 1)}>
                  Previous
                </button>
                {rows.length} records
                <button
                  disabled={(page + 1) * 12 >= rows.length}
                  onClick={() => P(page + 1)}
                >
                  Next
                </button>
              </div>
            </div>
          </>
        )}
        {edit && (
          <div className="overlay">
            <div className="modal">
              <button className="float-right" onClick={() => E(null)}>
                Close ×
              </button>
              <h3>
                {section} #{edit.id}
              </h3>
              {k === "orders" ? (
                <Receipt o={edit} />
              ) : (
                <pre className="whitespace-pre-wrap break-words text-xs">
                  {JSON.stringify(edit, null, 2)}
                </pre>
              )}
              {k === "customers" &&
                data.orders
                  .filter((o: any) => o.uid === edit.id)
                  .map((o: any) => <Receipt key={o.id} o={o} />)}
              {can(k) && forms[k] && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    mutate("save");
                  }}
                >
                  {forms[k].split(" ").map((f: string) => {
                    let options: any = (
                      {
                        category: data.categories,
                        brand: data.brands,
                        parent: data.categories,
                        role: data.roles,
                        status: [
                          "Confirmed",
                          "Processing",
                          "Packed",
                          "Shipped",
                          "Out for Delivery",
                          "Delivered",
                          "Returned",
                          "Cancelled",
                        ],
                        reason: [
                          "Received",
                          "Adjustment",
                          "Damaged",
                          "Returned",
                        ],
                      } as any
                    )[f];
                    let change = (val: any) => E({ ...edit, [f]: val });
                    return (
                      <label key={f}>
                        {labels[f] || f}
                        {options ? (
                          <select
                            value={edit[f] ?? ""}
                            onChange={(e) => change(e.target.value)}
                          >
                            <option value="">Choose</option>
                            {options.map((o: any) => (
                              <option key={o.id || o} value={o.id || o}>
                                {o.name || o}
                              </option>
                            ))}
                          </select>
                        ) : ["active", "featured"].includes(f) ? (
                          <input
                            type="checkbox"
                            checked={!!edit[f]}
                            onChange={(e) => change(e.target.checked)}
                          />
                        ) : (
                          <input
                            type={
                              ["start", "end"].includes(f) ? "date" : "text"
                            }
                            value={edit[f] ?? ""}
                            onChange={(e) => change(e.target.value)}
                          />
                        )}
                        {["image", "images"].includes(f) && (
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            multiple={f === "images"}
                            onChange={(e) => {
                              let files = Array.from(e.target.files || []);
                              run(async () => {
                                let urls = [];
                                for (let file of files) {
                                  let reader = new FileReader();
                                  let filedata = await new Promise<string>(
                                    (ok, no) => {
                                      reader.onload = () =>
                                        ok(String(reader.result).split(",")[1]);
                                      reader.onerror = no;
                                      reader.readAsDataURL(file);
                                    },
                                  );
                                  urls.push(
                                    (await call("upload", { file: filedata }))
                                      .url,
                                  );
                                }
                                change(urls.join(","));
                              });
                            }}
                          />
                        )}
                      </label>
                    );
                  })}
                  <Button disabled={busy}>Save</Button>
                  {edit.id && [...create, "reviews"].includes(k) && (
                    <button
                      type="button"
                      className="ml-4 text-red-600"
                      onClick={() => mutate("delete")}
                    >
                      Delete
                    </button>
                  )}
                </form>
              )}
            </div>
          </div>
        )}
        {toast}
      </main>
    </div>
  );
}
