import React from "react";
import { Truck, ChevronDown } from "lucide-react";
import { Slot } from "@radix-ui/react-slot";
import { cva } from "class-variance-authority";
const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 rounded-full px-6 py-3 font-semibold transition-colors disabled:opacity-50",
  {
    defaultVariants: { variant: "default" },
    variants: {
      variant: {
        default: "bg-blue-600 text-white hover:bg-blue-700",
        outline: "border border-gray-300 hover:bg-gray-100",
      },
    },
  },
);
export function Button({
  asChild,
  variant,
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  asChild?: boolean;
  variant?: "default" | "outline";
}) {
  const Tag = asChild ? Slot : "button";
  return <Tag className={buttonVariants({ variant, className })} {...props} />;
}
export const rupees = (n:number)=>n.toLocaleString("en-IN",{style:"currency",currency:"INR"});
export const money = (n: number) => Number(n).toLocaleString("en-US", {style:"currency", currency:"USD"});
export async function api(action: string, b: any = {}) {
  let r = await fetch("/api/" + action, {
    signal: ["catalog","me"].includes(action) ? AbortSignal.timeout(15000) : undefined,
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(b),
  });
  let data = await r.json();
  if (!r.ok) throw Error(data.error);
  return data;
}
function TrackItem({ order, name }: { order: any; name: string }) {
  const preparing = ["Confirmed", "Processing", "Packed"].includes(order.status);
  const message = preparing
    ? "Your item will be dispatched soon."
    : order.status === "Shipped"
      ? "Your item has been dispatched."
      : order.status === "Out for Delivery"
        ? "Your item is out for delivery."
        : order.status === "Delivered"
          ? "Your item has been delivered."
          : null;
  if (!message) return null;
  return (
    <details className="group my-2 print:hidden">
      <summary
        className="inline-flex cursor-pointer list-none items-center gap-2 rounded-full bg-blue-50 px-4 py-3 text-sm font-semibold text-blue-700 hover:bg-blue-100"
        aria-label={`Track item: ${name}`}
      >
        <Truck size={17} aria-hidden />
        Track item
        <ChevronDown size={16} aria-hidden className="group-open:rotate-180" />
      </summary>
      <div className="mt-2 rounded-xl bg-blue-50 p-3 text-sm text-blue-950">
        {message}
      </div>
    </details>
  );
}
export function Receipt({ o, children, tracking = false }: any) {
  return (
    <article className="panel my-4">
      <div className="row">
        <h3>Order #{o.id}</h3>
        <b>{o.status}</b>
      </div>
      <p>
        {new Date(o.created).toLocaleString()} · {o.email}
      </p>
      {o.data.lines.map((l: any) => (
        <div key={l.variant}>
          <div className="row">
            <span>
              {l.name} · {l.size} × {l.qty}
            </span>
            {money(l.qty * l.price)}
          </div>
          {tracking && <TrackItem order={o} name={l.name} />}
        </div>
      ))}
      <Totals bill={o.data} />
      {o.data.charge && <p>Card total · {rupees(o.data.charge.amount)} INR</p>}
      <p>{Object.values(o.data.address).join(", ")}</p>
      <p>
        Payment · {o.payment} {o.method} {o.pid}
      </p>
      {o.status==="Pending Payment" && (o.processing || o.payment==="Failed") && (
        <p role="status" className="my-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-950">
          {o.processing ? "Your bank is still processing this payment. Check the status before paying again." :
            o.payment_reason==="bank" ? "Your bank declined this payment. Try another card or contact your bank." :
            o.payment_reason==="closed" ? "Checkout closed before payment was completed. You can try again." :
            "Payment failed. Try another card or contact your bank."}
        </p>
      )}
      {o.refunds?.map((r: any) => (
        <p key={r.id}>
          Refund {money(r.amount)} {r.data?.currency==="INR" && rupees(r.data.amount)} · {r.status}
        </p>
      ))}
      <p>
        {o.shipment?.courier} {o.shipment?.tracking}
      </p>
      {o.timeline.map((t: any) => (
        <small key={t.id} className="block">
          {new Date(t.created).toLocaleString()} · {t.status}
        </small>
      ))}
      {o.request && <p>Return · {o.request}</p>}
      <button
        className="link print:hidden"
        onClick={() => {
          document
            .querySelectorAll(".printed")
            .forEach((e) => e.classList.remove("printed"));
          document
            .getElementById("receipt" + o.id)
            ?.closest("article")
            ?.classList.add("printed");
          window.print();
        }}
        id={"receipt" + o.id}
      >
        Print / Save PDF
      </button>
      {children}
    </article>
  );
}
export function Totals({ bill: b }: any) {
  return (
    <div className="border-y py-3 my-3">
      {Object.entries({
        Subtotal: b.subtotal,
        ...(b.discount ? {Discount: -b.discount} : {}),
        Delivery: b.shipping,
        "Included GST": b.gst,
        Total: b.total,
      }).map(([k, v]) => (
        <div className="row last:font-bold" key={k}>
          {k}
          <span>{k === "Delivery" && v === 0 ? "Free" : money(v)}</span>
        </div>
      ))}
    </div>
  );
}
export const values = (e: any) => {
  e.preventDefault();
  return Object.fromEntries(new FormData(e.currentTarget));
};
export function Fields({ names, data = {}, optional = false }: any) {
  return names.split(" ").map((k: string) => (
    <label key={k}>
      {k.replace(/_/g, " ")}
      <input
        name={k}
        required={!optional}
        type={
          ["current", "password"].includes(k)
            ? "password"
            : k === "email"
              ? "email"
              : "text"
        }
        defaultValue={data[k] || ""}
      />
    </label>
  ));
}
