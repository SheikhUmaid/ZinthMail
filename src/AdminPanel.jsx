import { useEffect, useState } from "react";
import { api, generatePassword, copyText } from "./api.js";

export default function AdminPanel({ me, onExpired }) {
  const domains = me.domains || [];
  const oneDomain = domains.length === 1 ? domains[0] : null;

  const [users, setUsers] = useState(null);
  const [name, setName] = useState("");
  const [local, setLocal] = useState("");
  const [password, setPassword] = useState(generatePassword());
  const [showPw, setShowPw] = useState(true);
  const [busy, setBusy] = useState(false);
  const [rowBusy, setRowBusy] = useState("");
  const [creds, setCreds] = useState(null); // { title, email, password }
  const [toast, setToast] = useState(null);

  const fail = (err) => {
    if (err.status === 401) return onExpired();
    setToast({ type: "error", msg: err.message });
  };

  async function load() {
    try {
      const res = await api.users.list();
      setUsers(res.users);
    } catch (err) {
      setUsers([]);
      fail(err);
    }
  }

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.type === "error" ? 7000 : 4000);
    return () => clearTimeout(t);
  }, [toast]);

  const email = oneDomain ? `${local.trim().toLowerCase()}@${oneDomain}` : local.trim().toLowerCase();

  async function create(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      const { user } = await api.users.create({ name: name.trim(), email, password });
      setUsers((u) => [user, ...(u || [])]);
      setCreds({ title: `Account created for ${user.name}`, email: user.email, password });
      setName("");
      setLocal("");
      setPassword(generatePassword());
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  }

  async function update(u, patch, okMsg) {
    setRowBusy(u.email);
    try {
      const { user } = await api.users.update({ email: u.email, ...patch });
      setUsers((list) => list.map((x) => (x.email === u.email ? user : x)));
      if (okMsg) setToast({ type: "ok", msg: okMsg });
      return true;
    } catch (err) {
      fail(err);
      return false;
    } finally {
      setRowBusy("");
    }
  }

  async function resetPassword(u) {
    if (!confirm(`Reset the password for ${u.email}? They will be logged out.`)) return;
    const pw = generatePassword();
    if (await update(u, { password: pw })) setCreds({ title: `New password for ${u.name}`, email: u.email, password: pw });
  }

  async function remove(u) {
    if (!confirm(`Delete ${u.email}? They will no longer be able to log in. This cannot be undone.`)) return;
    setRowBusy(u.email);
    try {
      await api.users.remove(u.email);
      setUsers((list) => list.filter((x) => x.email !== u.email));
      setToast({ type: "ok", msg: `${u.email} deleted` });
    } catch (err) {
      fail(err);
    } finally {
      setRowBusy("");
    }
  }

  const credsText = creds
    ? `Zinth Mail login\nURL: ${window.location.origin}\nEmail: ${creds.email}\nPassword: ${creds.password}`
    : "";

  return (
    <main className="admin-grid">
      <section className="panel">
        <span className="corner tl" />
        <span className="corner br" />
        <div className="panel-tag mono">// ADD USER</div>
        <form onSubmit={create}>
          <label className="field">
            <span className="label mono">FULL NAME</span>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Rohit Sharma" required maxLength={80} />
          </label>

          <label className="field">
            <span className="label mono">EMAIL (THEY SEND FROM THIS)</span>
            {oneDomain ? (
              <div className="suffix-input">
                <input
                  value={local}
                  onChange={(e) => setLocal(e.target.value.replace(/[@\s]/g, ""))}
                  placeholder="rohit"
                  required
                  autoCapitalize="off"
                  spellCheck={false}
                />
                <span className="mono">@{oneDomain}</span>
              </div>
            ) : (
              <input
                type="email"
                value={local}
                onChange={(e) => setLocal(e.target.value)}
                placeholder={`rohit@${domains[0] || "zinthlabs.in"}`}
                required
              />
            )}
          </label>

          <label className="field">
            <span className="label mono">PASSWORD</span>
            <div className="input-row wide">
              <input
                type={showPw ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                minLength={8}
                required
                className="mono"
                autoComplete="new-password"
              />
              <div className="input-actions">
                <button type="button" className="ghost-btn mono" onClick={() => setShowPw((s) => !s)}>
                  {showPw ? "HIDE" : "SHOW"}
                </button>
                <button type="button" className="ghost-btn mono" onClick={() => setPassword(generatePassword())}>
                  NEW
                </button>
              </div>
            </div>
          </label>

          <button className="btn primary block" disabled={busy}>
            {busy ? "Creating…" : "Create user"}
          </button>
          <p className="muted small hint">
            New users log in on the same page and can only send from their own address. Domains must be verified in Resend.
          </p>
        </form>

        {creds && (
          <div className="creds">
            <div className="panel-tag mono">// {creds.title.toUpperCase()}</div>
            <pre className="mono">{credsText}</pre>
            <div className="creds-actions">
              <button
                type="button"
                className="btn primary sm"
                onClick={async () =>
                  setToast(
                    (await copyText(credsText))
                      ? { type: "ok", msg: "Login details copied — share them privately" }
                      : { type: "error", msg: "Could not copy — select the text and copy it manually" }
                  )
                }
              >
                Copy login details
              </button>
              <button type="button" className="btn ghost sm" onClick={() => setCreds(null)}>
                Done
              </button>
            </div>
            <p className="muted small">This password is shown only once. It is stored encrypted (hashed).</p>
          </div>
        )}
      </section>

      <section className="panel">
        <div className="panel-head">
          <div className="panel-tag mono">// USERS {users ? `(${users.length})` : ""}</div>
          <button type="button" className="link-btn mono" onClick={load}>
            REFRESH
          </button>
        </div>

        <div className="user-row admin-row">
          <span className="avatar">{(me.fromName || "A")[0]}</span>
          <div className="user-info">
            <div className="user-name">
              {me.fromName} <span className="pill mono">ADMIN · YOU</span>
            </div>
            <div className="muted small">{me.email}</div>
          </div>
        </div>

        {users === null ? (
          <p className="muted small empty">Loading users…</p>
        ) : users.length === 0 ? (
          <p className="muted small empty">No users yet. Add your first teammate on the left.</p>
        ) : (
          <ul className="user-list">
            {users.map((u) => (
              <li key={u.email} className={`user-row ${u.active ? "" : "off"}`}>
                <span className="avatar">{u.name[0]}</span>
                <div className="user-info">
                  <div className="user-name">
                    {u.name}{" "}
                    <span className={`pill mono ${u.active ? "ok" : "bad"}`}>{u.active ? "ACTIVE" : "DISABLED"}</span>
                  </div>
                  <div className="muted small">
                    {u.email} · added {new Date(u.createdAt).toLocaleDateString()}
                  </div>
                </div>
                <div className="user-actions">
                  <button className="btn ghost sm" disabled={rowBusy === u.email} onClick={() => resetPassword(u)}>
                    Reset password
                  </button>
                  <button
                    className="btn ghost sm"
                    disabled={rowBusy === u.email}
                    onClick={() =>
                      update(u, { active: !u.active }, u.active ? `${u.email} disabled and logged out` : `${u.email} enabled`)
                    }
                  >
                    {u.active ? "Disable" : "Enable"}
                  </button>
                  <button className="btn ghost sm danger" disabled={rowBusy === u.email} onClick={() => remove(u)}>
                    Delete
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {toast && (
        <div className={`toast ${toast.type}`} role="status" onClick={() => setToast(null)}>
          <span className="mono">{toast.type === "ok" ? "✓ DONE" : "✕ ERROR"}</span> {toast.msg}
        </div>
      )}
    </main>
  );
}
