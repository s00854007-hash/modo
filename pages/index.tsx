import { MAX_PIECES, limitMessage } from "../limits.mjs";
import Account from "../components/Account";
import { DeliveryCountry, Mobile } from "../components/Mobile";
import { browserProfile } from "../browser-profile.mjs";
import {
  contact,
  checkoutDetails,
  contactError,
  addressError,
} from "../contact.mjs";
import { useState as state, useEffect as effect, useRef } from "react";
import Head from "next/head";
import {
  Truck,
  Heart,
  ShoppingBag,
  Search,
  UserRound,
  ArrowRight,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Star,
  Plus,
  Minus,
  X,
  SlidersHorizontal,
  Eye,
  Menu,
  LayoutGrid,
  Tag,
  ChevronDown,
  Check,
  ArrowUpRight,
} from "lucide-react";
import {
  Button,
  api,
  Receipt,
  Totals,
  Fields,
  values,
  money,
  rupees,
} from "../components/ui";
const go = (s: string) => (location.hash = s);

function PaymentSuccess({ order }: { order: any }) {
  const [seconds, setSeconds] = state(3);
  const title = useRef<HTMLHeadingElement>(null);
  effect(() => {
    title.current?.focus();
    const interval = window.setInterval(
      () => setSeconds((n) => Math.max(1, n - 1)),
      1000,
    );
    const redirect = window.setTimeout(() => {
      if (location.hash === "#result/" + order.id)
        location.replace("#account/orders");
    }, 3000);
    return () => {
      window.clearInterval(interval);
      window.clearTimeout(redirect);
    };
  }, [order.id]);
  const charge = order.data.charge;
  return (
    <section className="payment-success" aria-labelledby="payment-title">
      <div className="paid-check">
        <Check size={38} strokeWidth={3} aria-hidden />
      </div>
      <h2 tabIndex={-1} ref={title} id="payment-title">
        Order confirmed
      </h2>
      <p>Payment successful for order #{order.id}.</p>
      <p>Your order will be delivered shortly.</p>
      <strong>
        {charge?.currency === "INR"
          ? rupees(charge.amount) + " INR"
          : money(order.total) + " USD"}
      </strong>
      <p role="status">
        Redirecting to My Orders in {seconds}{" "}
        {seconds === 1 ? "second" : "seconds"}…
      </p>
      <div className="paid-timer" aria-hidden />
      <Button onClick={() => location.replace("#account/orders")}>
        View my orders <ArrowRight size={18} />
      </Button>
    </section>
  );
}
const rating = (p: any) =>
  p.reviews
    ? (
        p.reviews.reduce((a: number, r: any) => a + r.rating, 0) /
        p.reviews.length
      ).toFixed(1)
    : "New";
const tabs = ["Featured", "New arrivals", "Best sellers", "Deals"];
export async function getStaticProps() {
  return {
    props: {
      initialCatalog:
        process.env.NODE_ENV === "production" && !process.env.DATABASE_URL
          ? require("../preview.json")
          : null,
    },
  };
}
function ModoLogo() {
  return (
    <>
      <svg aria-hidden="true" width="41" height="35" viewBox="0 0 44 34">
        <path
          d="M1 30L12 4H21L23 19L31 4H40L43 30H33L32 17L25 30H16L15 17L10 30Z"
          fill="#225be8"
        />
      </svg>
      modo
    </>
  );
}

