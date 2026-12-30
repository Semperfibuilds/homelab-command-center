# Setup & Platform Guide

This guide covers every installation path, Tailscale Serve HTTPS configuration, AI-assisted setup, and mobile PWA installation for **Homelab Command Center**.

---

## Prerequisites

- **Node.js 20+** and **npm** (for native install or source builds), **or** **Docker** + **Docker Compose**
- **Git**
- **Tailscale** (optional for Demo Mode; required for live tailnet discovery and private HTTPS phone access)

---

## 1. Quick Install Options

### Option A: Docker Compose (Recommended for Home Servers & NAS)

```bash
git clone https://github.com/Semperfibuilds/homelab-command-center.git
cd homelab-command-center
cp .env.example .env
# Optional: edit .env (set DEMO_MODE=true to explore immediately, or configure Tailscale)
docker compose up -d --build
```

The container listens on `127.0.0.1:3847` and persists all state in the `hcc-data` volume (`/data`).

**Connecting Tailscale inside Docker:**
1. **Linux host socket mount (zero-config):** Uncomment `/var/run/tailscale/tailscaled.sock:/var/run/tailscale/tailscaled.sock:ro` in `docker-compose.yml` and run `docker compose up -d`.
2. **Tailscale OAuth Client (recommended for long-lived servers):** Create a read-only OAuth client (`devices:core:read`) in the Tailscale Admin Console and set `TAILSCALE_OAUTH_CLIENT_ID`, `TAILSCALE_OAUTH_CLIENT_SECRET`, and `TAILSCALE_TAILNET` in `.env`.
3. **Tailscale API Key:** Set `TAILSCALE_API_KEY` and `TAILSCALE_TAILNET` in `.env`.

### Option B: Linux, macOS, and Raspberry Pi (`install.sh`)

```bash
git clone https://github.com/Semperfibuilds/homelab-command-center.git
cd homelab-command-center
./install.sh
```

Or run the remote installer directly:

```bash
curl -fsSL https://raw.githubusercontent.com/Semperfibuilds/homelab-command-center/main/install.sh | bash
```

**Supported flags:**
- `--demo` — Start with Demo Mode enabled (10 fictional homelab nodes + 30 fictional bots)
- `--no-serve` — Skip automatic `tailscale serve --bg 3847` configuration
- `--update` — Pull latest commits, rebuild, and restart the background service
- `--uninstall` — Stop and remove the systemd/launchd service while keeping `DATA_DIR`
- `--purge` — Uninstall and delete the install directory including all stored data
- `--dry-run` — Preview planned commands without changing the system

**Installer environment overrides:** `HCC_INSTALL_DIR`, `HCC_DATA_DIR`, `HCC_PORT`, `HCC_REPO_URL`.

### Option C: Windows (`install.ps1`)

```powershell
git clone https://github.com/Semperfibuilds/homelab-command-center.git
cd homelab-command-center
.\install.ps1
```

Or via remote PowerShell:

```powershell
irm https://raw.githubusercontent.com/Semperfibuilds/homelab-command-center/main/install.ps1 | iex
```

**Supported flags:** `-Demo`, `-NoServe`, `-Update`, `-Uninstall`, `-Purge`, `-DryRun`, `-InstallDir`, `-Port`, `-RepoUrl`.

The Windows installer registers a background Scheduled Task named `HomelabCommandCenter`.

### Option D: Local Development

```bash
npm install
DEMO_MODE=true npm run dev
```

Open `http://127.0.0.1:3847` and create your operator passphrase (**minimum 12 characters**) on first load.

---

## 2. Step-by-Step Tailscale Serve Setup (Private HTTPS Only)

Homelab Command Center binds to `127.0.0.1:3847` by default so it is never exposed directly to your LAN or public internet. Use **Tailscale Serve** to publish it privately inside your tailnet with automatic TLS certificates:

1. **Confirm Tailscale is signed in on the host:**
   ```bash
   tailscale status
   ```
2. **Verify the app is healthy locally:**
   ```bash
   curl -fsS http://127.0.0.1:3847/api/health
   # Expected: {"ok":true,"service":"homelab-command-center","version":"1.0.0"}
   ```
3. **Enable private Tailscale Serve forwarding:**
   ```bash
   tailscale serve --bg 3847
   ```
4. **Confirm Funnel is OFF (tailnet-private only):**
   ```bash
   tailscale serve status
   ```
   You should see `https://<host>.<tailnet>.ts.net (tailnet only)` proxying to `http://127.0.0.1:3847`.
5. **Required behind Tailscale Serve or another reverse proxy:** Set `TRUST_PROXY=true` in `.env` so session cookies, CSRF checks, rate limiting, and `TERMINAL_OWNER_LOGIN` honor proxy forwarding headers. (`install.sh` and `install.ps1` set `TRUST_PROXY=true` automatically unless `--no-serve` / `-NoServe` is passed; Docker users should set `TRUST_PROXY=true` in `.env` and restart.)

> **Never enable `tailscale funnel` for this dashboard.** Public Funnel exposure is unnecessary for private homelab monitoring, and requests carrying `Tailscale-Funnel-Request` are blocked globally with HTTP `403` via `src/proxy.ts` and auth helpers.

---

## 3. AI-Assisted Setup (`SETUP-PROMPT.md`)

Open [`SETUP-PROMPT.md`](../SETUP-PROMPT.md) and paste it into **Grok Bot**, **ChatGPT**, **Claude**, **Gemini**, or a **local Ollama** coding agent:

- **With terminal/shell access:** The assistant checks Node.js, Git, and Tailscale, asks whether you want Live or Demo mode, runs `install.sh` / `install.ps1` (or Docker Compose), verifies `/api/health` and `401` on `/api/network/state`, configures `tailscale serve --bg 3847`, and wires up a recurring Bot Ingest v1.0 push.
- **Chat-only (no shell access):** The assistant guides you one command at a time tailored to your OS and never asks you to paste secrets or passphrases into chat.

---

## 4. Platform & Mobile PWA Notes

- **Linux / Raspberry Pi:** `install.sh` creates a user-level systemd service at `~/.config/systemd/user/homelab-command-center.service`. On Raspberry Pi or low-power GPUs, switch 3D quality to **Low** (or toggle **2D Topology** / **2D Plan**).
- **macOS:** `install.sh` creates a LaunchAgent at `~/Library/LaunchAgents/com.homelab.command-center.plist`. If using the Mac App Store Tailscale client, `tailscale` is auto-detected from `/Applications/Tailscale.app/Contents/MacOS/Tailscale` (or set `TAILSCALE_BIN`).
- **Windows:** `install.ps1` creates the `HomelabCommandCenter` Scheduled Task and detects `tailscale.exe` automatically.
- **iPhone & iPad (Safari PWA):** Connect to Tailscale, open `https://<host>.<tailnet>.ts.net` in Safari, tap **Share → Add to Home Screen**. Portrait layouts automatically switch to compact decluttered labels and full-ring camera framing.
- **Android (Chrome PWA):** Connect to Tailscale, open `https://<host>.<tailnet>.ts.net` in Chrome, tap **Menu (⋮) → Install app**. Tested down to small 360×780 viewports with full label clamping and tap-to-inspect details.
