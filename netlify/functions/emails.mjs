import { json, getSession } from "../lib/auth.mjs";
import { listEmails, getEmail, ownerOf } from "../lib/history.mjs";

// GET /api/emails                    → your sent emails (newest first)
//     ?cursor=30&q=invoice           → paging / search
//     ?scope=all                     → everyone's emails (admin only)
// GET /api/emails?key=<key>          → one email in full + live delivery status from Resend
export default async (req) => {
  if (req.method !== "GET") return json({ error: "Method not allowed" }, 405);
  const session = await getSession(req);
  if (!session) return json({ error: "Not signed in" }, 401);

  const url = new URL(req.url);
  const key = url.searchParams.get("key");

  try {
    if (key) {
      if (session.role !== "admin" && ownerOf(key) !== session.email.toLowerCase())
        return json({ error: "Email not found" }, 404);
      const rec = await getEmail(key);
      if (!rec) return json({ error: "Email not found" }, 404);
      return json({ ...rec, delivery: await deliveryStatus(rec.id) });
    }

    const all = url.searchParams.get("scope") === "all";
    if (all && session.role !== "admin") return json({ error: "Admins only" }, 403);
    const limit = Math.min(Math.max(Number(url.searchParams.get("limit")) || 30, 1), 100);
    const cursor = Math.max(Number(url.searchParams.get("cursor")) || 0, 0);
    const q = (url.searchParams.get("q") || "").slice(0, 100);
    return json(await listEmails({ owner: session.email, all, limit, cursor, q }));
  } catch (err) {
    return json({ error: `History storage error: ${err.message}` }, 500);
  }
};

// Live status (delivered / opened / bounced …). Needs a Resend key with "Full access".
async function deliveryStatus(id) {
  if (!id || !process.env.RESEND_API_KEY) return null;
  try {
    const res = await fetch(`https://api.resend.com/emails/${encodeURIComponent(id)}`, {
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}` },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const restricted = res.status === 401 || res.status === 403;
      return {
        event: null,
        note: restricted
          ? "Live status needs a Resend API key with Full access"
          : data?.message || `Status unavailable (${res.status})`,
      };
    }
    return { event: data.last_event || null, checkedAt: Date.now() };
  } catch (err) {
    return { event: null, note: `Could not reach Resend: ${err.message}` };
  }
}

export const config = { path: "/api/emails" };
