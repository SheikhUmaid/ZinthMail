import {
  json,
  pause,
  adminEmail,
  safeEqual,
  adminToken,
  userToken,
  sessionCookie,
  profile,
  getUser,
  verifyPassword,
  config as envConfig,
} from "../lib/auth.mjs";

const fail = async () => {
  await pause(700); // slow down guessing
  return json({ error: "Invalid email or password" }, 401);
};

export default async (req) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const { missing } = envConfig();
  if (missing.length) return json({ error: `Server not configured. Missing: ${missing.join(", ")}` }, 500);

  let body;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid request" }, 400);
  }

  const email = String(body?.email || "").trim().toLowerCase();
  const password = String(body?.password || "");
  if (!email || !password) return fail();

  // Admin (from environment variables)
  if (safeEqual(email, adminEmail())) {
    if (!safeEqual(password, process.env.LOGIN_PASSWORD)) return fail();
    const session = { email: adminEmail(), role: "admin", name: process.env.FROM_NAME || "Admin" };
    return json(profile(session), 200, { "set-cookie": sessionCookie(adminToken(), req) });
  }

  // Regular user (from the user store)
  let user;
  try {
    user = await getUser(email);
  } catch (err) {
    return json({ error: `User storage unavailable: ${err.message}` }, 500);
  }
  if (!user || !(await verifyPassword(password, user.passwordHash))) return fail();
  if (!user.active) {
    await pause(700);
    return json({ error: "This account is disabled. Contact your admin." }, 403);
  }

  const session = { email: user.email, role: "user", name: user.name };
  return json(profile(session), 200, { "set-cookie": sessionCookie(userToken(user), req) });
};

export const config = { path: "/api/login" };
