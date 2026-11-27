import { useEffect, useState } from "react";
import { api } from "./api.js";
import Login from "./Login.jsx";
import Composer from "./Composer.jsx";
import Sent from "./Sent.jsx";
import AdminPanel from "./AdminPanel.jsx";
import Logo from "./Logo.jsx";

export default function App() {
  const [state, setState] = useState({ status: "loading" });
  const [view, setView] = useState("compose");
  const [openKey, setOpenKey] = useState(null); // email to open in the Sent tab
  const [prefill, setPrefill] = useState(null); // email to load into the composer

  useEffect(() => {
    api
      .me()
      .then((me) => setState({ status: "in", me }))
      .catch(() => setState({ status: "out" }));
  }, []);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [view]);

  if (state.status === "loading")
    return (
      <div className="boot">
        <span className="boot-dot" /> INITIALISING UPLINK…
      </div>
    );

  if (state.status === "out")
    return (
      <Login
        onLogin={(me) => {
          setView("compose");
          setOpenKey(null);
          setState({ status: "in", me });
        }}
      />
    );

  const { me } = state;
  const isAdmin = me.role === "admin";
  const logout = async () => {
    await api.logout().catch(() => {});
    setState({ status: "out" });
  };
  const expired = () => setState({ status: "out" });

  const tabs = [
    ["compose", "COMPOSE"],
    ["sent", "SENT"],
    ...(isAdmin ? [["users", "USERS"]] : []),
  ];

  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-left">
          <Logo />
          <nav className="tabs mono">
            {tabs.map(([id, label]) => (
              <button
                key={id}
                className={view === id ? "on" : ""}
                onClick={() => {
                  if (id === "sent") setOpenKey(null);
                  setView(id);
                }}
              >
                {label}
              </button>
            ))}
          </nav>
        </div>
        <div className="topbar-right">
          <div className="sender-pill mono" title="Your emails are sent from this address">
            <i className="dot live" />
            <span className="hide-sm">{isAdmin ? "ADMIN" : "FROM"}</span> {me.fromName} &lt;{me.fromEmail}&gt;
          </div>
          <button className="btn ghost sm" onClick={logout}>
            Log out
          </button>
        </div>
      </header>

      {/* Composer stays mounted so a half-written email survives switching tabs */}
      <Composer
        key={me.email}
        me={me}
        onExpired={expired}
        hidden={view !== "compose"}
        prefill={prefill}
        onViewAll={() => {
          setOpenKey(null);
          setView("sent");
        }}
        onOpenEmail={(key) => {
          setOpenKey(key);
          setView("sent");
        }}
      />
      {view === "sent" && (
        <Sent
          me={me}
          openKey={openKey}
          onExpired={expired}
          onPrefill={(p) => {
            setPrefill({ ...p, nonce: Date.now() });
            setView("compose");
          }}
        />
      )}
      {isAdmin && view === "users" && <AdminPanel me={me} onExpired={expired} />}
    </div>
  );
}
