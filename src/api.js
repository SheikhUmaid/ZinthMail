async function call(path, { method = "GET", body, headers = {} } = {}) {
  let res;
  try {
    res = await fetch(`/api/${path}`, {
      method,
      credentials: "same-origin",
      headers: { "content-type": "application/json", ...headers },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error("Network error — check your connection");
  }
  let data = {};
  try {
    data = await res.json();
  } catch {
    /* non-JSON response */
  }
  if (!res.ok) {
    const msg =
      res.status === 413
        ? "Attachments are too large (max 4 MB total)"
        : data.error || `Request failed (${res.status})`;
    const err = new Error(msg);
    err.status = res.status;
    throw err;
  }
  return data;
}

export const api = {
  me: () => call("me"),
  login: (email, password) => call("login", { method: "POST", body: { email, password } }),
  logout: () => call("logout", { method: "POST" }),
  send: (payload, key) => call("send", { method: "POST", body: payload, headers: { "x-idempotency-key": key } }),
  emails: {
    list: (params = {}) => {
      const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== "" && v !== null));
      return call(`emails?${qs}`);
    },
    get: (key) => call(`emails?key=${encodeURIComponent(key)}`),
  },
  users: {
    list: () => call("users"),
    create: (user) => call("users", { method: "POST", body: user }),
    update: (patch) => call("users", { method: "PATCH", body: patch }),
    remove: (email) => call(`users?email=${encodeURIComponent(email)}`, { method: "DELETE" }),
  },
};

// Readable random password (no look-alike characters)
export function generatePassword(len = 12) {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const bytes = crypto.getRandomValues(new Uint32Array(len));
  return Array.from(bytes, (b) => chars[b % chars.length]).join("");
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

// localStorage helpers that never throw (private mode, blocked storage)
export const store = {
  get(key, fallback) {
    try {
      const v = localStorage.getItem(key);
      return v == null ? fallback : JSON.parse(v);
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* ignore */
    }
  },
  remove(key) {
    try {
      localStorage.removeItem(key);
    } catch {
      /* ignore */
    }
  },
};

export const uid = () =>
  (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`).replace(
    /[^A-Za-z0-9-]/g,
    ""
  );

export const EMAIL_RE = /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[^\s@<>(),;:"]{2,}$/;

export function formatBytes(n) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}
