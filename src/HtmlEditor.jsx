import { useEffect, useRef, useState } from "react";

const SAMPLE = `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#f4f4f5;font-family:Arial,sans-serif;">
    <table width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:8px;">
      <tr>
        <td style="padding:28px;">
          <h1 style="margin:0 0 12px;color:#111;">Hello!</h1>
          <p style="color:#444;line-height:1.6;">Paste or write your HTML email here.</p>
          <a href="https://zinthlabs.in" style="display:inline-block;padding:12px 20px;background:#FF5F00;color:#fff;text-decoration:none;border-radius:6px;">Visit us</a>
        </td>
      </tr>
    </table>
  </body>
</html>`;

// Raw HTML editor: code on the left, live preview on the right.
export default function HtmlEditor({ value, onChange, onError }) {
  const fileRef = useRef(null);
  const [debounced, setDebounced] = useState(value);
  const [layout, setLayout] = useState("split"); // split | code | preview

  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), 250);
    return () => clearTimeout(t);
  }, [value]);

  function loadFile(file) {
    if (!file) return;
    if (!/\.html?$/i.test(file.name) && file.type !== "text/html") return onError?.("Choose an .html file");
    if (file.size > 1024 * 1024) return onError?.("HTML file is larger than 1 MB");
    const r = new FileReader();
    r.onload = () => onChange(String(r.result));
    r.onerror = () => onError?.(`Could not read ${file.name}`);
    r.readAsText(file);
  }

  const hasScripts = /<script[\s>]/i.test(value);
  const hasDataImages = /src=["']data:image/i.test(value);

  return (
    <div className="html-editor">
      <div className="toolbar html-toolbar">
        <button type="button" className="tbtn wide" onClick={() => fileRef.current?.click()}>
          ⇪ Upload .html
        </button>
        {!value.trim() && (
          <button type="button" className="tbtn wide" onClick={() => onChange(SAMPLE)}>
            Insert sample
          </button>
        )}
        {value.trim() && (
          <button
            type="button"
            className="tbtn wide"
            onClick={() => {
              if (confirm("Clear the HTML code?")) onChange("");
            }}
          >
            Clear
          </button>
        )}
        <span className="tspacer" />
        <div className="seg mono">
          {[
            ["split", "SPLIT"],
            ["code", "CODE"],
            ["preview", "PREVIEW"],
          ].map(([id, label]) => (
            <button key={id} type="button" className={layout === id ? "on" : ""} onClick={() => setLayout(id)}>
              {label}
            </button>
          ))}
        </div>
        <input
          ref={fileRef}
          type="file"
          accept=".html,.htm,text/html"
          hidden
          onChange={(e) => {
            loadFile(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </div>

      <div className={`html-panes ${layout}`}>
        {layout !== "preview" && (
          <textarea
            className="html-code mono"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={(e) => {
              // Tab inserts two spaces instead of leaving the field
              if (e.key === "Tab" && !e.shiftKey) {
                e.preventDefault();
                const el = e.currentTarget;
                const { selectionStart: s, selectionEnd: end } = el;
                const next = value.slice(0, s) + "  " + value.slice(end);
                onChange(next);
                requestAnimationFrame(() => el.setSelectionRange(s + 2, s + 2));
              }
            }}
            onDrop={(e) => {
              const f = e.dataTransfer.files?.[0];
              if (f && /\.html?$/i.test(f.name)) {
                e.preventDefault();
                e.stopPropagation();
                loadFile(f);
              }
            }}
            placeholder="Paste your HTML email code here, or upload an .html file…"
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
          />
        )}
        {layout !== "code" && (
          <div className="html-preview">
            {debounced.trim() ? (
              <iframe title="HTML preview" sandbox="" srcDoc={debounced} />
            ) : (
              <div className="html-empty muted small mono">LIVE PREVIEW</div>
            )}
          </div>
        )}
      </div>

      {(hasScripts || hasDataImages) && (
        <div className="html-warn small">
          {hasScripts && <div>⚠ &lt;script&gt; tags will be removed — email apps never run them.</div>}
          {hasDataImages && <div>⚠ Embedded (base64) images are blocked by Gmail. Use hosted image URLs instead.</div>}
        </div>
      )}
    </div>
  );
}

// Plain-text fallback for email apps that can't show HTML
export function htmlToText(html) {
  try {
    const doc = new DOMParser().parseFromString(html, "text/html");
    doc.querySelectorAll("script, style, head, title").forEach((n) => n.remove());
    doc.querySelectorAll("a[href]").forEach((a) => {
      const href = a.getAttribute("href");
      if (href && /^https?:/i.test(href) && !a.textContent.includes(href)) a.append(` (${href})`);
    });
    doc.querySelectorAll("br").forEach((n) => n.replaceWith("\n"));
    doc.querySelectorAll("p, div, tr, h1, h2, h3, h4, li, table").forEach((n) => n.append("\n"));
    return (doc.body?.textContent || "")
      .replace(/[ \t ]+/g, " ")
      .replace(/ *\n */g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  } catch {
    return "";
  }
}

export const stripScripts = (html) => html.replace(/<script\b[\s\S]*?<\/script\s*>/gi, "");

export const looksLikeHtmlDocument = (text) =>
  /^\s*(<!doctype html|<html[\s>]|<table[\s>]|<body[\s>])/i.test(text) ||
  (/<(table|td|div|p)[\s>]/i.test(text) && /style\s*=/.test(text) && text.trim().startsWith("<"));
