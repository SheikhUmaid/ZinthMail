# Zinth Mail

Private outbound mail console for Zinth Labs. Team members log in and send emails
(with attachments) from their own `@zinthlabs.in` address through the Resend API.

- **Frontend:** React + Vite (static, served by Netlify)
- **Backend:** Netlify Functions (`netlify/functions/*`) — the Resend key never reaches the browser
- **Admin:** `onboarding@zinthlabs.in` (from environment variables) gets a **Users** tab to add users
  (e.g. `rohit@zinthlabs.in`), reset passwords, disable/enable and delete them.
- **Users:** log in on the same page and can only send from their own address.
- **Sent tab:** every email (successful or failed) is saved on the server — recipients, CC/BCC, date, attachment
  names/sizes, full body and the error if it failed. Search, live delivery status from Resend
  (delivered / opened / bounced…), and **Send again / Forward**. Users see only their own mail; the admin can
  switch to **Everyone**. Attachment files themselves are not stored.
- **Storage:** users are kept in **Netlify Blobs** (built into every Netlify site — no database to set up).
  Passwords are hashed with scrypt. Sessions are signed HttpOnly cookies (7 days); disabling a user or
  resetting their password logs them out immediately.
- **Features:** multiple recipients, CC/BCC/Reply-To, rich-text editor **or raw HTML mode** (paste/upload
  your own HTML email with live preview, sent exactly as written), drag-and-drop attachments
  (up to 4 MB total), branded HTML template, live preview, saved signature, auto-saved draft,
  sent log (stored in the browser), `Ctrl + Enter` to send.

---

## 1. Resend setup (one time)

1. Go to <https://resend.com/domains> → **Add domain** → `zinthlabs.in`.
2. Add the DNS records Resend shows (SPF/DKIM TXT + MX) at your domain registrar. Wait until it says **Verified**.
3. Go to <https://resend.com/api-keys> → **Create API key** → permission **Full access** → copy it (`re_...`).
   ("Sending access" also works, but then the Sent tab can't show live delivery status.)

> Emails will fail with "domain is not verified" until step 2 is done.

## 2. Deploy to Netlify

> ⚠️ Do **not** use Netlify's drag-and-drop deploy — it skips the serverless functions, so login/send will not work.
> Use either option below.

### Option A — Netlify CLI (fastest, ~2 minutes)

```powershell
npm install
npx netlify login
npx netlify init        # "Create & configure a new site"; build command: npm run build, publish dir: dist
```

Set the environment variables (step 3 below), then:

```powershell
npx netlify deploy --build --prod
```

### Option B — GitHub (auto-deploys on every push)

1. Push this folder to a GitHub repo.
2. Netlify → **Add new site → Import an existing project** → choose the repo.
   Build settings are read from `netlify.toml` automatically.
3. Add the environment variables (step 3), then **Deploys → Trigger deploy**.

## 3. Environment variables

Netlify → **Site configuration → Environment variables** → add:

| Key | Value |
| --- | --- |
| `RESEND_API_KEY` | your `re_...` key |
| `LOGIN_EMAIL` | `onboarding@zinthlabs.in` |
| `LOGIN_PASSWORD` | a strong password (share it with your partner privately) |
| `SESSION_SECRET` | a long random string — generate below |
| `FROM_NAME` | `Zinth Labs` (name recipients see) |
| `FROM_EMAIL` | *(optional)* admin's sender address if different from `LOGIN_EMAIL` |
| `ALLOWED_DOMAINS` | *(optional)* domains users can be created on, comma separated. Defaults to the admin's domain |

Users you add locally (with `netlify dev`) live in a local sandbox and are **not** copied to the live site —
add them again in the deployed app's Users tab.

Generate a session secret:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

After changing any variable, **redeploy** for it to take effect.
Changing `LOGIN_PASSWORD` logs out every existing session.

## 4. Local development

```powershell
npm install
copy .env.example .env      # then fill in real values
npx netlify dev             # http://localhost:8888 — UI + functions together
```

`npm run dev:ui` runs only the React UI (API calls will fail without the functions).

## Limits & notes

- **Attachments:** 4 MB total per email (Netlify function request limit is 6 MB; base64 adds ~33%).
  For bigger files, share a Drive/Dropbox link in the email body.
- **Recipients:** up to 50 (To + CC + BCC) per email — Resend's limit.
- **Sent history** is stored in Netlify Blobs (per user). Drafts and signatures are saved in the browser.
- Double-clicking Send can't send twice: each email carries an idempotency key.

## Project structure

```
netlify/
  lib/auth.mjs           session signing, cookie helpers
  functions/login.mjs    POST /api/login
  functions/me.mjs       GET  /api/me
  functions/logout.mjs   POST /api/logout
  functions/send.mjs     POST /api/send  → Resend
  functions/users.mjs    GET/POST/PATCH/DELETE /api/users (admin only)
  functions/emails.mjs   GET /api/emails (sent history, search, detail + live status)
  lib/history.mjs        sent-email storage
src/
  App.jsx  Login.jsx  Composer.jsx  Sent.jsx  AdminPanel.jsx  Editor.jsx  RecipientInput.jsx
  emailTemplate.js       branded HTML email (inline styles for email clients)
  styles.css             theme (black + #FF5F00, Mohave / JetBrains Mono)
```
