import { useState } from "react";
import { EMAIL_RE } from "./api.js";

// Chip-style email input: Enter / comma / space / paste / blur commits addresses.
export default function RecipientInput({ label, value, onChange, suggestions = [], placeholder, autoFocus }) {
  const [draft, setDraft] = useState("");
  const listId = `sugg-${label}`;

  function commit(text) {
    const parts = String(text)
      .split(/[,;\s]+/)
      .map((s) => s.trim().replace(/^<|>$/g, ""))
      .filter(Boolean);
    if (!parts.length) return;
    const existing = new Set(value.map((v) => v.toLowerCase()));
    const next = [...value];
    for (const p of parts) if (!existing.has(p.toLowerCase())) next.push(p), existing.add(p.toLowerCase());
    onChange(next);
    setDraft("");
  }

  function onKeyDown(e) {
    if (["Enter", ",", ";", " ", "Tab"].includes(e.key) && draft.trim()) {
      e.preventDefault();
      commit(draft);
    } else if (e.key === "Backspace" && !draft && value.length) {
      onChange(value.slice(0, -1));
    }
  }

  return (
    <div className="rcpt">
      <span className="rcpt-label mono">{label}</span>
      <div className="rcpt-box">
        {value.map((addr) => (
          <span key={addr} className={`chip ${EMAIL_RE.test(addr) ? "" : "bad"}`} title={EMAIL_RE.test(addr) ? addr : "Invalid email"}>
            {addr}
            <button type="button" aria-label={`Remove ${addr}`} onClick={() => onChange(value.filter((v) => v !== addr))}>
              ×
            </button>
          </span>
        ))}
        <input
          type="text"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="off"
          spellCheck={false}
          list={suggestions.length ? listId : undefined}
          value={draft}
          placeholder={value.length ? "" : placeholder}
          autoFocus={autoFocus}
          onChange={(e) => {
            const v = e.target.value;
            // mobile keyboards often don't emit key events — commit on separators too
            if (/[,;\s]/.test(v) && v.trim()) {
              const parts = v.split(/[,;\s]+/);
              const rest = /[,;\s]$/.test(v) ? "" : parts.pop();
              commit(parts.join(","));
              setDraft(rest);
            } else setDraft(v);
          }}
          onKeyDown={onKeyDown}
          onBlur={() => draft.trim() && commit(draft)}
          onPaste={(e) => {
            const t = e.clipboardData.getData("text");
            if (/[,;\s]/.test(t.trim())) {
              e.preventDefault();
              commit(t);
            }
          }}
        />
        {suggestions.length > 0 && (
          <datalist id={listId}>
            {suggestions.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        )}
      </div>
    </div>
  );
}
