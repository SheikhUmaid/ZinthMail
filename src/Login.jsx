import { useState } from "react";
import { api } from "./api.js";
import Logo from "./Logo.jsx";

export default function Login({ onLogin }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const me = await api.login(email.trim(), password);
      onLogin(me);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <div className="login-wrap">
      <div className="login-side">
        <Logo size="lg" />
        <h1 className="login-headline">
          Secure
          <br />
          <span className="accent">outbound</span>
          <br />
          transmissions.
        </h1>
        <p className="muted">Private mail console for Zinth Labs. Authorised operators only.</p>
        <div className="login-stats mono">
          <span>
            <i className="dot live" /> RESEND UPLINK
          </span>
          <span>TLS · HTTPONLY SESSION</span>
        </div>
      </div>

      <form className={`panel login-card ${error ? "shake" : ""}`} onSubmit={submit} key={error}>
        <span className="corner tl" />
        <span className="corner br" />
        <div className="panel-tag mono">// AUTHENTICATE</div>
        <h2>Operator login</h2>

        <label className="field">
          <span className="label mono">EMAIL</span>
          <input
            type="email"
            autoComplete="username"
            placeholder="onboarding@zinthlabs.in"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoFocus
          />
        </label>

        <label className="field">
          <span className="label mono">PASSWORD</span>
          <div className="input-row">
            <input
              type={show ? "text" : "password"}
              autoComplete="current-password"
              placeholder="••••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            <button type="button" className="ghost-btn mono" onClick={() => setShow((s) => !s)}>
              {show ? "HIDE" : "SHOW"}
            </button>
          </div>
        </label>

        {error && <div className="alert error">{error}</div>}

        <button className="btn primary block" disabled={busy}>
          {busy ? "Verifying…" : "Enter console →"}
        </button>
      </form>
    </div>
  );
}
