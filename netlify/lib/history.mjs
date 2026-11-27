import crypto from "node:crypto";
import { getStore } from "@netlify/blobs";

// Sent-email history in Netlify Blobs.
// Key: <hex(sender email)>/<inverted timestamp>_<random>  → sorting keys ascending = newest first.
const store = () => getStore({ name: "zm-emails", consistency: "strong" });
const hex = (email) => Buffer.from(String(email).toLowerCase()).toString("hex");
const inverted = (t) => String(9999999999999 - t).padStart(13, "0");
const sortPart = (key) => key.split("/")[1] || "";

export const ownerOf = (key) => {
  try {
    return Buffer.from(String(key).split("/")[0], "hex").toString("utf8");
  } catch {
    return "";
  }
};

export async function saveEmail(record) {
  const key = `${hex(record.by)}/${inverted(record.at)}_${crypto.randomBytes(4).toString("hex")}`;
  await store().setJSON(key, { ...record, key });
  return key;
}

export const getEmail = (key) => store().get(key, { type: "json" });

// List view: drop the heavy body fields
export function summary(rec) {
  const { html, text, editorHtml, ...rest } = rec;
  return { ...rest, preview: String(text || "").replace(/\s+/g, " ").trim().slice(0, 160) };
}

const matches = (rec, q) =>
  [rec.subject, rec.text, rec.by, rec.byName, ...(rec.to || []), ...(rec.cc || []), ...(rec.bcc || []), ...(rec.attachments || []).map((a) => a.filename)]
    .join(" ")
    .toLowerCase()
    .includes(q);

export async function listEmails({ owner, all = false, limit = 30, cursor = 0, q = "" }) {
  const { blobs } = await store().list(all ? {} : { prefix: `${hex(owner)}/` });
  const keys = blobs.map((b) => b.key).sort((a, b) => (sortPart(a) < sortPart(b) ? -1 : 1));
  const query = q.trim().toLowerCase();

  if (query) {
    // Search: scan the most recent 500 emails
    const recs = (await Promise.all(keys.slice(0, 500).map(getEmail))).filter(Boolean);
    const hits = recs.filter((r) => matches(r, query));
    return { items: hits.slice(cursor, cursor + limit).map(summary), total: hits.length, next: cursor + limit < hits.length ? cursor + limit : null };
  }

  const page = keys.slice(cursor, cursor + limit);
  const items = (await Promise.all(page.map(getEmail))).filter(Boolean).map(summary);
  return { items, total: keys.length, next: cursor + limit < keys.length ? cursor + limit : null };
}
