<div align="center">

# Homelab Command Center

**A standalone, self-hosted 3D & 2D command center for monitoring your Tailscale homelab network and AI agent fleet from desktop, tablet, and phone — private by default, zero cloud accounts required.**

<p>
  <img alt="Next.js 16" src="https://img.shields.io/badge/Next.js-16-000000?style=flat-square&logo=nextdotjs&logoColor=white" />
  <img alt="React 19" src="https://img.shields.io/badge/React-19-149ECA?style=flat-square&logo=react&logoColor=white" />
  <img alt="Three.js" src="https://img.shields.io/badge/Three.js-3D_WebGL-049EF4?style=flat-square&logo=threedotjs&logoColor=white" />
  <img alt="TypeScript 5" src="https://img.shields.io/badge/TypeScript-5-3178C6?style=flat-square&logo=typescript&logoColor=white" />
  <img alt="Tailscale Serve" src="https://img.shields.io/badge/Tailscale-Serve_HTTPS-242424?style=flat-square&logo=tailscale&logoColor=white" />
  <img alt="PWA Ready" src="https://img.shields.io/badge/PWA-iOS_%7C_iPad_%7C_Android-5A0FC8?style=flat-square" />
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/License-MIT-10B981?style=flat-square" /></a>
</p>

<p>
  <a href="#screenshot-gallery">Screenshots</a> •
  <a href="#features">Features</a> •
  <a href="#architecture-overview">Architecture</a> •
  <a href="#quick-start">Quick Start</a> •
  <a href="#tailscale-serve-setup">Tailscale Serve</a> •
  <a href="#phone-setup">Phone Setup</a> •
  <a href="#ai-assisted-setup">AI Setup</a> •
  <a href="#connecting-bots-bot-ingest-v10">Bot Ingest API</a> •
  <a href="docs/README.md">Docs</a> •
  <a href="LICENSE">MIT License</a>
</p>

<br />

<img src="docs/screenshots/bots-office-desktop.webp" alt="Homelab Command Center — 3D Manhattan Penthouse Bots Office (Demo Mode)" width="100%" />

<sub>All screenshots on this page were captured in built-in <strong>Demo Mode</strong> using 100% fictional devices, tailnet hostnames (<code>*.example.ts.net</code>), and demo agents.</sub>

</div>

---

## Screenshot Gallery

### 3D Network Neural Core — Desktop, iPhone & Compact Android

<table>
  <tr>
    <td width="58%" align="center" valign="top">
      <img src="docs/screenshots/network-3d-desktop.webp" alt="Network 3D Neural Core — Desktop" width="100%" />
      <br /><sub><strong>Desktop (1440×900)</strong> — 3D Neural Core with live telemetry, latency pills, and interactive hardware meshes</sub>
    </td>
    <td width="21%" align="center" valign="top">
      <img src="docs/screenshots/v2-network-phone.webp" alt="Network 3D Neural Core — iPhone" width="100%" />
      <br /><sub><strong>iPhone (390×844)</strong> — Portrait framing &amp; decluttered labels</sub>
    </td>
    <td width="21%" align="center" valign="top">
      <img src="docs/screenshots/v2-network-android.webp" alt="Network 3D Neural Core — Compact Android" width="100%" />
      <br /><sub><strong>Android (360×780)</strong> — Edge-clamped compact ring layout</sub>
    </td>
  </tr>
</table>

### 3D Bots Office — Desktop, Phone & Tablet

<table>
  <tr>
    <td width="52%" align="center" valign="top">
      <img src="docs/screenshots/bots-office-desktop.webp" alt="Bots 3D Office — Desktop" width="100%" />
      <br /><sub><strong>Desktop</strong> — Manhattan penthouse floor, 6 divisions, autonomous walking bots &amp; live KPIs</sub>
    </td>
    <td width="20%" align="center" valign="top">
      <img src="docs/screenshots/v2-bots-office-phone.webp" alt="Bots 3D Office — Phone" width="100%" />
      <br /><sub><strong>Phone</strong> — Portrait-fitted floor &amp; tap-to-inspect bots</sub>
    </td>
    <td width="28%" align="center" valign="top">
      <img src="docs/screenshots/v2-bots-office-tablet.webp" alt="Bots 3D Office — Tablet" width="100%" />
      <br /><sub><strong>Tablet (820×1180)</strong> — Wallboard &amp; touch-friendly controls</sub>
    </td>
  </tr>
