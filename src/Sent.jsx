import { useEffect, useRef, useState } from "react";
import { api, formatBytes, copyText } from "./api.js";
import { escapeHtml } from "./emailTemplate.js";

const EVENTS = {
  queued: ["Queued", ""],
  scheduled: ["Scheduled", ""],
  sent: ["Sent", ""],
  delivered: ["Delivered", "ok"],
  opened: ["Opened", "ok"],
  clicked: ["Clicked", "ok"],
  delivery_delayed: ["Delayed", "warn"],
  bounced: ["Bounced", "bad"],
  complained: ["Marked spam", "bad"],
  failed: ["Failed", "bad"],
  canceled: ["Canceled", "bad"],
};

const fmtDate = (t) =>
  new Date(t).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

const shortDate = (t) => {
  const d = new Date(t);
  const today = new Date();
  if (d.toDateString() === today.toDateString()) return d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short" });
};

const bodyForEditing = (rec) =>
  rec.mode === "html" ? rec.html || rec.editorHtml || "" : rec.editorHtml || escapeHtml(rec.text || "").replace(/\n/g, "<br>");

// Put a block right after <body …> in a full HTML document (or at the start otherwise)
const insertAtBodyStart = (html, block) =>
  /<body[^>]*>/i.test(html) ? html.replace(/<body[^>]*>/i, (m) => m + block) : block + html;

