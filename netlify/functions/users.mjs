import {
  json,
  getSession,
  EMAIL_RE,
  adminEmail,
  allowedDomains,
  getUser,
  saveUser,
  deleteUser,
  listUsers,
  publicUser,
  hashPassword,
  newVersion,
} from "../lib/auth.mjs";

const MIN_PASSWORD = 8;

function checkPassword(pw) {
  if (typeof pw !== "string" || pw.length < MIN_PASSWORD) return `Password must be at least ${MIN_PASSWORD} characters`;
  if (pw.length > 200) return "Password is too long";
  return null;
}

const cleanName = (n) => String(n || "").replace(/[<>"\r\n]/g, "").trim().slice(0, 80);

// Admin-only user management:
//   GET    /api/users                       → list users
//   POST   /api/users  {email,name,password} → create user
//   PATCH  /api/users  {email,name?,password?,active?} → update
//   DELETE /api/users?email=...             → delete
export default async (req) => {
  const session = await getSession(req);
  if (!session) return json({ error: "Not signed in" }, 401);
  if (session.role !== "admin") return json({ error: "Admins only" }, 403);

  try {
    if (req.method === "GET") {
      const users = (await listUsers()).map(publicUser).sort((a, b) => b.createdAt - a.createdAt);
      return json({ users, domains: allowedDomains() });
    }

    if (req.method === "DELETE") {
      const email = new URL(req.url).searchParams.get("email")?.trim().toLowerCase();
      if (!email) return json({ error: "Email is required" }, 400);
      if (!(await getUser(email))) return json({ error: "User not found" }, 404);
      await deleteUser(email);
      return json({ ok: true });
    }

    let body;
    try {
      body = await req.json();
    } catch {
      return json({ error: "Invalid request" }, 400);
    }
    const email = String(body.email || "").trim().toLowerCase();

    if (req.method === "POST") {
      const name = cleanName(body.name);
      if (!name) return json({ error: "Name is required" }, 400);
      if (!EMAIL_RE.test(email)) return json({ error: "Enter a valid email address" }, 400);
      const domain = email.split("@")[1];
      const domains = allowedDomains();
      if (domains.length && !domains.includes(domain))
        return json({ error: `Email must be on ${domains.map((d) => "@" + d).join(" or ")}` }, 400);
      if (email === adminEmail()) return json({ error: "That address is the admin account" }, 400);
      if (await getUser(email)) return json({ error: "A user with this email already exists" }, 409);
      const pwErr = checkPassword(body.password);
      if (pwErr) return json({ error: pwErr }, 400);

      const user = {
        email,
        name,
        passwordHash: await hashPassword(body.password),
        active: true,
        v: newVersion(),
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      await saveUser(user);
      return json({ user: publicUser(user) }, 201);
    }

    if (req.method === "PATCH") {
      const user = await getUser(email);
      if (!user) return json({ error: "User not found" }, 404);

      if (body.name !== undefined) {
        const name = cleanName(body.name);
        if (!name) return json({ error: "Name is required" }, 400);
        user.name = name;
      }
      if (body.password !== undefined) {
        const pwErr = checkPassword(body.password);
        if (pwErr) return json({ error: pwErr }, 400);
        user.passwordHash = await hashPassword(body.password);
        user.v = newVersion(); // log them out everywhere
      }
      if (body.active !== undefined) {
        user.active = Boolean(body.active);
        if (!user.active) user.v = newVersion();
      }
      user.updatedAt = Date.now();
      await saveUser(user);
      return json({ user: publicUser(user) });
    }

    return json({ error: "Method not allowed" }, 405);
  } catch (err) {
    return json({ error: `User storage error: ${err.message}` }, 500);
  }
};

export const config = { path: "/api/users" };
