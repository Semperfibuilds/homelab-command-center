# Manual Setup Guide

Homelab Command Center runs as a single self-hosted Node.js server listening on `127.0.0.1:3847`.

---

## Prerequisites

- **Node.js 20+** and **npm** (or Docker + Docker Compose)
- **Git**
- **Tailscale** (optional — required for live tailnet discovery and private phone HTTPS access)

---

## Option 1: One-Line Installers

### Linux, macOS, and Raspberry Pi

```bash
curl -fsSL https://raw.githubusercontent.com/Semperfibuilds/homelab-command-center/main/install.sh | bash
```

Flags (pass after `bash -s --`):

- `--demo` — Start with Demo Mode enabled (fictional tailnet + 30-bot fleet)
- `--no-serve` — Skip `tailscale serve --bg 3847`
- `--update` — Pull latest commits, rebuild, and restart service
- `--uninstall` — Remove systemd/launchd service (preserves your data)
- `--purge` — Remove service **and** all installed files/data
- `--dry-run` — Preview every command without changing your system

### Windows (PowerShell)

```powershell
irm https://raw.githubusercontent.com/Semperfibuilds/homelab-command-center/main/install.ps1 | iex
```

To pass flags (such as `-Demo`, `-NoServe`, `-Update`, `-Uninstall`, `-Purge`, or `-DryRun`), download first:

```powershell
Invoke-WebRequest -Uri https://raw.githubusercontent.com/Semperfibuilds/homelab-command-center/main/install.ps1 -OutFile install.ps1
.\install.ps1 -Demo
```

---

## Option 2: Build from Source

```bash
git clone https://github.com/Semperfibuilds/homelab-command-center.git
cd homelab-command-center
cp .env.example .env
npm ci
npm run build
npm start
```

Open `http://127.0.0.1:3847` and create your first-run operator passphrase (minimum 12 characters). No default password is ever created.

---

## Option 3: Docker Compose

```bash
git clone https://github.com/Semperfibuilds/homelab-command-center.git
cd homelab-command-center
docker compose up -d --build
```

The compose file binds strictly to `127.0.0.1:3847` (with `HOSTNAME=0.0.0.0` inside the container) and persists all configuration, auth hashes, topology layouts, and bot snapshots in the `hcc-data` Docker volume. When exposing via Tailscale Serve, set `TRUST_PROXY=true` in `.env` and restart with `docker compose up -d`.

### Tailscale inside Docker

Because containers do not always have access to the host `tailscaled` daemon, you can choose either:

1. **Host socket mount (Linux):** Uncomment `/var/run/tailscale/tailscaled.sock:/var/run/tailscale/tailscaled.sock:ro` in `docker-compose.yml`.
2. **Tailscale API Key:** Set `TAILSCALE_API_KEY` and `TAILSCALE_TAILNET` in `.env`.
3. **Tailscale OAuth Client (recommended for long-lived servers):** Create a read-only OAuth client (`devices:core:read`) in the Tailscale Admin Console and set `TAILSCALE_OAUTH_CLIENT_ID`, `TAILSCALE_OAUTH_CLIENT_SECRET`, and `TAILSCALE_TAILNET` in `.env`.

---

## Private HTTPS & Mobile PWA Setup

Expose the dashboard privately to your tailnet with automatic TLS certificates:

```bash
tailscale serve --bg 3847
```

Verify that **Funnel is OFF** (tailnet-only access):

```bash
tailscale serve status
```

> **Reverse proxy requirement:** `TRUST_PROXY=true` is required behind Tailscale Serve / reverse proxies (`install.sh` and `install.ps1` set it automatically unless `--no-serve` / `-NoServe` is passed; Docker users should set `TRUST_PROXY=true` in `.env`).
>
> **Security Warning:** Never run `tailscale funnel` for this dashboard. Requests carrying `Tailscale-Funnel-Request` are blocked globally with HTTP `403` via `src/proxy.ts` and auth helpers.

### Install as a Phone App (PWA)

1. Open your private `https://<host>.<tailnet>.ts.net` URL on your phone while connected to Tailscale.
2. **iPhone / iPad (Safari):** Tap the Share icon → **Add to Home Screen**.
3. **Android (Chrome):** Open the browser menu → **Install app**.
