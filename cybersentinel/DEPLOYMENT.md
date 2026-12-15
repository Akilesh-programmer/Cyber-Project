# CyberSentinel: Deployment Guide (Render + Vercel)

This guide explains how to put CyberSentinel online. It covers what the app needs from a host and why, step-by-step setup on Render and on Vercel, every environment variable, how to check the deployment works, and how to fix common problems.

---

## 1. How the app is built and where each part can run

CyberSentinel is one Node.js project with two parts:

| Part | What it is | Folder |
|---|---|---|
| **Frontend** | React app built by Vite into static files (`dist/`) | `src/` |
| **Backend API** | Express server (`server.ts`) handling login, FIRs, evidence uploads, OCR, entity extraction, cross-case matching, PDF reports, and the AI assistant | `server/` |

The backend needs these things from a host:

1. **A disk that survives restarts.** The database is a SQLite file (`cybersentinel.db`), and uploaded evidence files are saved next to it in `evidence/`.
2. **A process that keeps running.** Login rate limits are held in memory, and OCR and AI calls can take 5–60 seconds.
3. **Node.js 22.18 or newer.** The server runs TypeScript directly with `node server.ts` and uses the built-in `node:sqlite`.

### Why the backend cannot run on Vercel

Vercel runs backend code as short-lived serverless functions with **no persistent disk**. The SQLite database and evidence files would be lost on every request or cold start, and long OCR and AI calls hit the function time limits. **Vercel can only host the frontend.**

### The two supported setups

| | **Option A: Render only** | **Option B: Vercel + Render** |
|---|---|---|
| Frontend | Render (served by the backend) | Vercel |
| Backend | Render | Render |
| URLs | One: `https://<name>.onrender.com` | Two: `https://<name>.vercel.app` (users open this) and `https://<name>.onrender.com` (API) |
| Setup effort | Lowest | Moderate (CORS and an API URL to configure) |
| When to choose | Simplest working deployment | The client wants the site on Vercel (CDN, Vercel domain, preview deployments) |

**You need Render in both options**, because Render is where the backend runs. Vercel is optional and only hosts the frontend.

```
Option A                          Option B
--------                          --------
Browser                           Browser
   |                                 |  loads the page
   v                                 v
Render (frontend + API)           Vercel (frontend, static files)
   |                                 |  API calls (VITE_API_BASE_URL)
   v                                 v
Render disk                       Render (API) -> Render disk
(SQLite + evidence)                  |
   |                                 v
   +--> Gemini / Groq APIs         Gemini / Groq APIs
```

---

## 2. Before you start

### 2.1 Accounts and keys

- A **GitHub** account. Both Render and Vercel deploy from a GitHub repository.
- A **Render** account: https://render.com (sign in with GitHub)
- A **Vercel** account (Option B only): https://vercel.com (sign in with GitHub)
- A **Gemini API key**: https://aistudio.google.com/apikey
- A **Groq API key**: https://console.groq.com/keys

At least one AI key is needed; both are recommended. The app tries Gemini first and switches to Groq automatically if Gemini fails or is overloaded.

### 2.2 Generate a JWT secret

The JWT secret signs login tokens. In production it must be **at least 32 random characters**, or the server refuses to start. Generate one with:

```bash
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
```

If you use the Render Blueprint (section 3.1), Render generates it for you.

### 2.3 Put the code on GitHub

Run these commands inside the project folder (the one that contains `package.json`):

```bash
git init
git add .
git status            # CHECK: .env and data/ must NOT be in the list
git commit -m "CyberSentinel initial commit"
```

Then create an **empty, private** repository on GitHub (no README, no .gitignore) and push to it:

```bash
git branch -M main
git remote add origin https://github.com/<your-username>/cybersentinel.git
git push -u origin main
```

> **Never commit `.env`.** It contains your API keys. `.gitignore` already excludes `.env*` and `data/`. If a key ever reaches GitHub, revoke it in the Google or Groq console and create a new one.

### 2.4 Files in the repo that deployment uses