</table>

### Bot Details Inspector — Desktop & Phone

<table>
  <tr>
    <td width="72%" align="center" valign="top">
      <img src="docs/screenshots/bot-details-desktop.webp" alt="Bot Details Inspector — Desktop" width="100%" />
      <br /><sub><strong>Desktop Inspector</strong> — Status, division, model badge, active task, token/cost telemetry &amp; recent logs</sub>
    </td>
    <td width="28%" align="center" valign="top">
      <img src="docs/screenshots/v2-bot-details-phone.webp" alt="Bot Details Inspector — Phone" width="100%" />
      <br /><sub><strong>Phone Drawer</strong> — Full details sheet from a single tap</sub>
    </td>
  </tr>
</table>

### 2D Network Map, Setup Console & Demo Mode

<table>
  <tr>
    <td width="34%" align="center" valign="top">
      <img src="docs/screenshots/network-2d-desktop.webp" alt="Network 2D Topology Map" width="100%" />
      <br /><sub><strong>Network 2D Map</strong> — Drag-to-arrange SVG topology with saved coordinates</sub>
    </td>
    <td width="33%" align="center" valign="top">
      <img src="docs/screenshots/setup-desktop.webp" alt="Setup &amp; Configuration Screen" width="100%" />
      <br /><sub><strong>Setup &amp; Ingest</strong> — Demo/Live toggle, Tailscale status &amp; token management</sub>
    </td>
    <td width="33%" align="center" valign="top">
      <img src="docs/screenshots/demo-mode-desktop.webp" alt="Demo Mode — Needs You Action Queue" width="100%" />
      <br /><sub><strong>Demo Mode</strong> — Explore safely with 30 fictional bots &amp; Needs-You inbox</sub>
    </td>
  </tr>
</table>

---

## Features

- **Network Module (`Network`):** 3D Neural Core (`Three.js`) with portrait-aware framing and collision-free labels, draggable 2D Topology Map (`POST /api/network/topology`), zero-config Tailscale discovery (socket / CLI / OAuth / API), live ping, Ollama auto-probe, server-confirmed Quick/Fiber speed tests, SSRF-guarded webhook & Web Push uptime alerts, and an opt-in RFC 6238 TOTP host diagnostic console.
- **Bots 3D Office (`Bots`):** Interactive 3D Manhattan penthouse (`@react-three/fiber` + `@react-three/drei`) with locally bundled GLB furniture, dusk skyline panorama, walking humanoid bots, ray-occluded nametags, 2D Floor Plan fallback, Fleet Roster, slide-over Bot Inspector, Needs You approval queue, Inter-Bot Mailbox, and Alerts.
- **Provider-Agnostic Bot Ingest API v1.0 (`POST /api/bots/ingest`):** Stream live agent status from Grok, Claude, OpenAI, Gemini, Ollama, LangGraph, CrewAI, AutoGen, or custom scripts behind a Bearer token ([`docs/API.md`](docs/API.md), [`docs/bot-ingest-schema.json`](docs/bot-ingest-schema.json)).
- **Safe Built-In Demo Mode:** Boots with 10 fictional homelab devices (`aurora-lab.example.ts.net`) and 30 fictional bots across 6 divisions so you can explore every view before connecting live infrastructure.
- **8 Built-In Themes:** `Neural Core`, `Sunset`, `Frost (Light)`, `Synthwave`, `Terminal`, `Ocean`, `Forest`, and `High Contrast`.
- **Mobile PWA, TV Mode & Command Palette:** Installable PWA for iPhone, iPad, and Android over Tailscale Serve HTTPS; chrome-free **TV / Wallboard Mode**; and fuzzy **`Cmd/Ctrl+K` Command Palette** across devices, bots, views, and themes.

---

## Architecture Overview

Homelab Command Center runs as a **single self-hosted Next.js 16 server** bound to `127.0.0.1:3847` with atomic local JSON persistence in `DATA_DIR` and zero external database dependencies.

