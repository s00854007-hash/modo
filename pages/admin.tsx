import { AdminBrand, AdminNav, Overview } from "../components/AdminOverview";
import { LogOut, Printer, Plus, SlidersHorizontal } from "lucide-react";
import { useState, useEffect } from "react";
import { api, Button, Receipt, values, money } from "../components/ui";
import { ImageOff } from "lucide-react";

function productPhotos(images = "") {
  return (images || "")
    .split(",")
    .map((url) => url.trim())
    .filter((url) => /^(https:\/\/|\/(?!\/))/.test(url));
}

function ProductPhoto({
  src,
  name,
  large = false,
}: {
  src?: string;
  name: string;
  large?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const size = large ? "w-64 h-64" : "w-16 h-16";
  return src && !failed ? (
    <img
      src={src}
      alt={name}
      loading="lazy"
      className={size + " shrink-0 rounded-xl object-contain bg-gray-50"}
      onError={() => setFailed(true)}
    />
  ) : (
    <span
      className={
        size + " grid place-items-center rounded-xl bg-gray-100 text-gray-500"
      }
      title="Image unavailable"
    >
      <ImageOff aria-label="Image unavailable" />
    </span>
  );
}
const forms: any = {
  products:
    "name sku barcode description category brand cost price original gst variants attributes images seo featured active",
  categories: "name parent description image active",
  brands: "name",
  reviews: "active",
  orders: "status courier tracking amount",
  settings:
    "title subtitle image contact social about terms privacy returns shipping",
};
const create = ["products", "categories", "brands"];
const labels: any = {
  variants: "Variants · comma separated, additions only",
  images: "Image URLs · comma separated",
  price: "Selling price (USD)",
  original: "Original price (USD)",
  cost: "Cost (USD)",
  amount: "Refund USD · leave empty to change status",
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
    if (!edit) return;
    function close(e: KeyboardEvent) {
      if (e.key === "Escape") E(null);
    }
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, [!!edit]);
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
  if (data === undefined)
    return (
      <div className="adminLogin">
        <AdminBrand />
      </div>
    );
  if (!data)
    return (
      <div className="adminLogin">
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
          <AdminBrand />
          <h2>Admin sign in</h2>
          <label>
            Admin ID or email
            <input name="email" autoComplete="username" required />
          </label>
          <label>
            Password
            <input
              name="password"
              type="password"
              autoComplete="current-password"
              required
            />
          </label>
          <Button>Sign in</Button>
          {toast}
        </form>
      </div>
    );
  let rights = data.rights,
    can = (k: string) => rights.includes("all") || rights.includes(k);
  let filter = (r: any) =>
    (!start || r.created.slice(0, 10) >= start) &&
    (!end || r.created.slice(0, 10) <= end);
  let orders: any[] = data.orders?.filter(filter) || [],
    sales = orders.filter((o) => o.pid);
  let time: any = {};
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
  let tables: any = { ...data };
  delete tables.rights;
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
      spend: (data.orders || [])
        .filter((o: any) => o.uid === u.id)
        .reduce((a: number, o: any) => a + paid(o), 0),
    }));
  let rows = (tables[section] || []).filter(
    (r: any) =>
      (!r.created || filter(r)) &&
      (section === "orders" &&
      ["Delivered", "Cancelled", "Pending Payment"].includes(term)
        ? r.status === term
        : JSON.stringify(r).toLowerCase().includes(term.toLowerCase())),
  );
  let keys = Object.keys(rows[0] || {}),
    fmt = (v: any) =>
      typeof v === "object" ? JSON.stringify(v) : String(v ?? "");
  const columns: Record<string, string[]> = {
    orders: ["id", "created", "email", "total", "payment", "status"],
    customers: ["name", "email", "spend", "active"],
    payments: ["id", "email", "total", "payment", "method", "created"],
    refunds: ["oid", "amount", "status", "created"],
    returns: ["id", "email", "request", "status"],
    shipping: ["id", "email", "status", "created"],
    audit: ["id", "name", "uid", "created"],
  };
  const shown =
    columns[section] || keys.filter((x) => !["updated", "data"].includes(x));
  function display(key: string, v: any) {
    if (v == null) return "—";
    if (section === "customers" && key === "active")
      return v ? "Active" : "Blocked";
    if (["revenue", "total", "gst", "amount", "spend"].includes(key))
      return money(Number(v));
    if (key === "created") return new Date(v).toLocaleDateString();
    if (typeof v === "boolean") return v ? "Yes" : "No";
    return fmt(v);
  }
  function select(k: string, search = "") {
    window.scrollTo(0, 0);
    S(k);
    T(search);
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
  function manageCustomer(remove = false) {
    const action = remove ? "Delete" : edit.active ? "Block" : "Unblock";
    const detail = remove
      ? "This permanently removes the account, saved addresses, bag, wishlist and reviews. Order and payment records are retained. This cannot be undone."
      : edit.active
        ? "This signs them out everywhere and prevents sign-in until unblocked."
        : "They will be able to sign in again.";
    if (!confirm(action + " " + edit.email + "?\n\n" + detail)) return;
    run(async () => {
      await call(remove ? "delete" : "save", {
        section: "customers",
        id: edit.id,
        fields: remove ? { confirmDelete: true } : { active: !edit.active },
      });
      E(null);
      if (remove && page && rows.length === page * 12 + 1) P(page - 1);
      await refresh();
      N(
        remove
          ? "Account deleted"
          : edit.active
            ? "Customer blocked"
            : "Customer unblocked",
      );
    });
  }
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
            {field === "revenue" ? money(x[field]) : x[field]}
          </button>
        ))}
      </section>
    );
  }
  return (
    <div className="admin">
      <AdminNav tables={tables} section={section} select={select} />
      <main>
        <div className="row adminTop">
          <h2 className="capitalize">{section}</h2>
          <button
            onClick={() =>
              run(async () => {
                await call("logout");
                D(false);
                select("dashboard");
              })
            }
          >
            <LogOut size={16} />
            Sign out
          </button>
        </div>
        <details className="datePanel" key={section}>
          <summary>
            <SlidersHorizontal size={16} />{" "}
            {start || end ? "Date filter active" : "Date & report options"}
          </summary>
          <div className="filters">
            {[A, Z].map((f, i) => (
              <input
                key={i}
                aria-label={i ? "End date" : "Start date"}
                type="date"
                value={i ? end : start}
                onChange={(e) => {
                  f(e.target.value);
                  P(0);
                }}
              />
            ))}
            <select
              aria-label="Report interval"
              value={period}
              onChange={(e) => H(e.target.value)}
            >
              {["Daily", "Weekly", "Monthly", "Yearly"].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
            <button onClick={() => window.print()}>
              <Printer size={16} />
              Print PDF
            </button>
            {(start || end) && (
              <button
                onClick={() => {
                  A("");
                  Z("");
                  P(0);
                }}
              >
                Clear
              </button>
            )}
          </div>
        </details>
        {section === "dashboard" ? (
          <>
            <Overview
              stats={stats}
              select={select}
              orders={data.orders ? orders : null}
              open={(o: any) => {
                select("orders");
                E({ ...o.data, ...o, ...o.shipment });
              }}
              charts={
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
                </>
              }
            />
          </>
        ) : (
          <>
            <div className="filters recordTools">
              <input
                type="search"
                aria-label="Search records"
                placeholder={"Search " + section}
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
                  <Plus size={17} />
                  Add new
                </Button>
              )}
            </div>
            <div className="panel overflow-auto records">
              <table>
                <thead>
                  <tr>
                    {section === "products" ? (
                      <>
                        <th>Product</th>
                        <th>Category</th>
                        <th>Price</th>
                        <th>Status</th>
                        <th></th>
                      </>
                    ) : (
                      <>
                        <th></th>
                        {shown.map((x) => (
                          <th key={x}>
                            {section === "customers" && x === "active"
                              ? "Status"
                              : x}
                          </th>
                        ))}
                      </>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {rows
                    .slice(page * 12, page * 12 + 12)
                    .map((r: any, i: number) =>
                      section === "products" ? (
                        <tr key={r.id} className="productRecord">
                          <td>
                            <button
                              className="flex items-center gap-3 text-left whitespace-normal"
                              onClick={() => E({ ...r.data, ...r })}
                            >
                              <ProductPhoto
                                key={r.images}
                                src={productPhotos(r.images)[0]}
                                name={r.name}
                              />
                              <span className="font-semibold">
                                {r.name}
                                <small className="block font-normal">
                                  {r.sku}
                                </small>
                              </span>
                            </button>
                          </td>
                          <td data-label="Category">
                            {data.categories?.find(
                              (c: any) => c.id === r.category,
                            )?.name || r.category}
                          </td>
                          <td data-label="Price">{money(r.price)}</td>
                          <td data-label="Status">
                            <span
                              className={
                                r.active ? "text-green-700" : "text-gray-500"
                              }
                            >
                              {r.active ? "Active" : "Inactive"}
                            </span>
                          </td>
                          <td>
                            <button
                              className="link"
                              onClick={() => E({ ...r.data, ...r })}
                            >
                              Open
                            </button>
                          </td>
                        </tr>
                      ) : (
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
                          {shown.map((x) => (
                            <td
                              data-label={
                                section === "customers" && x === "active"
                                  ? "Status"
                                  : x
                              }
                              key={x}
                            >
                              {display(x, r[x])}
                            </td>
                          ))}
                        </tr>
                      ),
                    )}
                </tbody>
              </table>
              {!rows.length && "No records"}
              <div className="row mt-4">
                <button disabled={!page} onClick={() => P(page - 1)}>
                  Previous
                </button>
                {rows.length} {rows.length === 1 ? "record" : "records"}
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
            <div
              className="modal"
              role="dialog"
              aria-modal="true"
              aria-label={section}
            >
              <button autoFocus className="float-right" onClick={() => E(null)}>
                Close ×
              </button>
              <h3>
                {edit.id
                  ? section + " #" + edit.id
                  : create.includes(section)
                    ? "New " +
                      (section === "categories"
                        ? "category"
                        : section.slice(0, -1))
                    : section}
              </h3>
              {k === "orders" ? (
                <Receipt o={edit} />
              ) : k === "products" ? (
                <div className="flex gap-3 overflow-x-auto">
                  {productPhotos(edit.images).map((src, i) => (
                    <ProductPhoto
                      large
                      key={src + i}
                      src={src}
                      name={edit.name || "Product preview"}
                    />
                  ))}
                </div>
              ) : edit.id || !create.includes(section) ? (
                <dl className="recordDetails">
                  {Object.entries(edit)
                    .filter(([key]) => key !== "data")
                    .map(([key, value]) => (
                      <div key={key}>
                        <dt>
                          {k === "customers" && key === "active"
                            ? "Status"
                            : key.replaceAll("_", " ")}
                        </dt>
                        <dd>{display(key, value)}</dd>
                      </div>
                    ))}
                </dl>
              ) : null}
              {k === "customers" && can(k) && (
                <div className="flex flex-wrap gap-3 my-4">
                  <Button disabled={busy} onClick={() => manageCustomer()}>
                    {edit.active ? "Block customer" : "Unblock customer"}
                  </Button>
                  <Button
                    variant="outline"
                    className="text-red-700"
                    disabled={busy}
                    onClick={() => manageCustomer(true)}
                  >
                    Delete account
                  </Button>
                </div>
              )}
              {k === "customers" &&
                (data.orders || [])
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
