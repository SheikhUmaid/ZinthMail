import { json, clearCookie } from "../lib/auth.mjs";

export default async (req) => json({ ok: true }, 200, { "set-cookie": clearCookie(req) });

export const config = { path: "/api/logout" };