export default function Home({ initialCatalog }: any) {
  const registrationDialog = useRef<HTMLDialogElement>(null);
  let [route, R] = state("home"),
    [db, D] = state<any>(initialCatalog),
    [startupError, setStartupError] = state(""),
    [me, M] = state<any>({}),
    [items, I] = state<any[]>([]),
    [wish, W] = state<number[]>([]),
    [search, S] = state(""),
    [focus, F] = state(false),
    [tab, T] = state(0),
    [slide, H] = state(0),
    [limit, L] = state(8),
    [filters, A] = state<any>({}),
    [note, N] = state(""),
    [busy, B] = state(false),
    [menu, U] = state(false),
    [quick, Q] = state<any>(),
    [variant, V] = state(0),
    [qty, Y] = state(1),
    [photo, P] = state(0),
    [bill, G] = state<any>(),
    [revision, refreshQuote] = state(0),
    [quoteError, setQuoteError] = state(""),
    [addr, Z] = state<any>({}),
    [nonce, J] = state(""),
    [test, E] = state<any>();
  let [page, arg] = route.split("/").slice(0, 2),
    user = me.user,
    products: any[] = db?.products || [],
    categories: any[] = db?.categories || [],
    site = db?.site || {},
    count = items.reduce((a, l) => a + l.qty, 0);
  async function run(fn: () => any) {
    B(true);
    try {
      await fn();
    } catch (e: any) {
      N(e.message);
    } finally {
      B(false);
    }
  }
  async function load() {
    setStartupError("");
    const [catalog, m] = await Promise.all([
      api("catalog").then((d) => {
        D(d);
        return d;
      }),
      api("me"),
    ]);
    if (catalog.preview && !m.user) {
      const profile = JSON.parse(
        sessionStorage.getItem("modo-browser-session") || "null",
      );
      if (profile)
        Object.assign(m, {
          user: { ...profile, review: true },
          addresses: [],
          orders: [],
        });
    } else sessionStorage.removeItem("modo-browser-session");
    if (m.user?.review) {
      const profile = JSON.parse(
        sessionStorage.getItem("modo-profile") || "null",
      );
      if (profile && profile.email === m.user.email) {
        m.user.name = profile.name;
        m.user.data = profile.data;
        m.addresses = profile.address ? [{ data: profile.address }] : [];
      }
    } else sessionStorage.removeItem("modo-profile");
    Z({});
    M(m);
    let guest = JSON.parse(localStorage.bag || "{}");
    I(m.items || guest.items || []);
    W(m.wishlist || guest.wishlist || []);
  }
  effect(() => {
    function change() {
      R(location.hash.slice(1) || "home");
      Q(null);
      U(false);
      F(false);
      L(8);
      A({});
      V(0);
      Y(1);
      P(0);
      window.scrollTo(0, 0);
    }
    change();
    window.addEventListener("hashchange", change);
    load().catch((error) => setStartupError(error.message));
    return () => window.removeEventListener("hashchange", change);
  }, []);
  effect(() => {
    let t = setTimeout(() => N(""), 4000);
    return () => clearTimeout(t);
  }, [note]);
  effect(() => {
    if (!["bag", "summary", "payment"].includes(page)) return;
    let live = true;
    G(null);
    setQuoteError("");
    if (count)
      api("quote", { items, payment: page === "payment" })
        .then((x) => live && G(x))
        .catch((e) => {
          if (live) {
            setQuoteError(e.message);
            N(e.message);
          }
        });
    return () => {
      live = false;
    };
  }, [route, items, revision]);
  function save(lines: any[], wishlist = wish, msg = "") {
    return run(async () => {
      if (user && !user.review) await api("cart", { items: lines, wishlist });
      else localStorage.bag = JSON.stringify({ items: lines, wishlist });
      I(lines);
      W(wishlist);
      J(crypto.randomUUID());
      if (msg) N(msg);
    });
  }
  function add(v: any, num = 1, buy = false) {
    let existing = items.find((x) => x.variant === v.id),
      n = (existing?.qty || 0) + num;
    if (num > 0 && count + num > MAX_PIECES) return N(limitMessage);
    let next = items.filter((l) => l.variant !== v.id);
    if (n > 0) next.push({ variant: v.id, qty: n });
    Q(null);
    save(next, wish, buy ? "" : "Bag updated").then(() => buy && go("bag"));
  }
  function heart(p: any) {
    return (
      <button
        aria-label="Toggle wishlist"
        className="heart"
        onClick={() =>
          save(
            items,
            wish.includes(p.id)
              ? wish.filter((i) => i !== p.id)
              : [...wish, p.id],
          )
        }
      >
        <Heart size={19} fill={wish.includes(p.id) ? "#225bea" : "none"} />
      </button>
    );
  }
  function price(p: any) {
    return (
      <div className="flex gap-2 items-center">
        <b>{money(p.price)}</b>
        {p.original > p.price && <del>{money(p.original)}</del>}
      </div>
    );
  }
  function card(p: any) {
    return (
      <div className="product" key={p.id}>
        <div className="pic">
          <a href={"#product/" + p.id}>
            <img src={p.images[0]} alt={p.name} />
          </a>
          {p.original > p.price && (
            <span className="sale">
              {Math.round(100 - (100 * p.price) / p.original)}% OFF
            </span>
          )}
          {heart(p)}
          <button
            className="peek"
            onClick={() => {
              Q(p);
              V(0);
              P(0);
              Y(1);
            }}
          >
            <Eye size={16} /> Quick view
          </button>
        </div>
        <div className="row mt-3 text-xs text-gray-500">
          {p.brand}
          <span className="flex gap-1">
            <Star size={14} fill="#ffb328" stroke="none" />
            {rating(p)}
          </span>
        </div>
        <a className="font-semibold block my-1" href={"#product/" + p.id}>
          {p.name}
        </a>
        <div className="row">
          {price(p)}
          <button
            className="circle"
            aria-label="Add to bag"
            disabled={busy}
            onClick={() =>
              p.variants.length > 1
                ? (V(0), P(0), Y(1), Q(p))
                : add(p.variants[0])
            }
          >
            <Plus size={18} />
          </button>
        </div>
      </div>
    );
  }
  function grid(list: any[]) {
    return list.length ? (
      <>
        <div className="products">{list.slice(0, limit).map(card)}</div>
        {list.length > limit && (
          <Button onClick={() => L(limit + 8)}>Show more</Button>
        )}
      </>
    ) : (
      <p className="py-10">
        No matching items.{" "}
        <a className="link" href="#shop">
          Browse all
        </a>
      </p>
    );
  }
  function detail(p: any) {
    if (!p) return "Product unavailable";
    let v = p.variants[variant] || p.variants[0];
    return (
      <div className="split">
        <div>
          <img
            className="rounded-2xl w-full"
            src={p.images[photo] || p.images[0]}
          />
          {p.images.map((x: string, i: number) => (
            <button key={i} onClick={() => P(i)}>
              <img className="w-16 rounded mt-2 mr-2" src={x} />
            </button>
          ))}
        </div>
        <div className="space-y-5">
          <p>
            {p.brand} · ★ {rating(p)}
          </p>
          <h2>{p.name}</h2>
          {price(p)}
          <p>{p.data.description}</p>
          <p>
            {p.data.attributes} · SKU {p.sku}
          </p>
          <div>
            {p.variants.map((x: any, i: number) => (
              <Button
                key={i}
                variant={v === x ? "default" : "outline"}
                onClick={() => {
                  V(i);
                  Y(1);
                }}
              >
                {x.name}
              </Button>
            ))}
          </div>
          <p className="text-sm">
            {limitMessage} {count} in your bag.
          </p>
          <div className="flex gap-4 items-center">
            <button onClick={() => Y(Math.max(1, qty - 1))}>
              <Minus />
            </button>
            {qty}
            <button
              disabled={qty + count >= MAX_PIECES}
              onClick={() => Y(qty + 1)}
            >
              <Plus />
            </button>
            {heart(p)}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={busy || count + qty > MAX_PIECES}
              onClick={() => add(v, qty)}
            >
              Add to bag
            </Button>
            <Button
              variant="outline"
              disabled={busy || count + qty > MAX_PIECES}
              onClick={() => add(v, qty, true)}
            >
              Buy now
            </Button>
          </div>
          {quick && (
            <a className="link block" href={"#product/" + p.id}>
              Full details
            </a>
          )}
        </div>
      </div>
    );
  }
  let matches = products.filter((p) =>
    (p.name + " " + p.brand)
      .toLowerCase()
      .includes(search.trim().toLowerCase()),
  );
  let list =
    page === "search"
      ? matches
      : page === "wishlist"
        ? products.filter((p) => wish.includes(p.id))
        : page === "category"
          ? products.filter(
              (p) =>
                p.category === +arg ||
                categories.find((c) => c.id === p.category)?.parent === +arg,
            )
          : [...products];
  function sorted(l: any[], i: number) {
    return i === 1
      ? [...l].reverse()
      : i === 2
        ? [...l].sort((a, b) => b.sold - a.sold)
        : i === 3
          ? l
              .filter((p) => p.original > p.price)
              .sort((a, b) => a.price / a.original - b.price / b.original)
          : l.filter((p) => p.data.featured);
  }
  let hero = [
    [site.title, site.subtitle, site.image, "shop"],
    [
      "New arrivals",
      "Discover the latest additions to Modo.",
      products.at(-1)?.images[0],
      "new",
    ],
    [
      "Everyday deals",
      "Save on handpicked favourites.",
      products[0]?.images[0],
      "deals",
    ],
  ][slide];
  async function pay(o: any) {
    if (o.state) return result(o);
    if (db.demo) {
      E(o);
      return;
    }
    if (!(window as any).Cashfree)
      await new Promise((ok, no) => {
        let s = document.createElement("script");
        s.src = "https://sdk.cashfree.com/js/v3/cashfree.js";
        s.onload = ok;
        s.onerror = () => no(Error("Cannot load checkout"));
        document.body.append(s);
      });
    const checkout = (window as any).Cashfree({ mode: o.mode });
    await checkout.checkout({
      paymentSessionId: o.session,
      redirectTarget: "_modal",
    });
    try {
      await api("pay", { id: o.id });
    } finally {
      await result(o);
    }
  }
  async function result(o: any) {
    E(null);
    J("");
    await load();
    go("result/" + o.id);
  }
  function content() {
    if (page === "home")
      return (
        <>
          <section
            className={"hero slide" + slide}
            style={{ backgroundImage: 'url("' + hero[2] + '")' }}
          >
            <div>
              <div className="eyebrow">
                <i />{" "}
                {["Season collection", "Just in", "Special prices"][slide]}
              </div>
              <h1>{hero[0]}</h1>
              <p>
                {slide === 0 && hero[1]?.includes("50% off")
                  ? hero[1].replace(
                      "50% off",
                      Math.max(
                        0,
                        ...products.map((p) =>
                          Math.round(100 - (100 * p.price) / p.original),
                        ),
                      ) + "% off",
                    )
                  : hero[1]}
              </p>
              <Button onClick={() => go(hero[3])}>
                Shop now <ArrowRight size={19} />
              </Button>
            </div>
            <div className="dots">
              {[0, 1, 2].map((i) => (
                <button
                  key={i}
                  aria-label={"Slide " + (i + 1)}
                  className={i === slide ? "on" : ""}
                  onClick={() => H(i)}
                />
              ))}
            </div>
            <div className="arrows">
              <button onClick={() => H((slide + 2) % 3)}>
                <ChevronLeft />
              </button>
              <button onClick={() => H((slide + 1) % 3)}>
                <ChevronRight />
              </button>
            </div>
          </section>
          <div className="row heading">
            <h2>Shop the edit</h2>
            <div className="tabs">
              {tabs.map((t, i) => (
                <button
                  className={tab === i ? "active" : ""}
                  key={t}
                  onClick={() => T(i)}
                >
                  {t}
                </button>
              ))}
            </div>
            <a href="#shop">
              View all <ArrowRight size={17} />
            </a>
          </div>
          {grid(sorted(products, tab))}
          <h2 className="heading">Recommended for you</h2>
          {grid(
            products
              .filter((p) => !wish.includes(p.id))
              .reverse()
              .slice(0, 4),
          )}
          <h2 className="heading">Customer reviews</h2>
          {products.some((p) => p.reviews) ? (
            products.flatMap((p) =>
              p.reviews?.map((r: any, i: number) => (
                <blockquote key={p.id + "-" + i} className="panel">
                  {r.rating} ★ · {p.name} — {r.text} · {r.name}
                </blockquote>
              )),
            )
          ) : (
            <p>Be the first to review a product.</p>
          )}
        </>
      );
    if (
      ["shop", "category", "search", "wishlist", "new", "deals"].includes(page)
    ) {
      if (page === "new" || page === "deals")
        list = sorted(list, page === "new" ? 1 : 3);
      return (
        <>
          <h2>
            {page === "category"
              ? categories.find((c) => c.id === +arg)?.name
              : page === "search"
                ? "Results for “" + search + "”"
                : (
                    {
                      shop: "All products",
                      wishlist: "Wishlist",
                      new: "New arrivals",
                      deals: "Deals",
                    } as any
                  )[page]}
          </h2>
          <div className="filters">
            <SlidersHorizontal />
            {["min", "max"].map((k) => (
              <input
                key={k}
                type="number"
                placeholder={k + " USD"}
                value={filters[k] || ""}
                onChange={(e) => A({ ...filters, [k]: e.target.value })}
              />
            ))}
            <select
              value={filters.brand || ""}
              onChange={(e) => A({ ...filters, brand: e.target.value })}
            >
              <option value="">All brands</option>
              {Array.from(new Set(products.map((p) => p.brand))).map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
            <select
              value={filters.sort || 0}
              onChange={(e) => A({ ...filters, sort: +e.target.value })}
            >
              <option value="0">Sort by</option>
              <option value="1">Price ↑</option>
              <option value="-1">Price ↓</option>
            </select>
          </div>
          {grid(
            list
              .filter(
                (p) =>
                  (!filters.brand || filters.brand === p.brand) &&
                  p.price >= +(filters.min || 0) &&
                  p.price <= +(filters.max || Infinity),
              )
              .sort((a, b) => (a.price - b.price) * (filters.sort || 0)),
          )}
        </>
      );
    }
    if (page === "product") {
      let p = products.find((x) => x.id === +arg);
      return (
        <>
          {detail(p)}
          <h3 className="mt-8">Reviews</h3>
          {p?.reviews?.map((r: any, i: number) => (
            <p key={i}>
              {r.rating} ★ {r.text} · {r.name}
            </p>
          ))}
          {user ? (
            <form
              onSubmit={(e) => {
                let d = values(e);
                run(async () => {
                  await api("review", { id: +arg, ...d });
                  await load();
                });
              }}
            >
              <select name="rating">
                {[5, 4, 3, 2, 1].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
              <input name="text" placeholder="Your review" required />
              <Button>Post review</Button>
            </form>
          ) : (
            <a className="link" href="#login">
              Sign in to review
            </a>
          )}
          <h2 className="heading">You might also like</h2>
          {grid(products.filter((x) => x !== p).slice(0, 4))}
        </>
      );
    }
    return other();
  }
  function other() {
    if (["login", "register", "forgot", "reset"].includes(page))
      return (
        <form
          className="panel narrow"
          onSubmit={(e) => {
            let d = values(e);
            run(async () => {
              const local = db.preview && ["register", "login"].includes(page);
              const r = local
                ? await browserProfile(page, d)
                : await api(page, { ...d, token: arg });
              if (!r)
                throw Error(
                  "Account not found in this browser. Create an account first.",
                );
              if (page === "login") {
                if (!r.review) {
                  await api("cart", { merge: true, items, wishlist: wish });
                  localStorage.removeItem("bag");
                }
                await load();
                go(count ? "bag" : "account");
              } else {
                if (page === "register") {
                  N("");
                  registrationDialog.current?.showModal();
                } else {
                  N(
                    page === "forgot"
                      ? "Check your email"
                      : "Success. Sign in now.",
                  );
                }
                go("login");
              }
            });
          }}
        >
          <h2>
            {
              (
                {
                  login: "Sign in",
                  register: "Create account",
                  forgot: "Forgot password",
                  reset: "Reset password",
                } as any
              )[page]
            }
          </h2>
          {page === "register" && <Mobile />}
          {db.preview && ["register", "login"].includes(page) && (
            <p className="text-sm text-slate-600">
              New accounts are saved only in this browser. Clearing site data
              removes them.
            </p>
          )}
          <Fields
            names={
              page === "login"
                ? "email password"
                : page === "register"
                  ? "name email password"
                  : page === "forgot"
                    ? "email"
                    : "password"
            }
          />
          {page === "register" && (
            <p className="mb-3 text-sm">
              Use at least 10 characters for your password.
            </p>
          )}
          <Button disabled={busy}>
            {page === "register"
              ? "Create account"
              : page === "login"
                ? "Sign in"
                : "Continue"}
          </Button>
          <div className="row mt-6">
            <a href={page === "login" ? "#register" : "#login"}>
              {page === "login" ? "Create account" : "Sign in"}
            </a>
            {!db.preview && <a href="#forgot">Forgot password?</a>}
          </div>
        </form>
      );
    if (user && ["info", "address", "summary", "payment"].includes(page)) {
      const profileIssue = contactError({
        ...user.data,
        name: user.name,
        email: user.email,
      });
      const addressIssue = addressError(me.addresses[0]?.data);
      if (profileIssue || addressIssue)
        return (
          <div className="panel narrow">
            <h2>Complete your profile</h2>
            <p className="my-4">
              To order, save your full name, email, country code, mobile number
              and delivery address.
            </p>
            <p className="mb-4 font-semibold">{profileIssue || addressIssue}</p>
            <Button asChild>
              <a href={profileIssue ? "#account" : "#account/addresses"}>
                {profileIssue ? "Update my profile" : "Save a delivery address"}
              </a>
            </Button>
          </div>
        );
    }
    if (
      ["summary", "payment"].includes(page) &&
      (!user || contactError(addr) || addressError(addr))
    )
      return (
        <div className="panel narrow">
          <h2>Checkout</h2>
          <Button onClick={() => go(count ? "bag" : "shop")}>
            Return to {count ? "bag" : "shop"}
          </Button>
        </div>
      );
    if (["bag", "summary", "payment"].includes(page))
      return (
        <>
          <h2>
            {page === "bag"
              ? "Shopping bag"
              : page === "summary"
                ? "3 · Review order"
                : "4 · Payment"}
          </h2>
          <div className="split mt-6">
            <div>
              {items.map((l) => {
                let p = products.find((x) =>
                    x.variants.some((v: any) => v.id === l.variant),
                  ),
                  v = p?.variants.find((v: any) => v.id === l.variant);
                return (
                  <div className="row border-b py-5 flex-wrap" key={l.variant}>
                    {p ? (
                      <>
                        <img width="85" src={p.images[0]} />
                        <div>
                          {p.name}
                          <select
                            value={v.id}
                            onChange={(e) => {
                              let n = +e.target.value;
                              if (items.some((x) => x.variant === n))
                                return N("Variant already in bag");
                              save(
                                items.map((x) =>
                                  x === l ? { ...l, variant: n } : x,
                                ),
                              );
                            }}
                          >
                            {p.variants.map((x: any) => (
                              <option key={x.id} value={x.id}>
                                {x.name}
                              </option>
                            ))}
                          </select>
                          {money(p.price)}
                        </div>
                        <button onClick={() => add(v, -1)}>
                          <Minus />
                        </button>
                        {l.qty}
                        <button
                          disabled={busy || count >= MAX_PIECES}
                          className="disabled:opacity-30"
                          onClick={() => add(v)}
                        >
                          <Plus />
                        </button>
                      </>
                    ) : (
                      "Unavailable"
                    )}
                    <button onClick={() => save(items.filter((x) => x !== l))}>
                      <X />
                    </button>
                  </div>
                );
              })}
              {!count && <a href="#shop">Your bag is empty. Shop now →</a>}
            </div>
            {!!count && (
              <div className="panel">
                <h3>Order summary</h3>
                <p className="text-sm mb-3">
                  {count} of {MAX_PIECES} pieces · Maximum per order
                </p>
                {bill && <Totals bill={bill} />}
                {quoteError && <p role="alert">{quoteError}</p>}
                {page !== "bag" && (
                  <>
                    <div className="row">
                      <h3>Delivery details</h3>
                      <a className="link" href="#info">
                        Edit
                      </a>
                    </div>
                    <p>
                      {addr.name} · {contact(addr)?.internationalPhone}
                    </p>
                    <p className="mb-4">
                      {[
                        addr.house,
                        addr.street,
                        addr.city,
                        addr.state,
                        addr.pin,
                        addr.country,
                      ].join(", ")}
                    </p>
                    {page === "payment" && (
                      <>
                        <h3>Payment method</h3>
                        <div className="rounded-xl border border-blue-300 bg-blue-50 p-4 mb-4">
                          <strong>Credit or debit card</strong>
                          <p className="mt-1 text-sm">
                            Use a domestic or international card supported by
                            Cashfree. Complete any verification your bank
                            requests.
                          </p>
                          {bill?.charge ? (
                            <>
                              <p className="mt-2 text-sm">
                                1 USD = {rupees(bill.charge.paise / 100)} ·{" "}
                                {bill.charge.date}
                              </p>
                              <p className="my-2 text-xl font-bold">
                                Pay {rupees(bill.charge.amount)} INR
                              </p>
                              <p className="text-sm">
                                Cashfree charges your card in Indian rupees.
                                Your bank may apply its own exchange rate and
                                fees.
                              </p>
                            </>
                          ) : (
                            <p>Cashfree · INR</p>
                          )}
                        </div>
                        {(db.preview || db.paymentsUnavailable) && (
                          <p role="status" className="mb-4">
                            Card payments are currently unavailable. No order
                            has been placed and no payment has been taken.
                          </p>
                        )}
                        {db.demo && (
                          <p>Local simulation · No money will move.</p>
                        )}
                      </>
                    )}
                  </>
                )}
                {page === "payment" &&
                  !db.demo &&
                  !db.preview &&
                  !db.paymentsUnavailable && (
                    <button
                      className="link mb-3"
                      onClick={() => refreshQuote((n) => n + 1)}
                      disabled={busy}
                    >
                      Refresh payment quote
                    </button>
                  )}
                <Button
                  className="w-full"
                  disabled={
                    count > MAX_PIECES ||
                    !bill ||
                    busy ||
                    (page === "payment" &&
                      !db.demo &&
                      !db.preview &&
                      !db.paymentsUnavailable &&
                      !bill.charge)
                  }
                  onClick={() => {
                    if (!user) return go("login");
                    if (page === "bag") {
                      Z({});
                      return go("info");
                    }
                    if (!addr.pin) return go("address");
                    if (page === "summary") return go("payment");
                    if (db.preview || db.paymentsUnavailable) return go("bag");
                    let key = nonce || crypto.randomUUID();
                    J(key);
                    run(async () =>
                      pay(
                        await api("place", {
                          items,
                          address: addr,
                          total: bill.total,
                          inr: bill.charge?.amount,
                          nonce: key,
                        }),
                      ),
                    );
                  }}
                >
                  {page === "bag"
                    ? "Checkout"
                    : page === "summary"
                      ? "Continue to payment"
                      : db.preview || db.paymentsUnavailable
                        ? "Return to bag"
                        : bill?.charge
                          ? "Place order and pay " + rupees(bill.charge.amount)
                          : "Place order and pay"}
                </Button>
              </div>
            )}
          </div>
        </>
      );
    if (user) {
      const saved = me.addresses[0]?.data || {};
      const details = checkoutDetails(user, saved, addr);
      if (page === "info" || page === "address")
        return (
          <form
            className="panel narrow"
            onSubmit={(e) => {
              let d = values(e);
              const error =
                page === "info"
                  ? contactError({ ...details, ...d })
                  : addressError(d);
              if (error) return N(error);
              Z({
                ...details,
                ...d,
                country:
                  d.country ||
                  addr.country ||
                  saved.country ||
                  contact({ phone: d.phone, countryCode: d.countryCode })
                    ?.country,
              });
              go(page === "info" ? "address" : "summary");
            }}
          >
            <h2>{page === "info" ? "1 · Contact" : "2 · Delivery address"}</h2>
            <p>{user.email}</p>
            <Fields
              key={page}
              names={page === "info" ? "name" : "house street city state pin"}
              data={details}
            />
            {page === "info" ? (
              <Mobile data={details} />
            ) : (
              <DeliveryCountry value={details.country} />
            )}
            <Button>Continue</Button>
          </form>
        );
      if (["account", "result", "orders"].includes(page)) {
        if (page === "result") {
          const order = me.orders.find((o: any) => o.id === Number(arg));
          if (order?.payment === "Successful" && order.status === "Confirmed")
            return <PaymentSuccess key={order.id} order={order} />;
        }
        const section =
          page !== "account"
            ? "orders"
            : arg === "addresses" ||
                arg === "orders" ||
                (arg === "security" && !user.review)
              ? arg
              : "profile";
        return (
          <Account
            key={section}
            section={section}
            me={me}
            run={run}
            load={load}
            notify={N}
            busy={busy}
            wishCount={wish.length}
          >
            {page === "result" && <h3>Payment result</h3>}
            {me.orders
              .filter((o: any) => page !== "result" || o.id === +arg)
              .map((o: any) => (
                <Receipt o={o} key={o.id} tracking>
                  {o.status === "Confirmed" && o.payment === "Successful" && (
                    <p className="my-3 rounded-xl bg-emerald-50 p-3 text-emerald-800">
                      <strong>Order confirmed.</strong> Your order will be delivered shortly.
                    </p>
                  )}
                  {o.status === "Pending Payment" &&
                    !(!db.demo && !db.paymentsUnavailable && o.gateway?.startsWith("modo_")) &&
                    !(db.demo && o.gateway?.startsWith("demo_")) && (
                      <p>
                        Payment cannot be resumed for this order. Contact
                        support if you were charged.
                      </p>
                    )}
                  {o.status === "Pending Payment" &&
                    ((!db.demo && !db.paymentsUnavailable && o.gateway?.startsWith("modo_")) ||
                      (db.demo && o.gateway?.startsWith("demo_"))) && (
                      <Button
                        disabled={busy}
                        onClick={() =>
                          run(async () => {
                            if (o.processing) {
                              await api("pay", { id: o.id });
                              await result(o);
                              return;
                            }
                            await pay(await api("resume", { id: o.id }));
                          })
                        }
                      >
                        {o.processing
                          ? "Check payment status"
                          : o.payment === "Failed"
                            ? "Try another card"
                            : "Resume payment"}{" "}
                        {!o.processing &&
                          o.data.charge &&
                          rupees(o.data.charge.amount)}
                      </Button>
                    )}
                  {o.status === "Pending Payment" && !o.processing && (
                    <button
                      disabled={busy}
                      className="ml-3"
                      onClick={() => {
                        if (confirm("Cancel this unpaid order?"))
                          run(async () => {
                            await api("cancel", { id: o.id });
                            await load();
                          });
                      }}
                    >
                      Cancel order
                    </button>
                  )}
                  {o.status === "Delivered" && !o.request && (
                    <Button
                      onClick={() => {
                        let reason = prompt("Reason for return");
                        if (reason)
                          run(async () => {
                            await api("return", { id: o.id, reason });
                            await load();
                          });
                      }}
                    >
                      Request return
                    </Button>
                  )}
                </Receipt>
              ))}
          </Account>
        );
      }
    }
    return (
      <div className="narrow">
        <h2 className="capitalize">{page}</h2>
        <p>
          {(Object.hasOwn(site, page) &&
            typeof site[page] === "string" &&
            site[page]) ||
            "For details, contact " + site.contact}
        </p>
        <a href={"mailto:" + site.contact}>Email support</a>
      </div>
    );
  }
  if (!db)
    return (
      <main className="store-loader">
        <div className="logo">
          <ModoLogo />
        </div>
        {startupError ? (
          <div role="alert">
            {startupError}
            <button className="link ml-3" onClick={() => location.reload()}>
              Retry
            </button>
          </div>
        ) : (
          <div className="loading-track" role="status">
            <span className="sr-only">Loading Modo…</span>
          </div>
        )}
      </main>
    );
  return (
    <>
      <Head>
        <title>Modo · Everyday Store</title>
        {site.image && <link rel="preload" as="image" href={site.image} />}
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </Head>
      <dialog
        ref={registrationDialog}
        aria-labelledby="registration-success"
        className="m-auto w-96 max-w-[92vw] rounded-3xl p-8 text-center shadow-xl backdrop:bg-slate-950/50"
      >
        <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-emerald-100 text-emerald-700">
          <Check size={30} aria-hidden="true" />
        </div>
        <h2 id="registration-success" className="mt-4 text-2xl">
          Account created successfully!
        </h2>
        <p className="my-4 text-slate-600">
          Sign in with your email and password to start shopping.
        </p>
        <form method="dialog">
          <Button className="w-full">Sign in</Button>
        </form>
      </dialog>
      <div className="promo">
        <Truck size={16} />{" "}
        {db.preview || db.paymentsUnavailable
          ? "USD · Card payments currently unavailable"
          : "Free delivery on all orders"}
      </div>
      <header>
        <div className="wrap top">
          <button className="mobile" onClick={() => U(!menu)}>
            <Menu />
          </button>
          <a className="logo" href="#home">
            <ModoLogo />
          </a>
          <form
            className="search"
            onSubmit={(e) => {
              e.preventDefault();
              F(false);
              go("search");
            }}
          >
            <Search size={21} />
            <input
              placeholder="Search for products, brands and more"
              value={search}
              onChange={(e) => {
                S(e.target.value);
                F(true);
              }}
              onFocus={() => F(true)}
              onBlur={() => setTimeout(() => F(false), 200)}
            />
            {search && (
              <button type="button" onClick={() => S("")}>
                <X size={17} />
              </button>
            )}
            {focus && search && (
              <div className="suggest">
                {matches.slice(0, 5).map((p) => (
                  <a key={p.id} href={"#product/" + p.id}>
                    <img width="40" src={p.images[0]} />
                    {p.name}
                  </a>
                ))}
                {!matches.length && "No matches"}
              </div>
            )}
          </form>
          <div className="actions">
            <a href={user ? "#account" : "#login"}>
              <UserRound />
              <span>{user ? "Account" : "Sign in"}</span>
            </a>
            <a aria-label="Wishlist" href="#wishlist">
              <Heart />
              {!!wish.length && <i>{wish.length}</i>}
            </a>
            <a aria-label="Bag" href="#bag">
              <ShoppingBag />
              <i>{count}</i>
            </a>
          </div>
        </div>
        <nav className={menu ? "open" : ""}>
          <div className="wrap">
            <a href="#shop">
              <LayoutGrid size={18} /> All categories <ChevronDown size={15} />
            </a>
            {categories.map((c) => (
              <a key={c.id} href={"#category/" + c.id}>
                {c.name}
              </a>
            ))}
            <a href="#deals">
              <Tag size={17} />
              Deals
            </a>
          </div>
        </nav>
      </header>
      <main className="wrap">{content()}</main>
      <footer>
        <div className="wrap footer-inner">
          <div className="footer-brand">
            <a href="#home" className="text-2xl font-bold tracking-tight">
              modo
            </a>
            <a href={"mailto:" + site.contact}>{site.contact}</a>
          </div>
          <div className="footer-links">
            {[
              "about",
              "terms",
              "privacy",
              "returns",
              "shipping",
              "contact",
            ].map((s) => (
              <a className="capitalize" key={s} href={"#" + s}>
                {s}
              </a>
            ))}
            {site.social?.startsWith("https://") && (
              <a href={site.social}>Social</a>
            )}
          </div>
        </div>
      </footer>
      {(quick || test) && (
        <div className="overlay">
          <div className="modal">
            <button
              className="float-right"
              onClick={() => (test ? run(() => result(test)) : Q(null))}
            >
              <X />
            </button>
            {quick ? (
              detail(quick)
            ) : (
              <>
                <h2>Local payment simulation</h2>
                <p>No money will move. {money(test.amount)}</p>
                {[false, true].map((fail) => (
                  <Button
                    key={String(fail)}
                    onClick={() =>
                      run(async () => {
                        await api("pay", { id: test.id, fail });
                        await result(test);
                      })
                    }
                  >
                    {fail ? "Fail payment" : "Simulate success"}
                  </Button>
                ))}
              </>
            )}
          </div>
        </div>
      )}
      {startupError && !busy && !note && (
        <div className="toast">
          Store connection failed.{" "}
          <button onClick={() => location.reload()}>Retry</button>
        </div>
      )}
      {(busy || note) && (
        <div className="toast">{busy ? "Working…" : note}</div>
      )}
    </>
  );
}
