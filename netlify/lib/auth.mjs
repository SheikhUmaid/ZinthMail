import crypto from "node:crypto";
import { getStore } from "@netlify/blobs";

const COOKIE = "zm_session";
const MAX_AGE = 60 * 60 * 24 * 7; // 7 days

export const EMAIL_RE = /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[^\s@<>(),;:"]{2,}$/;

export const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store", ...headers },
  });

export const pause = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------------- config ---------------- */

// The admin account lives in environment variables (always works, even if storage is down).
export const adminEmail = () => (process.env.LOGIN_EMAIL || "").trim().toLowerCase();

// Users may only be created on these domains (they must be verified in Resend).
export const allowedDomains = () =>
  (process.env.ALLOWED_DOMAINS || adminEmail().split("@")[1] || "")
    .split(",")
    .map((d) => d.trim().toLowerCase().replace(/^@/, ""))
    .filter(Boolean);

export function config() {
  const missing = ["LOGIN_EMAIL", "LOGIN_PASSWORD", "SESSION_SECRET"].filter((k) => !process.env[k]);
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length < 16) missing.push("SESSION_SECRET (too short)");
  return { missing };
}

function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 16) throw new Error("SESSION_SECRET is missing or shorter than 16 characters");
  return s;
}

/* ---------------- crypto helpers ---------------- */

const hmac = (data) => crypto.createHmac("sha256", secret()).update(data).digest("base64url");

export function safeEqual(a, b) {
  const ha = crypto.createHash("sha256").update(String(a)).digest();
  const hb = crypto.createHash("sha256").update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

// Changing LOGIN_PASSWORD logs the admin out everywhere.
const adminVersion = () =>
  crypto.createHash("sha256").update(`${process.env.LOGIN_PASSWORD || ""}`).digest("base64url").slice(0, 16);

export const newVersion = () => crypto.randomBytes(9).toString("base64url");

export function hashPassword(password) {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16);
    crypto.scrypt(String(password), salt, 64, (err, key) =>
      err ? reject(err) : resolve(`scrypt$${salt.toString("base64")}$${key.toString("base64")}`)
    );
  });
}

export function verifyPassword(password, stored) {
  return new Promise((resolve) => {
    const [kind, saltB64, hashB64] = String(stored || "").split("$");
    if (kind !== "scrypt" || !saltB64 || !hashB64) return resolve(false);
    const expected = Buffer.from(hashB64, "base64");
    crypto.scrypt(String(password), Buffer.from(saltB64, "base64"), expected.length, (err, key) =>
      resolve(!err && crypto.timingSafeEqual(key, expected))
    );
  });
}

/* ---------------- user store (Netlify Blobs) ---------------- */

const store = () => getStore({ name: "zm-users", consistency: "strong" });
const keyFor = (email) => `u_${Buffer.from(String(email).toLowerCase()).toString("hex")}`;

export async function getUser(email) {
  return (await store().get(keyFor(email), { type: "json" })) || null;
}

export async function saveUser(user) {
  await store().setJSON(keyFor(user.email), user);
}

export async function deleteUser(email) {
  await store().delete(keyFor(email));
}

export async function listUsers() {
  const { blobs } = await store().list();
  const users = await Promise.all(blobs.map((b) => store().get(b.key, { type: "json" })));
  return users.filter(Boolean);
}

export const publicUser = ({ passwordHash, v, ...rest }) => rest;

/* ---------------- sessions ---------------- */

export function signToken({ email, role, v }) {
  const payload = { email, role, v, exp: Math.floor(Date.now() / 1000) + MAX_AGE };
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${hmac(body)}`;
}

export const adminToken = () => signToken({ email: adminEmail(), role: "admin", v: adminVersion() });
export const userToken = (user) => signToken({ email: user.email, role: "user", v: user.v });

function readToken(req) {
  const cookie = req.headers.get("cookie") || "";
  const m = cookie.match(/(?:^|;\s*)zm_session=([^;]+)/);
  if (!m) return null;
  try {
    const [body, sig] = decodeURIComponent(m[1]).split(".");
    if (!body || !sig || !safeEqual(sig, hmac(body))) return null;
    const p = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    if (!p.exp || p.exp < Date.now() / 1000) return null;
    return p;
  } catch {
    return null;
  }
}

// Returns { email, role, name } or null. User sessions are re-checked against the store,
// so disabling a user or resetting their password logs them out immediately.
export async function getSession(req) {
  const p = readToken(req);
  if (!p) return null;
  if (p.role === "admin") {
    if (p.email !== adminEmail() || p.v !== adminVersion()) return null;
    return { email: p.email, role: "admin", name: process.env.FROM_NAME || "Admin" };
  }
  if (p.role === "user") {
    const user = await getUser(p.email).catch(() => null);
    if (!user || !user.active || user.v !== p.v) return null;
    return { email: user.email, role: "user", name: user.name };
  }
  return null;
}

const secureFlag = (req) => (new URL(req.url).protocol === "https:" ? "; Secure" : "");

export const sessionCookie = (token, req) =>
  `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${MAX_AGE}${secureFlag(req)}`;

export const clearCookie = (req) => `${COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secureFlag(req)}`;

/* ---------------- sender ---------------- */

export function sender(session) {
  if (session.role === "admin") {
    return {
      fromEmail: (process.env.FROM_EMAIL || session.email).trim(),
      fromName: (process.env.FROM_NAME || "Zinth Labs").trim(),
    };
  }
  // Users always send from their own address
  return { fromEmail: session.email, fromName: session.name || process.env.FROM_NAME || "Zinth Labs" };
}

export function profile(session) {
  return {
    email: session.email,
    role: session.role,
    name: session.name,
    ...sender(session),
    ...(session.role === "admin" && { domains: allowedDomains() }),
  };
}