| File | Purpose |
|---|---|
| `render.yaml` | Render Blueprint: service, build and start commands, environment variables, disk |
| `vercel.json` | Vercel settings: Vite framework, build command, output folder, SPA rewrite |
| `.node-version` | Asks hosts for Node.js 24 |
| `package.json` → `engines` | Requires Node.js 22.18 or newer |
| `package-lock.json` | Exact dependency versions. **Commit it.** |
| `.env.example` | Template listing every environment variable |

---

## 3. Deploying the backend on Render (required for both options)

### 3.1 Recommended method: Blueprint (uses `render.yaml`)

1. In the Render dashboard click **New → Blueprint**.
2. Connect your GitHub account and select the repository. Set **Blueprint Path** to `cybersentinel/render.yaml`, because the app is in the `cybersentinel/` sub-folder of the repo.
3. Render reads `render.yaml` and shows one web service, `cybersentinel-api`, with a 1 GB disk.
4. Render asks for the variables marked `sync: false`:

   | Variable | Value |
   |---|---|
   | `GEMINI_API_KEY` | your Gemini key |
   | `GROQ_API_KEY` | your Groq key |
   | `ALLOWED_ORIGINS` | **Option A:** leave empty. **Option B:** your Vercel URL, e.g. `https://cybersentinel.vercel.app` (you can add it later, see section 4.3) |

5. Click **Apply**. Render installs the dependencies, builds the frontend, and starts the server. The first build takes 3–5 minutes.
6. When the service shows **Live**, note its URL, e.g. `https://cybersentinel-api.onrender.com`.

### 3.2 Alternative method: manual web service

Use this if you prefer not to use a Blueprint. Choose **New → Web Service** and select the repo, then fill in:

| Setting | Value |
|---|---|
| Name | `cybersentinel-api` |
| Region | Singapore (closest to India) |
| Branch | `main` |
| Root Directory | `cybersentinel` |
| Runtime | Node |
| Build Command | `npm ci --include=dev && npm run build` |
| Start Command | `npm start` |
| Instance type | **Starter** (needed for the disk), or Free (see 3.4) |
| Health Check Path | `/api/health` (under *Advanced*) |

Under **Advanced → Add Disk**:

| Setting | Value |
|---|---|
| Name | `cybersentinel-data` |
| Mount Path | `/var/data` |
| Size | 1 GB (increase if many evidence files will be uploaded) |

Under **Environment**, add:

| Key | Value |
|---|---|
| `NODE_ENV` | `production` |
| `NODE_VERSION` | `24` |
| `DATA_DIR` | `/var/data` |
| `JWT_SECRET` | the secret from section 2.2 |
| `GEMINI_API_KEY` | your Gemini key |
| `GROQ_API_KEY` | your Groq key |
| `AI_PROVIDER_ORDER` | `gemini,groq` |
| `ALLOWED_ORIGINS` | empty for Option A; your Vercel URL for Option B |

Click **Create Web Service**.

### 3.3 What happens on the first start

- The server creates the SQLite database in `/var/data` and **seeds the fictional demo dataset**: 50 FIRs, 127 evidence files, and their cross-case alerts. This happens only when the database is empty, so it does not repeat on later deploys.
- **No user accounts exist yet.** The first person to open the site sees a "create administrator" screen.

> **Create the administrator account immediately after the first deploy.** Until you do, anyone who finds the URL could make themselves the administrator. Once one admin exists, that screen is locked permanently.

### 3.4 Free plan vs paid plan

| | Free | Starter (about $7/month) |
|---|---|---|
| Persistent disk | **No** | Yes |
| Data after a restart or redeploy | **Lost**: database resets to the demo data and uploads disappear | Kept |
| Sleeps when idle | Yes, after 15 minutes; the next visit waits about 50 seconds | No |

Use **Starter with a disk** for anything the client will really use. For a short free demo only:

- In `render.yaml`, change `plan: starter` to `plan: free`, then delete the whole `disk:` block and the `DATA_DIR` entry. Or, in the manual setup, pick Free and add no disk and no `DATA_DIR`.
- Expect all accounts, FIRs and uploads to be wiped whenever the service restarts.