```mermaid
flowchart LR
    subgraph Clients["Private Tailnet Clients"]
        Desktop["Desktop Browser\n(3D / 2D / TV Mode)"]
        Mobile["iPhone / iPad / Android\n(Installable PWA)"]
    end

    subgraph Proxy["Private HTTPS Edge"]
        Serve["Tailscale Serve\n(tailnet-only HTTPS, Funnel OFF)"]
    end

    subgraph Server["Homelab Command Center (127.0.0.1:3847)"]
        Auth["Auth & Security Layer\nscrypt Passphrase • HMAC Cookie\nBearer Token • SSRF Guard • TOTP 2FA"]
        NetAPI["Network APIs\n/api/network/* • /api/ops/speedtest\n/api/push • /api/terminal"]
        BotAPI["Bots & Setup APIs\n/api/bots/state • /api/bots/ingest\n/api/setup • /api/health"]
        Store[("DATA_DIR\nauth.json (0600) • config.json\ntopology-layout.json • bots-state.json")]
    end

    subgraph Sources["Homelab & AI Sources"]
        TS["Tailscale\n(tailscaled.sock / CLI / OAuth / API)"]
        Ollama["Local / Tailnet Ollama\n(:11434)"]
        Runners["Bot Runners\n(Grok / Claude / OpenAI / Gemini / Ollama)"]
    end

    Desktop --> Serve
    Mobile --> Serve
    Serve --> Auth
    Auth --> NetAPI
    Auth --> BotAPI
    NetAPI --> TS
    NetAPI --> Ollama
    Runners -- "POST /api/bots/ingest\n(Bearer Token)" --> Auth
    NetAPI <--> Store
    BotAPI <--> Store
```

Deep dive: **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)** & **[docs/API.md](docs/API.md)**.

---

## Quick Start

### 1. Docker Compose (Recommended for Home Servers & NAS)

```bash
git clone https://github.com/Semperfibuilds/homelab-command-center.git
cd homelab-command-center
cp .env.example .env
docker compose up -d --build
```

Open `http://127.0.0.1:3847` and create your first-run operator passphrase (**minimum 12 characters**).

### 2. Linux, macOS, or Raspberry Pi (`install.sh`)

```bash
curl -fsSL https://raw.githubusercontent.com/Semperfibuilds/homelab-command-center/main/install.sh | bash
```

Flags: `--demo`, `--no-serve`, `--update`, `--uninstall`, `--purge`, `--dry-run`. Installs a user `systemd` unit (`homelab-command-center.service`) or macOS `launchd` plist (`com.homelab.command-center.plist`).

### 3. Windows (`install.ps1`)

```powershell
irm https://raw.githubusercontent.com/Semperfibuilds/homelab-command-center/main/install.ps1 | iex
```

Flags: `-Demo`, `-NoServe`, `-Update`, `-Uninstall`, `-Purge`, `-DryRun`, `-InstallDir`, `-Port`, `-RepoUrl`. Registers Scheduled Task `HomelabCommandCenter`.

### 4. Local Development

```bash
npm install
DEMO_MODE=true npm run dev
```

Full install, service management, Raspberry Pi tuning, and `DATA_DIR` backup/restore instructions: **[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)**, **[docs/SETUP.md](docs/SETUP.md)**, and **[docs/MANUAL-SETUP.md](docs/MANUAL-SETUP.md)**.

---

## Tailscale Serve Setup

Bind locally to `127.0.0.1:3847` and publish privately inside your tailnet with automatic HTTPS:

```bash
tailscale status
curl -fsS http://127.0.0.1:3847/api/health
tailscale serve --bg 3847   # Also set TRUST_PROXY=true in .env
tailscale serve status   # Confirm "(tailnet only)" — keep Funnel OFF
```

`TRUST_PROXY=true` is recommended behind Tailscale Serve / reverse proxies so `X-Forwarded-Proto`, `X-Forwarded-Host`, rightmost `X-Forwarded-For` (rate limiting; `X-Real-IP` is ignored), and `TERMINAL_OWNER_LOGIN` honor proxy forwarding headers. When `TRUST_PROXY` is not `true`, `X-Forwarded-Proto` is ignored (including when Next.js standalone copies it into the request URL), while the `Secure` cookie flag is still set in production when the browser `Origin` or `Referer` is `https:` on the same `Host`. Native installers (`install.sh` / `install.ps1`) set `TRUST_PROXY=true` automatically unless `--no-serve` / `-NoServe` is passed; Docker users behind Tailscale Serve should set `TRUST_PROXY=true` in `.env`.

