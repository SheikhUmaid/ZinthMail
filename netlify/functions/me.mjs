import { json, getSession, profile } from "../lib/auth.mjs";

export default async (req) => {
  const session = await getSession(req);
  if (!session) return json({ error: "Not signed in" }, 401);
  return json(profile(session));
};

export const config = { path: "/api/me" };