### 3.5 Check that the backend works

1. Open `https://<your-render-url>/api/health`. You should see:
   `{"status":"ok","service":"CyberSentinel Investigation Platform"}`
2. **Option A:** open `https://<your-render-url>/` and create the admin account. This is the whole app.
3. Log in, go to **AI Assistant** and ask: `Summarize FIR-1001 and its extracted indicators.`
   The answer should cite FIR-1001, and a label shows which provider and model answered (for example `Gemini · gemini-2.5-flash` or `Groq · openai/gpt-oss-120b`).
4. Optional: check the AI providers directly. While logged in, call `GET /api/ai/status`. It reports whether Gemini and Groq are each reachable and which model answered.

---

## 4. Deploying the frontend on Vercel (Option B only)

Complete section 3 first. Vercel needs the Render URL.

### 4.1 Import the project

1. In the Vercel dashboard click **Add New… → Project**.
2. Import the `cybersentinel` GitHub repository.
3. Vercel reads `vercel.json`. Check that the settings show:

   | Setting | Value |
   |---|---|
   | Framework Preset | Vite |
   | Root Directory | `cybersentinel` (click **Edit** next to Root Directory and select it) |
   | Install Command | `npm install` |
   | Build Command | `npm run build` |
   | Output Directory | `dist` |

### 4.2 Set the API URL (required)

Under **Environment Variables**, add:

| Key | Value | Environments |
|---|---|---|
| `VITE_API_BASE_URL` | `https://cybersentinel-api.onrender.com` (your Render URL, **no trailing slash, no `/api`**) | Production (and Preview if you use previews) |

> Variables starting with `VITE_` are **built into the frontend files at build time**. If you change this value later, redeploy on Vercel (Deployments → ⋯ → Redeploy). Changing the variable alone does nothing.
>
> **Never put API keys in a `VITE_` variable.** Anything with that prefix is readable by every visitor. The Gemini and Groq keys belong on Render only.

Click **Deploy**. When it finishes, note the URL, e.g. `https://cybersentinel.vercel.app`.

### 4.3 Allow the Vercel site to call the Render API (CORS)

The backend only accepts browser requests from origins it knows about.

1. In Render, open `cybersentinel-api` → **Environment**.
2. Set `ALLOWED_ORIGINS` to your Vercel URL:
   ```
   https://cybersentinel.vercel.app
   ```
   For more than one origin (a custom domain, a fixed preview URL), separate them with commas and no spaces:
   ```
   https://cybersentinel.vercel.app,https://cybersentinel.example.in
   ```
3. Save. Render redeploys automatically.

> Each Vercel **preview** deployment gets its own random URL. Those are blocked unless you add them to `ALLOWED_ORIGINS`. The production URL is the one that matters.

### 4.4 Check the Vercel deployment

1. Open the Vercel URL and log in. Create the admin account here if you haven't already.
2. Open DevTools → **Network** and click around. API requests should go to `https://<render-url>/api/...` and return 200.
3. Ask the AI Assistant a question, as in section 3.5.
4. Download a PDF report from an FIR to confirm file downloads work across the two domains.

---

## 5. Environment variable reference

### Backend (set on Render; locally in `.env`)

