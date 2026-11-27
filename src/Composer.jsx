import { useEffect, useMemo, useRef, useState } from "react";
import { api, store, uid, formatBytes, EMAIL_RE } from "./api.js";
import { buildHtml, buildText } from "./emailTemplate.js";
import RecipientInput from "./RecipientInput.jsx";
import Editor from "./Editor.jsx";
import HtmlEditor, { htmlToText, stripScripts, looksLikeHtmlDocument } from "./HtmlEditor.jsx";

const MAX_TOTAL = 4 * 1024 * 1024; // 4 MB total (Netlify function body limit)

const readAsBase64 = (file) =>
  new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] || "");
    r.onerror = () => reject(new Error(`Could not read ${file.name}`));
    r.readAsDataURL(file);
  });

const fileIcon = (name) => {
  const ext = name.split(".").pop().toLowerCase();
  if (["pdf"].includes(ext)) return "PDF";
  if (["doc", "docx", "odt", "rtf"].includes(ext)) return "DOC";
  if (["xls", "xlsx", "csv"].includes(ext)) return "XLS";
  if (["ppt", "pptx"].includes(ext)) return "PPT";
  if (["png", "jpg", "jpeg", "gif", "webp", "svg"].includes(ext)) return "IMG";
  if (["zip", "rar", "7z"].includes(ext)) return "ZIP";
  return ext.slice(0, 3).toUpperCase() || "FILE";
};

