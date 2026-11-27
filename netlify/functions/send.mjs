import { json, getSession, sender, EMAIL_RE } from "../lib/auth.mjs";
import { saveEmail } from "../lib/history.mjs";

const MAX_RECIPIENTS = 50; // Resend limit per email
const MAX_ATTACHMENT_BYTES = 4.2 * 1024 * 1024; // Netlify request body limit is ~6 MB after base64

const toList = (v) =>
  (Array.isArray(v) ? v : String(v || "").split(/[,;\s]+/))
    .map((s) => String(s).trim())
    .filter(Boolean);

const unique = (arr) => [...new Set(arr.map((e) => e.toLowerCase()))];

export default async (req) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const session = await getSession(req);
  if (!session) return json({ error: "Session expired — please log in again" }, 401);

  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return json({ error: "Server is missing RESEND_API_KEY" }, 500);

  let body;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Request too large or malformed" }, 400);
  }

  const to = unique(toList(body.to));
  const cc = unique(toList(body.cc));
  const bcc = unique(toList(body.bcc));
  const replyTo = unique(toList(body.replyTo));
  const subject = String(body.subject || "").trim();
  const html = typeof body.html === "string" ? body.html : "";
  const text = typeof body.text === "string" ? body.text : "";

  if (!to.length) return json({ error: "Add at least one recipient" }, 400);
  const invalid = [...to, ...cc, ...bcc, ...replyTo].filter((e) => !EMAIL_RE.test(e));
  if (invalid.length) return json({ error: `Invalid email address: ${invalid.join(", ")}` }, 400);
  if (to.length + cc.length + bcc.length > MAX_RECIPIENTS)
    return json({ error: `Too many recipients (max ${MAX_RECIPIENTS} per email)` }, 400);
  if (!subject) return json({ error: "Subject is required" }, 400);
  if (subject.length > 900) return json({ error: "Subject is too long" }, 400);
  if (!html.trim() && !text.trim()) return json({ error: "Message body is empty" }, 400);

  const attachments = [];
  let totalBytes = 0;
  for (const a of Array.isArray(body.attachments) ? body.attachments : []) {
    const filename = String(a?.filename || "").trim().replace(/[\\/\r\n]/g, "_");
    const content = String(a?.content || "");
    if (!filename || !content || !/^[A-Za-z0-9+/=]+$/.test(content))
      return json({ error: `Attachment "${filename || "unnamed"}" is invalid` }, 400);
    totalBytes += Math.floor((content.length * 3) / 4);
    const item = { filename, content };
    if (a.contentType) item.content_type = String(a.contentType);
    attachments.push(item);
  }
  if (totalBytes > MAX_ATTACHMENT_BYTES) return json({ error: "Attachments exceed the 4 MB total limit" }, 413);

  const { fromEmail, fromName } = sender(session);
  const payload = {
    from: `${fromName} <${fromEmail}>`,
    to,
    subject,
    ...(html.trim() && { html }),
    ...(text.trim() && { text }),
    ...(cc.length && { cc }),
    ...(bcc.length && { bcc }),
    ...(replyTo.length && { reply_to: replyTo }),
    ...(attachments.length && { attachments }),
  };

  const headers = { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" };
  const idem = req.headers.get("x-idempotency-key");
  if (idem && /^[A-Za-z0-9-]{8,64}$/.test(idem)) headers["Idempotency-Key"] = idem;

  let res, data, error;
  try {
    res = await fetch("https://api.resend.com/emails", { method: "POST", headers, body: JSON.stringify(payload) });
    data = await res.json().catch(() => ({}));
    if (!res.ok) error = data?.message || data?.error || `Resend error (${res.status})`;
  } catch (err) {
    error = `Could not reach Resend: ${err.message}`;
  }

  // Record the send (successful or failed) in the sender's history.
  // Attachment files are not stored — only their names and sizes.
  let key = null;
  try {
    key = await saveEmail({
      id: error ? null : data.id,
      status: error ? "failed" : "sent",
      error: error || null,
      by: session.email,
      byName: session.name,
      from: payload.from,
      to,
      cc,
      bcc,
      replyTo,
      subject,
      html,
      text,
      mode: body.mode === "html" ? "html" : "rich",
      editorHtml: typeof body.editorHtml === "string" ? body.editorHtml.slice(0, 1024 * 1024) : "",
      attachments: attachments.map((a) => ({
        filename: a.filename,
        size: Math.floor((a.content.length * 3) / 4),
        contentType: a.content_type || null,
      })),
      at: Date.now(),
    });
  } catch (err) {
    console.error("history save failed:", err.message);
  }

  if (error) return json({ error, key }, !res ? 502 : res.status >= 500 ? 502 : 400);
  return json({ id: data.id, key, from: payload.from, to, cc, bcc, attachments: attachments.length });
};

export const config = { path: "/api/send" };