| Variable | Required | Default | Description |
|---|---|---|---|
| `NODE_ENV` | Yes (prod) | — | Must be `production` on Render. Serves the built frontend and enforces a strong JWT secret. |
| `JWT_SECRET` | **Yes (prod)** | random per start (dev only) | At least 32 random characters. Changing it logs everyone out. |
| `GEMINI_API_KEY` | One of the two | — | Google Gemini key |
| `GROQ_API_KEY` | One of the two | — | Groq key (automatic fallback) |
| `AI_PROVIDER_ORDER` | No | `gemini,groq` | Order to try providers. `groq,gemini` makes Groq the primary. |
| `ALLOWED_ORIGINS` | Option B | — | Comma-separated frontend origins allowed by CORS |
| `DATA_DIR` | Yes with a disk | `./data` | Folder for the SQLite DB and evidence files. On Render: `/var/data`. |
| `PORT` | No | `3000` | Render sets this automatically |
| `NODE_VERSION` | No | — | Node version Render uses (`24`) |
| `GEMINI_MODEL` / `GEMINI_FAST_MODEL` / `GEMINI_BACKUP_MODEL` | No | `gemini-4-hydrogen` / `gemini-3.8-flash` / `gemini-2.5-flash` | Gemini model chain |
| `GROQ_MODEL` / `GROQ_FAST_MODEL` / `GROQ_BACKUP_MODEL` | No | `openai/gpt-oss-120b` / `openai/gpt-oss-20b` / `qwen/qwen3.8-27b` | Groq model chain |
| `AI_TIMEOUT_MS` | No | `25000` | Timeout for each AI call |
| `AI_PROVIDER_COOLDOWN_MS` | No | `60000` | How long a failing model or provider is skipped |
| `GROQ_MAX_INPUT_CHARS` | No | `14000` | Largest input sent to Groq (its free tier allows about 8,000 tokens per minute) |
| `GROQ_MAX_OUTPUT_TOKENS` | No | `1024` | Longest answer requested from Groq |

### Frontend (set on Vercel)

| Variable | Required | Description |
|---|---|---|
| `VITE_API_BASE_URL` | Option B | Render backend URL, e.g. `https://cybersentinel-api.onrender.com`. Leave unset for Option A. |

---

## 6. How the AI fallback works in production

Every AI feature goes through `server/services/llm.ts`. That covers entity extraction on uploaded evidence, the bank-account check, and the AI Investigation Assistant.

1. Providers are tried in `AI_PROVIDER_ORDER` (default: Gemini, then Groq).
2. Inside each provider, a chain of models is tried: primary → fast → backup.
3. A model that fails (overloaded, timeout, removed) is skipped for 60 seconds, so later requests don't wait for it again.
4. If all Gemini models fail, the request goes to Groq. The user only sees an error if **every** model of **both** providers fails.
5. Each assistant answer records which provider and model answered, with token counts, in the **Audit Logs** (action `AI_RAG_QUERY`).

If Gemini is often overloaded, set `AI_PROVIDER_ORDER=groq,gemini` on Render to make Groq the primary provider.

**Groq free-tier limits.** The free Groq plan allows about 8,000 tokens per minute per model. The app sends Groq a shorter version of the case records and asks for shorter answers to stay inside that limit. If many people use the assistant at the same time, Groq can still return HTTP 429 (rate limit), and the next model in the chain takes over. For production use, a paid Groq plan (Developer tier) removes most of these limits.

**Gemini model availability.** Google sometimes reports "high demand" (HTTP 503) on its newest models. The app then falls back to `gemini-2.5-flash` and then to Groq. To pick different models, set `GEMINI_MODEL`, `GEMINI_FAST_MODEL` and `GEMINI_BACKUP_MODEL`.

---

## 7. Updating the app after changes

```bash
git add .
git commit -m "Describe the change"
git push
```

- **Render** redeploys automatically (`autoDeploy: true`). The database and evidence on the disk are kept.
- **Vercel** redeploys automatically on every push to `main`.
- After changing an **environment variable**: Render redeploys by itself; on Vercel, redeploy manually (`VITE_` variables are fixed at build time).

---

## 8. Backups (Starter plan with disk)

The whole application state is the folder `/var/data` (`cybersentinel.db` plus `evidence/`).

- Render takes daily snapshots of persistent disks. Restore them from the service's **Disks** tab.
- For a manual copy, open the service's **Shell** tab and run:
  ```bash
  cd /var/data && tar czf /tmp/backup-$(date +%F).tgz cybersentinel.db* evidence
  ```
  Then download the file with `render ssh` / `scp`, or upload it wherever the client keeps backups.

---