const timeAgo = (ts) => {
  const s = Math.floor((Date.now() - ts) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return new Date(ts).toLocaleDateString();
};

export default function Composer({ me, onExpired, hidden, prefill, onOpenEmail, onViewAll }) {
  // per-user keys so several people can share one device
  const DRAFT_KEY = `zm_draft:${me.email}`;
  const SIG_KEY = `zm_signature:${me.email}`;
  const BRAND_KEY = `zm_branded:${me.email}`;
  const defaultSig = me.role === "admin" ? `Regards,\nTeam Zinth Labs\nzinthlabs.in` : `Regards,\n${me.name}\nZinth Labs · zinthlabs.in`;

  const draft = useMemo(() => store.get(DRAFT_KEY, {}), []);
  const [to, setTo] = useState(draft.to || []);
  const [cc, setCc] = useState(draft.cc || []);
  const [bcc, setBcc] = useState(draft.bcc || []);
  const [replyTo, setReplyTo] = useState(draft.replyTo || "");
  const [showExtra, setShowExtra] = useState(Boolean(draft.cc?.length || draft.bcc?.length || draft.replyTo));
  const [subject, setSubject] = useState(draft.subject || "");
  const [files, setFiles] = useState([]);
  const [dragging, setDragging] = useState(false);
  const [branded, setBranded] = useState(store.get(BRAND_KEY, true));
  const [signature, setSignature] = useState(store.get(SIG_KEY, defaultSig));
  const [sending, setSending] = useState(false);
  const [toast, setToast] = useState(null);
  const [recent, setRecent] = useState(null);
  const [preview, setPreview] = useState(null);
  const [bodyTick, setBodyTick] = useState(0);
  const [mode, setMode] = useState(draft.mode === "html" ? "html" : "rich"); // rich | html
  const [rawHtml, setRawHtml] = useState(draft.rawHtml || "");
  const isHtml = mode === "html";

  const editorRef = useRef(null);
  const fileInput = useRef(null);
  const idemKey = useRef(uid());

  const totalSize = files.reduce((n, f) => n + f.size, 0);
  const suggestions = useMemo(
    () => [...new Set((recent || []).flatMap((l) => [...(l.to || []), ...(l.cc || [])]))].slice(0, 40),
    [recent]
  );

  const loadRecent = () =>
    api.emails
      .list({ limit: 30 })
      .then((r) => setRecent(r.items))
      .catch((err) => (err.status === 401 ? onExpired() : setRecent([])));

  useEffect(() => {
    loadRecent();
  }, []);

  // "Send again" / "Forward" from the Sent tab
  useEffect(() => {
    if (!prefill) return;
    const hasContent = (editorRef.current?.innerText || "").trim() || rawHtml.trim() || subject.trim() || to.length;
    if (hasContent && !confirm("Replace the email you're currently writing?")) return;
    const htmlMode = prefill.mode === "html";
    setMode(htmlMode ? "html" : "rich");
    setRawHtml(htmlMode ? prefill.html || "" : "");
    setTo(prefill.to || []);
    setCc(prefill.cc || []);
    setBcc(prefill.bcc || []);
    setReplyTo(prefill.replyTo || "");
    setShowExtra(Boolean(prefill.cc?.length || prefill.bcc?.length || prefill.replyTo));
    setSubject(prefill.subject || "");
    setFiles([]);
    if (editorRef.current) editorRef.current.innerHTML = htmlMode ? "" : prefill.html || "";
    setBodyTick((n) => n + 1);
    idemKey.current = uid();
    if (prefill.note) setToast({ type: "info", msg: prefill.note });
  }, [prefill]);

  // Restore draft body once
  useEffect(() => {
    if (draft.html && editorRef.current) editorRef.current.innerHTML = draft.html;
  }, [draft]);

  // Autosave draft (text fields only; attachments are not persisted)
  useEffect(() => {
    const t = setTimeout(() => {
      store.set(DRAFT_KEY, { to, cc, bcc, replyTo, subject, html: editorRef.current?.innerHTML || "", mode, rawHtml });
    }, 400);
    return () => clearTimeout(t);
  }, [to, cc, bcc, replyTo, subject, bodyTick, mode, rawHtml]);

  // Pasting a full HTML email template into the rich editor → switch to HTML mode
  function onRichPaste(e) {
    const text = e.clipboardData.getData("text/plain");
    if (!text || !looksLikeHtmlDocument(text)) return;
    e.preventDefault();
    setRawHtml(text);
    setMode("html");
    setToast({ type: "info", msg: "That looked like HTML code — switched to HTML mode" });
  }

  function switchMode(next) {
    if (next === mode) return;
    if (next === "html" && !rawHtml.trim() && (editorRef.current?.innerText || "").trim()) {
      // carry over what was written, as a starting point
      setRawHtml(composeRichBody().html);
    }
    setMode(next);
  }

  useEffect(() => store.set(SIG_KEY, signature), [signature]);
  useEffect(() => store.set(BRAND_KEY, branded), [branded]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.type === "error" ? 7000 : 4500);
    return () => clearTimeout(t);
  }, [toast]);

  // Ctrl/Cmd + Enter to send
  useEffect(() => {
    const onKey = (e) => {
      if (hidden) return;
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        send();
      }
      if (e.key === "Escape") setPreview(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  async function addFiles(list) {
    const incoming = [...list];
    let total = totalSize;
    const added = [];
    for (const f of incoming) {
      if (total + f.size > MAX_TOTAL) {
        setToast({ type: "error", msg: `"${f.name}" skipped — attachments are limited to 4 MB total` });
        continue;
      }
      try {
        const content = await readAsBase64(f);
        added.push({ id: uid(), name: f.name, size: f.size, type: f.type, content });
        total += f.size;
      } catch (err) {
        setToast({ type: "error", msg: err.message });
      }
    }
    if (added.length) setFiles((prev) => [...prev, ...added]);
  }

  function composeRichBody() {
    const el = editorRef.current;
    const plain = el?.innerText || "";
    const bodyHtml = el?.innerHTML || "";
    return {
      html: buildHtml({ bodyHtml, signature, branded, fromName: me.fromName, fromEmail: me.fromEmail }),
      text: buildText({ plain, signature }),
      editorHtml: bodyHtml,
    };
  }

  // HTML mode: sent exactly as written (no template / signature), scripts removed
  function composeBody() {
    if (!isHtml) return composeRichBody();
    const html = stripScripts(rawHtml);
    return { html, text: htmlToText(html), editorHtml: html };
  }

  function validate() {
    const all = [...to, ...cc, ...bcc, ...(replyTo ? [replyTo] : [])];
    if (!to.length) return "Add at least one recipient";
    const bad = all.filter((e) => !EMAIL_RE.test(e));
    if (bad.length) return `Invalid email: ${bad.join(", ")}`;
    if (!subject.trim()) return "Subject is required";
    if (isHtml) {
      if (!rawHtml.trim()) return "HTML code is empty";
      if (rawHtml.length > 1024 * 1024) return "HTML is larger than 1 MB";
    } else if (!(editorRef.current?.innerText || "").trim()) return "Message body is empty";
    return null;
  }

  async function send() {
    if (sending) return;
    // let any pending chip input commit via blur first
    document.activeElement?.blur?.();
    await new Promise((r) => setTimeout(r, 0));
    const problem = validate();
    if (problem) return setToast({ type: "error", msg: problem });

    setSending(true);
    const { html, text, editorHtml } = composeBody();
    try {
      await api.send(
        {
          to,
          cc,
          bcc,
          replyTo: replyTo ? [replyTo] : [],
          subject: subject.trim(),
          html,
          text,
          mode,
          editorHtml,
          attachments: files.map((f) => ({ filename: f.name, content: f.content, contentType: f.type || undefined })),
        },
        idemKey.current
      );
      setToast({ type: "ok", msg: `Sent to ${to.length + cc.length + bcc.length} recipient(s)` });
      resetForm();
    } catch (err) {
      if (err.status === 401) {
        setToast({ type: "error", msg: err.message });
        setTimeout(onExpired, 1200);
      } else {
        setToast({ type: "error", msg: err.message });
      }
    } finally {
      setSending(false);
      loadRecent();
    }
  }

  function resetForm() {
    setTo([]);
    setCc([]);
    setBcc([]);
    setReplyTo("");
    setSubject("");
    setFiles([]);
    setRawHtml("");
    if (editorRef.current) editorRef.current.innerHTML = "";
    store.remove(DRAFT_KEY);
    idemKey.current = uid();
  }

  const pct = Math.min(100, (totalSize / MAX_TOTAL) * 100);

  return (
    <div style={hidden ? { display: "none" } : undefined}>
      <main className="grid">
        <section
          className={`panel compose ${dragging ? "dragging" : ""}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) setDragging(false);
          }}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            if (e.dataTransfer.files?.length) addFiles(e.dataTransfer.files);
          }}
        >
          <span className="corner tl" />
          <span className="corner br" />
          <div className="panel-head">
            <div className="panel-tag mono">// NEW TRANSMISSION</div>
            <button type="button" className="link-btn mono" onClick={() => setShowExtra((s) => !s)}>
              {showExtra ? "− CC / BCC / REPLY-TO" : "+ CC / BCC / REPLY-TO"}
            </button>
          </div>

          <RecipientInput label="TO" value={to} onChange={setTo} suggestions={suggestions} placeholder="name@company.com" autoFocus />
          {showExtra && (
            <>
              <RecipientInput label="CC" value={cc} onChange={setCc} suggestions={suggestions} placeholder="optional" />
              <RecipientInput label="BCC" value={bcc} onChange={setBcc} suggestions={suggestions} placeholder="optional" />
              <div className="rcpt">
                <span className="rcpt-label mono">REPLY</span>
                <div className="rcpt-box">
                  <input
                    type="email"
                    value={replyTo}
                    onChange={(e) => setReplyTo(e.target.value.trim())}
                    placeholder={`replies go to ${me.fromEmail} by default`}
                  />
                </div>
              </div>
            </>
          )}

          <div className="rcpt">
            <span className="rcpt-label mono">SUBJ</span>
            <div className="rcpt-box">
              <input
                className="subject"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Subject"
                maxLength={900}
              />
            </div>
          </div>

          <div className="mode-row">
            <div className="seg mono" role="tablist" aria-label="Message format">
              <button type="button" className={!isHtml ? "on" : ""} onClick={() => switchMode("rich")}>
                RICH TEXT
              </button>
              <button type="button" className={isHtml ? "on" : ""} onClick={() => switchMode("html")}>
                &lt;/&gt; HTML CODE
              </button>
            </div>
            {isHtml && <span className="muted small">Sent exactly as written — no template or signature added.</span>}
          </div>

          <Editor ref={editorRef} hidden={isHtml} onInput={() => setBodyTick((n) => n + 1)} onPaste={onRichPaste} />
          {isHtml && (
            <HtmlEditor value={rawHtml} onChange={setRawHtml} onError={(msg) => setToast({ type: "error", msg })} />
          )}

          <div className="attach">
            <div className="attach-head">
              <button type="button" className="btn ghost sm" onClick={() => fileInput.current?.click()}>
                ＋ Attach files
              </button>
              <span className="muted mono small hide-sm">or drop files anywhere on this panel</span>
              <span className="attach-meter mono small">
                {formatBytes(totalSize)} / 4 MB
                <span className="meter">
                  <span style={{ width: `${pct}%` }} className={pct > 85 ? "warn" : ""} />
                </span>
              </span>
              <input
                ref={fileInput}
                type="file"
                multiple
                hidden
                onChange={(e) => {
                  addFiles(e.target.files);
                  e.target.value = "";
                }}
              />
            </div>
            {files.length > 0 && (
              <ul className="files">
                {files.map((f) => (
                  <li key={f.id} className="file">
                    <span className="file-ico mono">{fileIcon(f.name)}</span>
                    <span className="file-name" title={f.name}>
                      {f.name}
                    </span>
                    <span className="muted mono small">{formatBytes(f.size)}</span>
                    <button
                      type="button"
                      className="x-btn"
                      aria-label={`Remove ${f.name}`}
                      onClick={() => setFiles((p) => p.filter((x) => x.id !== f.id))}
                    >
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="compose-foot">
            {isHtml ? (
              <span className="muted small mono">HTML · {(new Blob([rawHtml]).size / 1024).toFixed(1)} KB</span>
            ) : (
              <label className="toggle">
                <input type="checkbox" checked={branded} onChange={(e) => setBranded(e.target.checked)} />
                <span className="track">
                  <span className="thumb" />
                </span>
                <span className="small">Branded template</span>
              </label>
            )}
            <div className="foot-actions">
              <button
                type="button"
                className="btn ghost sm"
                onClick={() => {
                  if (confirm("Clear this draft?")) resetForm();
                }}
              >
                Discard
              </button>
              <button type="button" className="btn ghost sm" onClick={() => setPreview(composeBody().html)}>
                Preview
              </button>
              <button type="button" className="btn primary" disabled={sending} onClick={send}>
                {sending ? (
                  <>
                    <span className="spinner" /> Transmitting…
                  </>
                ) : (
                  <>
                    Send <kbd className="hide-sm">Ctrl ↵</kbd>
                  </>
                )}
              </button>
            </div>
          </div>

          {dragging && (
            <div className="drop-overlay mono">
              <div>DROP TO ATTACH</div>
            </div>
          )}
        </section>

        <aside className="side">
          <section className="panel">
            <div className="panel-tag mono">// SIGNATURE</div>
            <textarea
              className="sig"
              rows={4}
              value={signature}
              onChange={(e) => setSignature(e.target.value)}
              placeholder="Added to the end of every email"
            />
          </section>

          <section className="panel log">
            <div className="panel-head">
              <div className="panel-tag mono">// RECENT</div>
              <button type="button" className="link-btn mono" onClick={onViewAll}>
                VIEW ALL →
              </button>
            </div>
            {recent === null ? (
              <p className="muted small empty">Loading…</p>
            ) : recent.length === 0 ? (
              <p className="muted small empty">No emails sent yet. Everything you send is saved in the Sent tab.</p>
            ) : (
              <ul className="log-list">
                {recent.slice(0, 6).map((l) => (
                  <li key={l.key} onClick={() => onOpenEmail(l.key)} title="Open details">
                    <div className="log-top">
                      <span className="log-subj">
                        {l.status === "failed" && <span className="fail-dot" title="Failed" />}
                        {l.subject}
                      </span>
                      <span className="muted mono small">{timeAgo(l.at)}</span>
                    </div>
                    <div className="muted small log-to">
                      → {l.to.join(", ")}
                      {l.cc?.length ? ` · cc ${l.cc.length}` : ""}
                    </div>
                    {l.attachments?.length > 0 && <div className="mono small accent">⎘ {l.attachments.length} attachment(s)</div>}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </main>

      {preview && (
        <div className="modal" onClick={() => setPreview(null)}>
          <div className="modal-card panel" onClick={(e) => e.stopPropagation()}>
            <div className="panel-head">
              <div className="panel-tag mono">// PREVIEW — {subject || "(no subject)"}</div>
              <button className="btn ghost sm" onClick={() => setPreview(null)}>
                Close
              </button>
            </div>
            <iframe title="Email preview" className="preview-frame" sandbox="" srcDoc={preview} />
          </div>
        </div>
      )}

      {toast && (
        <div className={`toast ${toast.type}`} role="status" onClick={() => setToast(null)}>
          <span className="mono">{toast.type === "ok" ? "✓ SENT" : toast.type === "info" ? "→ READY" : "✕ ERROR"}</span> {toast.msg}
        </div>
      )}
    </div>
  );
}
