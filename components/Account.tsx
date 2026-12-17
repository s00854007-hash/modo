import { useState } from "react";
import {
  UserRound,
  MapPin,
  Package,
  ShieldCheck,
  LogOut,
  Heart,
  ChevronRight,
  Plus,
  Trash2,
  Pencil,
  ArrowRight,
} from "lucide-react";
import { Button, api, values } from "./ui";
import { DeliveryCountry, Mobile } from "./Mobile";
import { contact, contactError, addressError } from "../contact.mjs";

const addressFields = {
  house: "House or building",
  street: "Street",
  city: "City",
  state: "State or province",
  pin: "Postal code",
};
export default function Account({
  me,
  section,
  run,
  load,
  notify,
  busy,
  wishCount,
  children,
}: any) {
  const { user, addresses, orders } = me;
  const issue = contactError({
    ...user.data,
    name: user.name,
    email: user.email,
  });
  const deliveryIssue = addressError(addresses[0]?.data);
  const [editing, edit] = useState<any>(null);
  const [revision, reset] = useState(0);
  const initial = (user.name?.trim() || user.email)
    .split(/\s+/)
    .slice(0, 2)
    .map((x: string) => x[0])
    .join("")
    .toUpperCase();
  const links = [
    { key: "profile", title: "My profile", icon: UserRound },
    { key: "orders", title: "My orders", icon: Package, count: orders.length },
    {
      key: "addresses",
      title: "Addresses",
      icon: MapPin,
      count: addresses.length,
    },
    { key: "wishlist", title: "Wishlist", icon: Heart, count: wishCount },
    ...(user.review
      ? []
      : [{ key: "security", title: "Password", icon: ShieldCheck }]),
  ];
  async function save(action: string, body: any, message: string) {
    const error =
      action === "profile"
        ? contactError({ ...body, email: user.email })
        : body.address && addressError(body.address);
    if (error) throw Error(error);
    if (user.review) {
      const data = action === "profile" ? contact(body) : user.data;
      if (!data) throw Error("Check the mobile number and country");
      sessionStorage.setItem(
        "modo-profile",
        JSON.stringify({
          email: user.email,
          name: body.name || user.name,
          data,
          address: action === "address" ? body.address : addresses[0]?.data,
        }),
      );
    } else await api(action, body);
    await load();
    edit(null);
    reset((n) => n + 1);
    notify(message);
  }
  const destination = (key: string) =>
    key === "profile"
      ? "#account"
      : key === "wishlist"
        ? "#wishlist"
        : "#account/" + key;
  function addressCard(a: any, i: number, compact = false) {
    const d = a.data;
    return (
      <div key={a.id || i} className="address-row">
        <MapPin size={21} className="text-blue-600 shrink-0" />
        <div className="flex-1 min-w-0">
          <b>{[d.house, d.street].filter(Boolean).join(", ")}</b>
          <p>
            {[d.city, d.state, d.pin, d.country].filter(Boolean).join(", ")}
          </p>
          {!i && <span className="default-tag">Default</span>}
        </div>
        {compact ? (
          <a aria-label="Manage addresses" href="#account/addresses">
            <ChevronRight />
          </a>
        ) : (
          <div className="flex gap-4">
            <button aria-label="Edit address" onClick={() => edit(a)}>
              <Pencil size={18} />
            </button>
            <button
              aria-label="Remove address"
              onClick={() => {
                if (confirm("Remove this delivery address?"))
                  run(() => save("address", { id: a.id }, "Address removed"));
              }}
            >
              <Trash2 size={18} />
            </button>
          </div>
        )}
      </div>
    );
  }
  return (
    <section className="account-page">
      <div className="account-crumb">
        <a href="#home">Home</a>
        <ChevronRight size={14} />
        My account
      </div>
      <div className="account-layout">
        <aside className="account-panel">
          <div className="identity">
            <div className="initials">{initial}</div>
            <div className="min-w-0">
              <strong>{user.name || "My account"}</strong>
              <p>{user.email}</p>
            </div>
          </div>
          <div className="account-links">
            {links.map(({ key, title, icon: Icon, count }) => (
              <a
                key={key}
                href={destination(key)}
                aria-current={section === key ? "page" : undefined}
              >
                <Icon size={19} />
                {title}
                {count !== undefined && <small>{count}</small>}
              </a>
            ))}
            <button
              onClick={() =>
                run(async () => {
                  await api("logout");
                  sessionStorage.removeItem("modo-browser-session");
                  sessionStorage.removeItem("modo-profile");
                  await load();
                  location.hash = "home";
                })
              }
            >
              <LogOut size={18} />
              Sign out
            </button>
          </div>
        </aside>
        <div className="min-w-0 space-y-5">
          {user.review && (
            <p className="text-sm text-slate-600">
              Profile changes stay in this tab until you sign out or close it.
            </p>
          )}
          {["profile", "addresses"].includes(section) && (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-blue-50 p-4"
            >
              <span>
                {issue ||
                  deliveryIssue ||
                  "Your details are ready for checkout."}
              </span>
              {issue ? (
                section !== "profile" && (
                  <a className="font-semibold text-blue-700" href="#account">
                    Update profile
                  </a>
                )
              ) : deliveryIssue ? (
                section !== "addresses" && (
                  <a
                    className="font-semibold text-blue-700"
                    href="#account/addresses"
                  >
                    Manage addresses
                  </a>
                )
              ) : (
                <a className="font-semibold text-blue-700" href="#bag">
                  View shopping bag
                </a>
              )}
            </div>
          )}
          {section === "profile" && (
            <>
              <form
                key={revision}
                className="account-panel account-content"
                onSubmit={(e) => {
                  const d = values(e);
                  run(() => save("profile", d, "Profile updated"));
                }}
              >
                <h2>Personal information</h2>
                <p>These details are used to fill in checkout.</p>
                <div className="account-fields">
                  <label>
                    Full name
                    <input
                      required
                      name="name"
                      autoComplete="name"
                      defaultValue={user.name}
                      pattern=".*\S.*"
                    />
                  </label>
                  <label>
                    Email address
                    <input readOnly type="email" value={user.email} />
                  </label>
                  <Mobile data={user.data} />
                </div>
                <div className="account-buttons">
                  <button type="button" onClick={() => reset((n) => n + 1)}>
                    Discard changes
                  </button>
                  <Button disabled={busy}>Save changes</Button>
                </div>
              </form>
              <section className="account-panel account-content">
                <div className="row">
                  <h3>Delivery address</h3>
                  <a
                    className="link flex items-center gap-1"
                    href="#account/addresses"
                  >
                    Manage <ArrowRight size={16} />
                  </a>
                </div>
                {addresses.length ? (
                  addressCard(addresses[0], 0, true)
                ) : (
                  <p className="mt-3">
                    Add an address to fill in delivery details automatically.
                  </p>
                )}
              </section>
            </>
          )}
          {section === "addresses" && (
            <section className="account-panel account-content">
              <h2>Delivery addresses</h2>
              <p>Your default address is used at checkout.</p>
              {addresses.map((a: any, i: number) => addressCard(a, i))}
              {editing || !addresses.length ? (
                <form
                  key={editing?.id || "new"}
                  onSubmit={(e) => {
                    const address = values(e);
                    run(() =>
                      save(
                        "address",
                        { id: editing?.id, address },
                        "Address saved",
                      ),
                    );
                  }}
                >
                  <div className="account-fields">
                    {Object.entries(addressFields).map(([key, label]) => (
                      <label key={key}>
                        {label}
                        <input
                          required
                          name={key}
                          defaultValue={editing?.data?.[key] || ""}
                        />
                      </label>
                    ))}
                    <DeliveryCountry
                      value={
                        editing?.data?.country ||
                        user.data?.country ||
                        user.data?.countryCode
                      }
                    />
                  </div>
                  <div className="account-buttons">
                    {!!addresses.length && (
                      <button type="button" onClick={() => edit(null)}>
                        Cancel
                      </button>
                    )}
                    <Button disabled={busy}>
                      {editing?.data ? "Save address" : "Save as default"}
                    </Button>
                  </div>
                </form>
              ) : (
                !user.review && (
                  <Button className="mt-6" onClick={() => edit({})}>
                    <Plus size={17} /> Add address
                  </Button>
                )
              )}
            </section>
          )}
          {section === "security" && !user.review && (
            <form
              key={revision}
              className="account-panel account-content"
              onSubmit={(e) => {
                const d = values(e);
                if (d.password !== d.confirm)
                  return notify("Passwords do not match");
                run(() => save("password", d, "Password updated"));
              }}
            >
              <h2>Change password</h2>
              <p>
                Use at least 10 characters. Other sessions will be signed out.
              </p>
              {["Current password", "New password", "Confirm new password"].map(
                (title, i) => (
                  <label key={title}>
                    {title}
                    <input
                      type="password"
                      name={["current", "password", "confirm"][i]}
                      required
                      autoComplete={i ? "new-password" : "current-password"}
                      minLength={i ? 10 : 1}
                    />
                  </label>
                ),
              )}
              <Button disabled={busy}>Update password</Button>
            </form>
          )}
          {section === "orders" && (
            <section className="account-panel account-content">
              <h2>My orders</h2>
              {orders.length ? (
                children
              ) : (
                <div className="text-center py-12">
                  <Package className="mx-auto text-blue-600" size={38} />
                  <h3 className="py-5">No orders yet</h3>
                  <Button asChild>
                    <a href="#shop">Browse products</a>
                  </Button>
                </div>
              )}
            </section>
          )}
        </div>
      </div>
    </section>
  );
}