## 9. Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| Render deploy fails: `FATAL: JWT_SECRET must be set to at least 32 random characters` | `JWT_SECRET` is missing or short | Set it (section 2.2) and redeploy |
| Render build fails with `ERESOLVE` / peer dependency errors | Lockfile out of date | Run `npm install` locally, commit `package-lock.json`, push |
| `No such built-in module: node:sqlite` or `Unknown file extension ".ts"` | Node is too old | Set `NODE_VERSION=24` on Render |
| Vercel site loads but login says "Failed to fetch" | `VITE_API_BASE_URL` missing or wrong, or CORS | Check the variable (no trailing slash), redeploy Vercel, and put the exact Vercel URL in Render's `ALLOWED_ORIGINS` |
| Browser console: `blocked by CORS policy` | Vercel origin not in `ALLOWED_ORIGINS` | Add it on Render (exact `https://...` origin, no path) |
| Vercel calls go to `https://<vercel-url>/api/...` and return 404 | `VITE_API_BASE_URL` was not set when Vercel built | Set it, then **redeploy** on Vercel |
| Everyone is logged out after each deploy | `JWT_SECRET` changes between deploys | Use one fixed value |
| Accounts and FIRs disappear after a restart | No persistent disk (Free plan), or `DATA_DIR` doesn't match the disk mount path | Use Starter with a disk mounted at `/var/data` and `DATA_DIR=/var/data` |
| AI Assistant: "The AI services (Gemini and Groq) are temporarily unavailable" | Both providers failed (invalid keys, quota, outage) | Call `/api/ai/status` while logged in. It shows the exact error for each provider. Check the keys and quotas on the Google and Groq consoles. |
| AI answers are slow (20–40 s) | The primary Gemini model is overloaded; the app waits for its timeout before falling back | Usually only the first request after an overload. Otherwise set `AI_PROVIDER_ORDER=groq,gemini` or lower `AI_TIMEOUT_MS` |
| The first page load on Render takes about 50 s | Free plan sleeping | Use Starter, or accept the cold start |
| AI errors in Render logs: `HTTP 429 ... Rate limit` or `HTTP 413 ... Request too large` from Groq | Groq free-tier token limit | The app falls back automatically. Lower `GROQ_MAX_INPUT_CHARS`, or upgrade the Groq plan |
| Image evidence OCR fails on Render | Tesseract language data couldn't download | Retry. It downloads `eng.traineddata` once on first use and needs outbound internet. |
| Upload rejected | File larger than 10 MB or an unsupported type | Allowed types: PDF, TXT, CSV, PNG, JPG |

**Logs:** Render → service → **Logs**. AI fallbacks appear as lines like `[AI] gemini/gemini-4-hydrogen failed: ...`.

---

## 10. Security checklist before handing over to the client

- [ ] GitHub repository is **private**
- [ ] `.env` and `data/` are **not** in the repository (`git ls-files | grep -E "^\.env$|^data/"` prints nothing)
- [ ] API keys exist **only** in Render's environment settings, never in `VITE_` variables or in code
- [ ] Any API key that was ever shared in chat, email or a screenshot has been **rotated**, and the new key is set on Render
- [ ] `JWT_SECRET` is a random value of 64+ characters, unique to production
- [ ] Administrator account created right after the first deploy, with a strong password
- [ ] `ALLOWED_ORIGINS` lists only the real frontend URL(s)
- [ ] Render **Starter** plan with a disk, so data persists
- [ ] Only fictional demo data is loaded. Real police or case data needs the client's authorization and a proper security review before use.

---

## 11. Quick checklists

**Option A: Render only**
1. Push the code to a private GitHub repo
2. Render → New → Blueprint → select the repo
3. Enter `GEMINI_API_KEY` and `GROQ_API_KEY`; leave `ALLOWED_ORIGINS` empty
4. Wait for Live → open the Render URL → create the admin immediately
5. Test the AI Assistant

**Option B: Vercel + Render**
1. Do Option A steps 1–3
2. Note the Render URL
3. Vercel → New Project → select the repo → set `VITE_API_BASE_URL` to the Render URL → Deploy
4. Render → Environment → `ALLOWED_ORIGINS` = Vercel URL → Save
5. Open the Vercel URL → create the admin immediately → test the AI Assistant