> **Keep Tailscale Funnel OFF.** Never expose this dashboard publicly with `tailscale funnel`. Requests carrying `Tailscale-Funnel-Request` are blocked globally with HTTP `403` via `src/proxy.ts` and auth helpers.

---

## Phone Setup

The server runs on your computer (Windows, macOS, Linux, or Raspberry Pi). Your phone or tablet connects to it privately over Tailscale and installs it as a web app, with no app store needed.

1. Finish [Quick Start](#quick-start) and [Tailscale Serve Setup](#tailscale-serve-setup) on the host computer, and leave it running.
2. Install the [Tailscale app](https://tailscale.com/download) on your phone and sign in to the same tailnet.
3. Open `https://<host>.<tailnet>.ts.net` on your phone and sign in.
4. Add it to your home screen:
   - **iPhone / iPad (Safari):** tap **Share**, then **Add to Home Screen**.
   - **Android (Chrome):** tap the **menu (⋮)**, then **Install app** (or **Add to Home screen**).

For more detail, see the [full setup guide](docs/SETUP.md#4-platform--mobile-pwa-notes), the [manual setup walkthrough](docs/MANUAL-SETUP.md#install-as-a-phone-app-pwa), and [troubleshooting](docs/TROUBLESHOOTING.md).

## AI-Assisted Setup

Open **[`SETUP-PROMPT.md`](SETUP-PROMPT.md)** and paste it into **Grok Bot**, **ChatGPT**, **Claude**, **Gemini**, or a **local Ollama** coding agent. It guides installation, verifies `/api/health` and `401` auth enforcement, configures `tailscale serve --bg 3847`, and wires up Bot Ingest without ever asking for secrets in chat.

---

## Connecting Bots (Bot Ingest v1.0)

Copy your **Bot Ingest Token** from the **Setup** tab (or set `COMMAND_CENTER_INGEST_TOKEN` in `.env`), switch to **Live Mode**, and push JSON snapshots (`<= 2 MB`) to `POST /api/bots/ingest`:

```bash
curl -fsS -X POST http://127.0.0.1:3847/api/bots/ingest \
  -H "Authorization: Bearer $COMMAND_CENTER_INGEST_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "schemaVersion": "1.0",
    "generatedAt": "2026-12-30T06:00:00.000Z",
    "bots": [
      {
        "id": "ops-watcher",
        "name": "Meridian",
        "division": "command",
        "title": "Ops Coordinator",
        "status": "working",
        "completionPct": 80,
        "currentActivity": "Verifying scheduled backup checksums"
      }
    ],
    "needsYou": [],
    "mailbox": []
  }'
```

Or run the bundled test publisher:

```bash
BOT_INGEST_TOKEN="<your-token>" ./scripts/push-bots-example.sh
```

See **[docs/BOT-INTEGRATION.md](docs/BOT-INTEGRATION.md)**, **[docs/bot-ingest-schema.json](docs/bot-ingest-schema.json)**, and **[docs/API.md](docs/API.md)**.

---

## Platform, Security & Configuration Summary

- **Platforms & PWA:** Runs on **Linux / Raspberry Pi**, **macOS**, **Windows**, and **Docker**; installs cleanly as a PWA on **iPhone**, **iPad**, and **Android** over Tailscale Serve HTTPS. See **[docs/SETUP.md](docs/SETUP.md)** and **[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)**.
- **Security Model:** Mandatory first-run passphrase (`>= 12` chars, `scrypt`), HMAC-SHA256 `HttpOnly` session cookies (revoked server-side on logout along with terminal sessions), same-origin CSRF checks, global `Tailscale-Funnel-Request` `403` block (`src/proxy.ts`), fail-closed SSRF protection (`src/lib/ssrf.ts`), opt-in allowlisted 2FA TOTP diagnostic console (`TERMINAL_ENABLED`, `TERMINAL_OWNER_LOGIN`, persistent disk lockout), and zero external runtime CDNs. See **[docs/SECURITY.md](docs/SECURITY.md)** and **[SECURITY.md](SECURITY.md)**.
- **Configuration:** Key environment variables include `BIND_HOST`, `HOSTNAME`, `PORT`, `DATA_DIR`, `DEMO_MODE`, `TRUST_PROXY`, `COMMAND_CENTER_PASSPHRASE`, `COMMAND_CENTER_SESSION_SECRET`, `COMMAND_CENTER_INGEST_TOKEN`, `TAILSCALE_SOCK`, `TAILSCALE_BIN`, `TAILSCALE_TAILNET`, `TAILSCALE_OAUTH_CLIENT_ID`, `TAILSCALE_OAUTH_CLIENT_SECRET`, `TAILSCALE_API_KEY`, `OLLAMA_URL`, `TERMINAL_ENABLED`, and `TERMINAL_OWNER_LOGIN`. Complete table with defaults & aliases: **[docs/CONFIGURATION.md](docs/CONFIGURATION.md)**.
- **Privacy Scan & Verification:** Run `npm run privacy:scan`, `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build` before committing or sharing forks.
- **Troubleshooting & FAQ:** Quick answers for Tailscale Docker socket/OAuth, proxy cookies, WebGL quality, passphrase reset, TOTP lockouts, and provider support: **[docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md)** & **[docs/FAQ.md](docs/FAQ.md)**.

---

## Documentation Index

Browse the complete documentation hub in **[docs/README.md](docs/README.md)**:

| Guide | Contents |
| --- | --- |
| **[Setup Guide](docs/SETUP.md)** & **[Manual Setup](docs/MANUAL-SETUP.md)** | Quick installers, Tailscale Serve HTTPS, AI setup, mobile PWA |
| **[Deployment & Ops](docs/DEPLOYMENT.md)** | Docker, `systemd`, `launchd`, Windows Scheduled Task, Raspberry Pi, updates, `DATA_DIR` backup/restore |
| **[Configuration](docs/CONFIGURATION.md)** | Every environment variable & runtime `config.json` option |
| **[API Reference](docs/API.md)** | All 15 routes in `src/app/api/` with auth, examples, and error codes |
| **[Bot Integration](docs/BOT-INTEGRATION.md)** | Bot Ingest v1.0 schema & multi-provider publisher examples |
| **[Architecture](docs/ARCHITECTURE.md)** & **[Security](docs/SECURITY.md)** | Component tree, 3D camera/label layout, threat model, SSRF & TOTP |
| **[Troubleshooting](docs/TROUBLESHOOTING.md)** & **[FAQ](docs/FAQ.md)** | Common error fixes and operator questions |
| **[Contributing](CONTRIBUTING.md)** • **[Security Policy](SECURITY.md)** • **[Code of Conduct](CODE_OF_CONDUCT.md)** • **[Changelog](CHANGELOG.md)** | Open-source contributor guidelines and release history |

---

## Credits & Licenses

- **First-Party Application Code (`src/`, `scripts/`, tests, installers, docs):** Licensed under the **[MIT License](LICENSE)** (`Copyright (c) 2026 Homelab Command Center Contributors`), with `SPDX-License-Identifier: MIT` headers across first-party source files.
- **Bundled Third-Party Assets (`public/`):** 3D models, PBR textures, HDRI lighting maps, local fonts (`Space Grotesk`, `Instrument Sans`, `Geist Mono`), and the modified 360-degree Manhattan dusk skyline panorama (`"360 view from ESB"` by Benjamin W. via Wikimedia Commons, **CC BY-SA 3.0**) remain under their original upstream licenses (CC0 1.0, CC BY 4.0, CC BY-SA 3.0, Apache-2.0, SIL OFL 1.1) and are **not** relicensed under MIT.
  - Summary table: **[`CREDITS.md`](CREDITS.md)**
  - Complete per-file attribution & change notices: **[`public/office/CREDITS.md`](public/office/CREDITS.md)**

---

## Roadmap

- [ ] Historical latency sparklines and 24-hour uptime bars per Tailscale node
- [ ] Optional Prometheus `/metrics` exporter behind Bearer auth
- [ ] Multi-floor / custom zone layouts for large 50+ bot fleets
- [ ] Pre-built multi-arch (`linux/amd64`, `linux/arm64`) container images for one-line Raspberry Pi & NAS deployment
- [ ] Native push notifications for Bot "Needs You" approval escalations