export default function Sent({ me, openKey, onPrefill, onExpired }) {
  const isAdmin = me.role === "admin";
  const [scope, setScope] = useState("mine");
  const [q, setQ] = useState("");
  const [list, setList] = useState({ items: null, next: null, total: 0 });
  const [loadingMore, setLoadingMore] = useState(false);
  const [selected, setSelected] = useState(openKey || null);
  const [detail, setDetail] = useState(null);
  const [detailErr, setDetailErr] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [note, setNote] = useState("");
  const reqId = useRef(0);

  const handle = (err) => (err.status === 401 ? onExpired() : err.message);

  // Load list (debounced on search)
  useEffect(() => {
    const id = ++reqId.current;
    const t = setTimeout(async () => {
      try {
        const res = await api.emails.list({ q, scope: scope === "all" ? "all" : undefined });
        if (id === reqId.current) setList(res);
      } catch (err) {
        if (id === reqId.current) setList({ items: [], next: null, total: 0, error: handle(err) });
      }
    }, q ? 300 : 0);
    return () => clearTimeout(t);
  }, [q, scope]);

  useEffect(() => {
    if (openKey) setSelected(openKey);
  }, [openKey]);

  // Load the selected email
  useEffect(() => {
    if (!selected) return setDetail(null);
    let live = true;
    setDetail(null);
    setDetailErr("");
    api.emails
      .get(selected)
      .then((d) => live && setDetail(d))
      .catch((err) => live && setDetailErr(handle(err)));
    return () => {
      live = false;
    };
  }, [selected]);

  async function loadMore() {
    if (list.next == null) return;
    setLoadingMore(true);
    try {
      const res = await api.emails.list({ q, scope: scope === "all" ? "all" : undefined, cursor: list.next });
      setList((l) => ({ ...res, items: [...l.items, ...res.items] }));
    } catch (err) {
      handle(err);
    } finally {
      setLoadingMore(false);
    }
  }

  async function refreshStatus() {
    setRefreshing(true);
    try {
      setDetail(await api.emails.get(selected));
    } catch (err) {
      setDetailErr(handle(err));
    } finally {
      setRefreshing(false);
    }
  }

  function sendAgain() {
    onPrefill({
      to: detail.to,
      cc: detail.cc,
      bcc: detail.bcc,
      replyTo: detail.replyTo?.[0] || "",
      subject: detail.subject,
      mode: detail.mode,
      html: bodyForEditing(detail),
      note: detail.attachments?.length ? "Loaded into composer — re-attach the files before sending" : "Loaded into composer",
    });
  }

  function forward() {
    const header =
      `<p><br></p><p>---------- Forwarded message ----------<br>` +
      `From: ${escapeHtml(detail.from)}<br>Date: ${escapeHtml(fmtDate(detail.at))}<br>` +
      `Subject: ${escapeHtml(detail.subject)}<br>To: ${escapeHtml(detail.to.join(", "))}</p>`;
    const isHtml = detail.mode === "html";
    const htmlHeader = `<div style="font-family:Arial,sans-serif;font-size:13px;color:#555;padding:12px 16px;border-bottom:1px solid #ddd;">${header}</div>`;
    onPrefill({
      to: [],
      subject: /^fwd:/i.test(detail.subject) ? detail.subject : `Fwd: ${detail.subject}`,
      mode: detail.mode,
      html: isHtml ? insertAtBodyStart(bodyForEditing(detail), htmlHeader) : header + bodyForEditing(detail),
      note: detail.attachments?.length ? "Forward ready — re-attach the files before sending" : "Forward ready — add recipients",
    });
  }

  const delivery = detail?.delivery;
  const ev = detail?.status === "failed" ? EVENTS.failed : delivery?.event ? EVENTS[delivery.event] || [delivery.event, ""] : EVENTS.sent;

  return (
    <main className={`sent-grid ${selected ? "has-detail" : ""}`}>
      {/* ---------- list ---------- */}
      <section className="panel sent-list">
        <div className="panel-head">
          <div className="panel-tag mono">
            // SENT {list.items ? `(${list.total})` : ""}
          </div>
          {isAdmin && (
            <div className="seg mono">
              <button className={scope === "mine" ? "on" : ""} onClick={() => setScope("mine")}>
                MINE
              </button>
              <button className={scope === "all" ? "on" : ""} onClick={() => setScope("all")}>
                EVERYONE
              </button>
            </div>
          )}
        </div>
        <input
          className="search"
          type="search"
          placeholder="Search subject, recipient, text, file…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />

        {list.items === null ? (
          <p className="muted small empty">Loading…</p>
        ) : list.error ? (
          <div className="alert error">{list.error}</div>
        ) : list.items.length === 0 ? (
          <p className="muted small empty">{q ? "No emails match your search." : "Nothing sent yet."}</p>
        ) : (
          <ul className="mail-list">
            {list.items.map((m) => (
              <li key={m.key} className={selected === m.key ? "on" : ""} onClick={() => setSelected(m.key)}>
                <div className="mail-top">
                  <span className="mail-to">
                    {m.status === "failed" && <span className="fail-dot" title="Failed" />}
                    {scope === "all" ? `${m.byName || m.by} → ` : "To: "}
                    {m.to.join(", ")}
                  </span>
                  <span className="muted mono small">{shortDate(m.at)}</span>
                </div>
                <div className="mail-subj">{m.subject}</div>
                <div className="muted small mail-prev">
                  {m.attachments?.length > 0 && <span className="accent mono">⎘{m.attachments.length} </span>}
                  {m.preview}
                </div>
              </li>
            ))}
          </ul>
        )}
        {list.next != null && (
          <button className="btn ghost sm block more" disabled={loadingMore} onClick={loadMore}>
            {loadingMore ? "Loading…" : "Load more"}
          </button>
        )}
      </section>

      {/* ---------- detail ---------- */}
      <section className="panel sent-detail">
        {!selected ? (
          <div className="detail-empty muted">
            <div className="mono small">// SELECT AN EMAIL</div>
            <p>Pick an email on the left to see who it went to, when, attachments, delivery status and the full message.</p>
          </div>
        ) : detailErr ? (
          <>
            <button className="link-btn mono back" onClick={() => setSelected(null)}>
              ← BACK
            </button>
            <div className="alert error">{detailErr}</div>
          </>
        ) : !detail ? (
          <p className="muted small empty">Loading email…</p>
        ) : (
          <>
            <button className="link-btn mono back" onClick={() => setSelected(null)}>
              ← BACK
            </button>
            <div className="detail-head">
              <h2>{detail.subject}</h2>
              <div className="detail-status">
                <span className={`pill mono ${ev[1]}`}>{ev[0].toUpperCase()}</span>
                {detail.status !== "failed" && detail.id && (
                  <button className="link-btn mono" disabled={refreshing} onClick={refreshStatus}>
                    {refreshing ? "CHECKING…" : "↻ REFRESH"}
                  </button>
                )}
              </div>
            </div>
            {delivery?.note && <p className="muted small">{delivery.note}</p>}
            {detail.error && <div className="alert error">Not sent: {detail.error}</div>}

            <dl className="meta">
              <dt>From</dt>
              <dd>{detail.from}</dd>
              <dt>To</dt>
              <dd>{detail.to.join(", ")}</dd>
              {detail.cc?.length > 0 && (
                <>
                  <dt>Cc</dt>
                  <dd>{detail.cc.join(", ")}</dd>
                </>
              )}
              {detail.bcc?.length > 0 && (
                <>
                  <dt>Bcc</dt>
                  <dd>{detail.bcc.join(", ")}</dd>
                </>
              )}
              {detail.replyTo?.length > 0 && (
                <>
                  <dt>Reply-To</dt>
                  <dd>{detail.replyTo.join(", ")}</dd>
                </>
              )}
              <dt>Date</dt>
              <dd>{fmtDate(detail.at)}</dd>
              {isAdmin && detail.by !== me.email && (
                <>
                  <dt>Sent by</dt>
                  <dd>
                    {detail.byName} ({detail.by})
                  </dd>
                </>
              )}
              {detail.id && (
                <>
                  <dt>Resend ID</dt>
                  <dd>
                    <button
                      className="id-btn mono"
                      title="Copy"
                      onClick={async () => setNote((await copyText(detail.id)) ? "ID copied" : "")}
                    >
                      {detail.id}
                    </button>
                    {note && <span className="muted small"> {note}</span>}
                  </dd>
                </>
              )}
            </dl>

            {detail.attachments?.length > 0 && (
              <div className="detail-files">
                <div className="label mono">ATTACHMENTS ({detail.attachments.length})</div>
                <ul className="files">
                  {detail.attachments.map((a, i) => (
                    <li key={i} className="file">
                      <span className="file-ico mono">{(a.filename.split(".").pop() || "FILE").slice(0, 4).toUpperCase()}</span>
                      <span className="file-name" title={a.filename}>
                        {a.filename}
                      </span>
                      <span className="muted mono small">{formatBytes(a.size)}</span>
                    </li>
                  ))}
                </ul>
                <p className="muted small">File names and sizes are saved; the files themselves are not stored.</p>
              </div>
            )}

            <div className="detail-actions">
              <button className="btn primary sm" onClick={sendAgain}>
                Send again
              </button>
              <button className="btn ghost sm" onClick={forward}>
                Forward
              </button>
            </div>

            <iframe
              title="Email body"
              className="body-frame"
              sandbox=""
              srcDoc={detail.html || `<pre style="font-family:Arial;white-space:pre-wrap">${escapeHtml(detail.text || "")}</pre>`}
            />
          </>
        )}
      </section>
    </main>
  );
}
