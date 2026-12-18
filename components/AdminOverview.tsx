import { useRef } from "react";
import {
  LayoutDashboard,
  Package,
  Tags,
  Layers,
  ShoppingBag,
  Users,
  Star,
  Settings,
  History,
  CreditCard,
  Undo2,
  RotateCcw,
  Truck,
  ChartColumn,
  ReceiptText,
  Menu,
  X,
  ArrowUpRight,
  Wallet,
  CircleDollarSign,
  CircleCheck,
  ArrowRight,
} from "lucide-react";
import { money } from "./ui";

const icons = {
  dashboard: LayoutDashboard,
  products: Package,
  categories: Layers,
  brands: Tags,
  orders: ShoppingBag,
  customers: Users,
  reviews: Star,
  settings: Settings,
  audit: History,
  payments: CreditCard,
  refunds: Undo2,
  returns: RotateCcw,
  shipping: Truck,
  reports: ChartColumn,
  GST: ReceiptText,
};
const sections = {
  Store: [
    "dashboard",
    "orders",
    "products",
    "customers",
    "categories",
    "brands",
    "reviews",
  ],
  Operations: ["payments", "shipping", "returns", "refunds"],
  Insights: ["reports", "GST", "audit", "settings"],
};

export function AdminBrand() {
  return (
    <div className="adminBrand">
      <svg width="35" height="30" viewBox="0 0 44 34" aria-hidden>
        <path
          fill="#6494ff"
          d="M1 30L12 4H21L23 19L31 4H40L43 30H33L32 17L25 30H16L15 17L10 30Z"
        />
      </svg>
      modo <span>Admin</span>
    </div>
  );
}
export function AdminNav({ tables, section, select }: any) {
  const drawer = useRef<HTMLDialogElement>(null);
  const content = (
    <div className="adminNav">
      <div className="navBrand">
        <AdminBrand />
        <button
          aria-label="Close navigation"
          className="mobileMenu"
          onClick={() => drawer.current?.close()}
        >
          <X />
        </button>
      </div>
      {Object.entries(sections).map(([group, names]) => {
        const visible = names.filter((x) => x === "dashboard" || tables[x]);
        return (
          visible.length > 0 && (
            <div key={group}>
              <small>{group}</small>
              {visible.map((x) => {
                const Icon = icons[x as keyof typeof icons];
                return (
                  <button
                    key={x}
                    aria-current={x === section ? "page" : undefined}
                    onClick={() => {
                      drawer.current?.close();
                      select(x);
                    }}
                  >
                    <Icon size={18} />
                    {x}
                  </button>
                );
              })}
            </div>
          )
        );
      })}
      <a href="/">
        <ArrowUpRight size={18} />
        View store
      </a>
    </div>
  );
  return (
    <>
      <aside>{content}</aside>
      <div className="mobileMenu mobileBrand">
        <button
          aria-label="Open navigation"
          onClick={() => drawer.current?.showModal()}
        >
          <Menu />
        </button>
        <AdminBrand />
      </div>
      <dialog
        ref={drawer}
        aria-label="Admin navigation"
        onClick={(e) => {
          if (e.target === drawer.current) drawer.current.close();
        }}
      >
        {content}
      </dialog>
    </>
  );
}
const tiles = [
  ["Net revenue", Wallet, "reports"],
  ["Orders", ShoppingBag, "orders"],
  ["Payment success", CircleCheck, "payments"],
  ["Customers", Users, "customers"],
  ["Products", Package, "products"],
  ["Gross sales", CircleDollarSign, "reports"],
] as const;
export function Overview({ stats, select, orders, open, charts }: any) {
  return (
    <>
      <div className="salesTiles">
        {tiles.map(
          ([label, Icon, dest]) =>
            stats[label] !== undefined && (
              <button key={label} onClick={() => select(dest)}>
                <span>
                  <Icon size={19} />
                  {label}
                </span>
                <strong>{stats[label]}</strong>
              </button>
            ),
        )}
      </div>
      {orders && (
        <>
          <div className="orderStrip">
            {["Pending", "Delivered", "Cancelled"].map((x) => (
              <button
                key={x}
                onClick={() =>
                  select("orders", x === "Pending" ? "Pending Payment" : x)
                }
              >
                <i />
                {x} <b>{stats[x]}</b>
              </button>
            ))}
          </div>
          <section className="panel latest">
            <div className="row">
              <h3>Recent orders</h3>
              <button className="link" onClick={() => select("orders")}>
                View all <ArrowRight size={15} />
              </button>
            </div>
            {!orders.length && <p>No orders in this period.</p>}
            {orders.slice(0, 5).map((o: any) => (
              <button className="latestRow" key={o.id} onClick={() => open(o)}>
                <b>#{o.id}</b>
                <span>
                  {o.data.address?.name || o.email}
                  <small>{new Date(o.created).toLocaleDateString()}</small>
                </span>
                <em data-state={o.status}>{o.status}</em>
                <b>{money(o.total)}</b>
              </button>
            ))}
          </section>
          <div className="adminCharts">{charts}</div>
        </>
      )}
    </>
  );
}
