import { contact } from "./contact.mjs";

// Preview only. This profile cannot authorize server requests.
const encode = (s) => new TextEncoder().encode(s);
const random = (n) => crypto.getRandomValues(new Uint8Array(n));
async function derive(password, salt) {
  const material = await crypto.subtle.importKey(
    "raw",
    encode(password),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: 600000, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}
export async function browserProfile(action, fields) {
  const email = fields.email.trim().toLowerCase();
  const id =
    "modo-browser-" +
    Array.from(
      new Uint8Array(await crypto.subtle.digest("SHA-256", encode(email))),
    ).join("-");
  const stored = localStorage.getItem(id);
  if (action === "register") {
    if (stored || email === "testcashfreelogin@gmail.com")
      throw Error("This account already exists. Sign in instead.");
    if (fields.password.length < 10 || !fields.name.trim())
      throw Error("Enter your name and at least 10 password characters.");
    const data = contact(fields);
    if (!data) throw Error("Check your mobile number and country.");
    const salt = random(16),
      iv = random(12);
    const encrypted = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: encode(email) },
      await derive(fields.password, salt),
      encode(JSON.stringify({ email, name: fields.name.trim(), data })),
    );
    localStorage.setItem(
      id,
      JSON.stringify({
        salt: [...salt],
        iv: [...iv],
        body: [...new Uint8Array(encrypted)],
      }),
    );
    return {};
  }
  if (!stored) return null;
  try {
    const { salt, iv, body } = JSON.parse(stored);
    const bytes = await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: new Uint8Array(iv),
        additionalData: encode(email),
      },
      await derive(fields.password, new Uint8Array(salt)),
      new Uint8Array(body),
    );
    sessionStorage.setItem(
      "modo-browser-session",
      new TextDecoder().decode(bytes),
    );
    return { review: true };
  } catch {
    throw Error("Incorrect email or password.");
  }
}
