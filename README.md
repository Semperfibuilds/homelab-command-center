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
  <a href="#ai-assisted-setup">AI Setup</a> •
  <a href="#connecting-bots-bot-ingest-v10">Bot Ingest API</a> •
  <a href="#security-model">Security</a> •
  <a href="#configuration--environment-variables">Config</a>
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

- **Network Module (`Network`):**
  - **3D Neural Core** (`Three.js`) with procedural hardware meshes (routers, towers, laptops, tablets, phones, SBCs), concentric ring layout, aspect-aware portrait/desktop framing, and collision-free 2D label decluttering.
  - **2D Topology Map** with draggable node positions saved atomically with monotonic revision tracking (`/api/network/topology`), plus automatic fallback when WebGL is unavailable.
  - **Zero-config Tailscale discovery** across local `tailscaled.sock`, the `tailscale` CLI, Tailscale OAuth clients, or a Tailscale API key — plus live ICMP/TCP ping (`/api/network/ping`), local Ollama auto-probe, server-confirmed Quick/Fiber speed tests (`/api/ops/speedtest`), SSRF-safe webhook & Web Push uptime alerts, and an opt-in TOTP-protected host diagnostic console (`/api/terminal`).
- **Bots 3D Office (`Bots`):**
  - Interactive **3D Manhattan penthouse office** (`@react-three/fiber` + `@react-three/drei`) with locally bundled GLB furniture, PBR materials, dusk skyline panorama, walking robots, glass meeting rooms, and ray-occluded nametags that stay cleanly above visible bots.
  - **2D Floor Plan** toggle, **Fleet Roster**, **Needs You** approval/action queue, **Mailbox** inter-bot feed, **Alerts** timeline, and slide-over **Bot Inspector** with model, uptime, token/cost stats, and recent task logs.
- **Provider-Agnostic Bot Ingest API v1.0 (`POST /api/bots/ingest`):**
  - Push live snapshots from any agent runtime — OpenAI, Anthropic Claude, Google Gemini, xAI Grok, Ollama, LangGraph, CrewAI, AutoGen, or custom scripts — over a single Bearer-authenticated JSON endpoint ([`docs/bot-ingest-schema.json`](docs/bot-ingest-schema.json)).
- **Safe Built-In Demo Mode:**
  - Boots into **Demo Mode** out of the box with **10 fictional homelab devices** and **30 fictional bots across 6 divisions** so you can explore every screen before connecting live Tailscale or bot feeds. Switch to Live Mode in one click on the **Setup** tab (or via `DEMO_MODE=false`).
- **8 Built-In Themes:**
  - `Neural Core`, `Sunset`, `Frost (Light)`, `Synthwave`, `Terminal`, `Ocean`, `Forest`, and `High Contrast` — persisted in the browser and switchable from the top bar or Command Palette.
- **Installable Mobile PWA:**
  - Full Web App Manifest (`src/app/manifest.ts`) and custom app icons for **iPhone**, **iPad**, and **Android** over private Tailscale Serve HTTPS.
- **TV / Wallboard Mode:**
  - Toggle **TV Mode** from the top bar (or press `Cmd/Ctrl+K`) to hide navigation chrome and maximize the live 3D/2D status canvas on a wall monitor or tablet dock.
- **Command Palette (`Cmd/Ctrl+K`):**
  - Fuzzy search across every network device, bot, module tab, theme, Demo/Live mode, and quick action without touching the mouse.

---

## Architecture Overview

Homelab Command Center runs as a **single self-hosted Next.js 16 server** bound to `127.0.0.1:3847` with zero external database dependencies. All state is stored atomically as JSON files in `DATA_DIR` (`./data` locally or `/data` in Docker).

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
        Store[("DATA_DIR\nauth.json (0600) • config.json\nnetwork-state.json • bots-live.json")]
    end

    subgraph Sources["Homelab & AI Sources"]
        TS["Tailscale\n(tailscaled.sock / CLI / API / OAuth)"]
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

See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for the complete source tree, 15-route API map, 3D label-decluttering design, and `DATA_DIR` persistence layout.

---

## Quick Start

### 1. Docker Compose (Recommended for Home Servers & NAS)

```bash
git clone https://github.com/Semperfibuilds/homelab-command-center.git
cd homelab-command-center
cp .env.example .env
# Optional: set DEMO_MODE=true in .env to start in Demo Mode immediately
docker compose up -d --build
```

Open `http://127.0.0.1:3847`, choose your operator passphrase (**minimum 12 characters**), and you're in. Data persists in the `hcc-data` Docker volume (`/data`).

### 2. Linux, macOS, or Raspberry Pi (`install.sh`)

```bash
git clone https://github.com/Semperfibuilds/homelab-command-center.git
cd homelab-command-center
./install.sh
```

Or install directly from GitHub:

```bash
curl -fsSL https://raw.githubusercontent.com/Semperfibuilds/homelab-command-center/main/install.sh | bash
```

Flags: `--demo`, `--no-serve`, `--update`, `--uninstall`, `--purge`, `--dry-run`.
Sets up a background **systemd user service** (`homelab-command-center.service`) on Linux/Raspberry Pi or a **launchd LaunchAgent** (`com.homelab.command-center.plist`) on macOS.

### 3. Windows (`install.ps1`)

```powershell
git clone https://github.com/Semperfibuilds/homelab-command-center.git
cd homelab-command-center
.\install.ps1
```

Or install directly via PowerShell:

```powershell
irm https://raw.githubusercontent.com/Semperfibuilds/homelab-command-center/main/install.ps1 | iex
```

Flags: `-Demo`, `-NoServe`, `-Update`, `-Uninstall`, `-Purge`, `-DryRun`, `-InstallDir`, `-Port`, `-RepoUrl`.
Registers a background Scheduled Task named `HomelabCommandCenter`.

### 4. Local Development

```bash
npm install
DEMO_MODE=true npm run dev
```

For full OS-specific details, see [`docs/SETUP.md`](docs/SETUP.md) and [`docs/MANUAL-SETUP.md`](docs/MANUAL-SETUP.md).

---

## Tailscale Serve Setup

Homelab Command Center listens on `127.0.0.1:3847` by default so nothing on your LAN or the public internet can reach it directly. Publish it privately to your own Tailscale devices with automatic HTTPS certificates:

1. **Verify Tailscale is connected on the host:**
   ```bash
   tailscale status
   ```
2. **Confirm the server is healthy locally:**
   ```bash
   curl -fsS http://127.0.0.1:3847/api/health
   # {"ok":true,"service":"homelab-command-center","version":"1.0.0"}
   ```
3. **Publish privately inside your tailnet via Tailscale Serve:**
   ```bash
   tailscale serve --bg 3847
   ```
4. **Confirm Funnel is OFF (tailnet-only):**
   ```bash
   tailscale serve status
   ```
   Verify the output shows `(tailnet only)` pointing to `http://127.0.0.1:3847`.
5. **Enable proxy header trust (if running with `.env`):**
   Set `TRUST_PROXY=true` in `.env` so session cookies detect HTTPS via `X-Forwarded-Proto`.

> **Keep Tailscale Funnel OFF.** Never expose your homelab dashboard to the public internet with `tailscale funnel`. The optional 2FA diagnostic console hard-blocks `Tailscale-Funnel-Request` headers with HTTP `403`.

---

## AI-Assisted Setup

Want an AI assistant to install, configure Tailscale Serve, and wire up your bot feed step by step?

Open **[`SETUP-PROMPT.md`](SETUP-PROMPT.md)** and paste it into:
- **Grok Bot**
- **ChatGPT** (Codex / Agent / Chat)
- **Claude** (Claude Code / Desktop / Web)
- **Gemini** (CLI / Web)
- **Local Ollama** (or any self-hosted coding agent)

The prompt automatically adapts to **tool-capable agents** (verifies Node 20+/Git/Tailscale, runs `install.sh` / `install.ps1` or Docker Compose, checks `/api/health` and `401` on `/api/network/state`, enables `tailscale serve --bg 3847`) and **chat-only assistants** (gives one copy-pasteable command at a time for your OS and never asks for secrets in chat).

---

## Connecting Bots (Bot Ingest v1.0)

1. Open the **Setup** tab in the dashboard, reveal or copy your **Bot Ingest Token** (or set `COMMAND_CENTER_INGEST_TOKEN` in `.env`), and switch to **Live Mode**.
2. Push snapshots on a schedule (every 30–60 seconds via cron, systemd timer, or your agent orchestrator) to `POST /api/bots/ingest`:

```bash
curl -fsS -X POST http://127.0.0.1:3847/api/bots/ingest \
  -H "Authorization: Bearer $COMMAND_CENTER_INGEST_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "schemaVersion": "1.0",
    "source": "my-agent-runner",
    "generatedAt": "2026-01-01T00:00:00.000Z",
    "bots": [
      {
        "id": "ops-watcher",
        "name": "Ops Watcher",
        "role": "Infra Monitor",
        "division": "Operations",
        "model": "llama-3.3-70b",
        "status": "working",
        "task": "Checking homelab backup checksums",
        "zone": "operations"
      }
    ],
    "needsYou": [],
    "alerts": [],
    "mailbox": []
  }'
```

You can also run the bundled example script:

```bash
COMMAND_CENTER_INGEST_TOKEN="<your-token>" ./scripts/push-bots-example.sh
```

- **Full schema:** [`docs/bot-ingest-schema.json`](docs/bot-ingest-schema.json)
- **Integration guide (Python, Node.js, cron, systemd, Docker, multi-provider examples):** [`docs/BOT-INTEGRATION.md`](docs/BOT-INTEGRATION.md)
- **Assistant routine templates (Grok / Claude / OpenAI / Gemini / Ollama):** [`docs/ASSISTANT-ROUTINES.md`](docs/ASSISTANT-ROUTINES.md)

---

## Platform Notes

| Platform | Install Method | Notes |
| --- | --- | --- |
| **Linux / Raspberry Pi** | `./install.sh` or Docker Compose | Installs user systemd unit (`homelab-command-center.service`). On Raspberry Pi or low-power GPUs, switch 3D quality to **Low** or use **2D Map / 2D Floor Plan**. |
| **macOS** | `./install.sh` or Docker Desktop | Installs LaunchAgent (`com.homelab.command-center.plist`). Auto-detects both Homebrew and Mac App Store Tailscale binaries. |
| **Windows** | `.\install.ps1` or Docker Desktop | Creates `HomelabCommandCenter` Scheduled Task and detects `tailscale.exe` automatically. |
| **iPhone (Safari PWA)** | Tailscale app + Safari → **Share → Add to Home Screen** | Portrait-tuned 3D camera angles, edge-clamped labels, bottom navigation dock, and slide-over inspector drawer. |
| **iPad (Safari PWA)** | Tailscale app + Safari → **Share → Add to Home Screen** | Full split-view and portrait/landscape tablet framing; great for desk wallboard mode. |
| **Android (Chrome PWA)** | Tailscale app + Chrome → **Menu (⋮) → Install app** | Verified on compact 360×780 viewports with zero label clipping or overlap. |

---

## Security Model

Homelab Command Center is designed to stay strictly inside your private network:

- **First-run passphrase bootstrap:** No default passwords. First visit requires a passphrase of **at least 12 characters**, hashed with `scrypt` + per-install salt and stored in `DATA_DIR/auth.json` (`0600`).
- **Signed `HttpOnly` sessions:** HMAC-SHA256 cookies (`SameSite=Lax`, `Secure` over HTTPS / `TRUST_PROXY=true`) protect every API route except `/api/health`, `/api/auth/*`, and Bearer-authenticated `/api/bots/ingest`.
- **Fail-closed SSRF protection (`src/lib/ssrf.ts`):** All alert webhooks and Web Push subscriptions enforce HTTPS, reject `.local`/`.internal`/`.ts.net`/private/loopback/CGNAT/link-local DNS resolutions, validate push hosts, and disable automatic redirects (`redirect: "manual"`).
- **Opt-in 2FA diagnostic console:** Disabled by default (`TERMINAL_ENABLED=false`). When enabled, only 7 read-only host commands (`uptime`, `hostname`, `uname -a`, `df -h`, `free -h`, `tailscale status`, `tailscale serve status`) are allowlisted via `execFile`, gated by RFC 6238 TOTP with persistent disk-backed lockout (`DATA_DIR/terminal-2fa.json`), kill switch (`terminal.disabled`), JSONL audit log, and hard HTTP `403` rejection of `Tailscale-Funnel-Request`.
- **Zero external runtime assets:** All 3D `.glb` models, PBR textures, HDRI maps, and fonts are served locally from `public/`.

Read the complete security architecture in [`docs/SECURITY.md`](docs/SECURITY.md).

---

## Configuration & Environment Variables

All configuration is optional — sensible local-only defaults work out of the box (see [`.env.example`](.env.example)).

| Variable | Default | Description |
| --- | --- | --- |
| `BIND_HOST` | `127.0.0.1` | Host interface bound by installers / `.env` (Docker binds `127.0.0.1:3847:3847` on host). |
| `PORT` | `3847` | Local HTTP port for the Next.js server. |
| `DATA_DIR` | `./data` (`/data` in Docker) | Directory for `auth.json`, `config.json`, topology state, live bot snapshots, and audit logs. |
| `DEMO_MODE` | `true` (`false` in Docker Compose) | `true` boots with 10 fictional homelab devices + 30 fictional bots; `false` uses live Tailscale + Bot Ingest. |
| `COMMAND_CENTER_PASSPHRASE` | *(first-run web prompt)* | Pre-seed operator passphrase (min 12 chars). Alias: `DASHBOARD_PASSPHRASE`. |
| `COMMAND_CENTER_SESSION_SECRET` | *(auto-generated)* | HMAC session signing secret (min 32 chars). Alias: `SESSION_SECRET`. |
| `COMMAND_CENTER_INGEST_TOKEN` | *(auto-generated)* | Bearer token for `POST /api/bots/ingest` (min 24 chars). Alias: `BOT_INGEST_TOKEN`. |
| `TRUST_PROXY` | `false` | Set `true` behind Tailscale Serve or a TLS reverse proxy so `X-Forwarded-Proto` marks cookies `Secure`. |
| `TAILSCALE_SOCK` | `/run/tailscale/tailscaled.sock` | Local `tailscaled` Unix socket path for zero-config live node discovery. |
| `TAILSCALE_BIN` | *(auto-detected)* | Explicit path to the `tailscale` CLI binary if not on `PATH`. |
| `TAILSCALE_TAILNET` | `-` | Tailscale tailnet name (used with OAuth client or API key). |
| `TAILSCALE_OAUTH_CLIENT_ID` | *(unset)* | Tailscale OAuth client ID (`devices:core:read` scope). |
| `TAILSCALE_OAUTH_CLIENT_SECRET` | *(unset)* | Tailscale OAuth client secret. |
| `TAILSCALE_API_KEY` | *(unset)* | Alternative Tailscale API key for cloud API polling. |
| `OLLAMA_URL` | `auto` | Probes localhost and tailnet peers on `:11434`, set an explicit `http://host:11434`, or `off`. |
| `WORKSPACE_CHAT_URL` | *(unset)* | Optional link to your team/homelab chat tool in the UI. |
| `WORKSPACE_DOCS_URL` | *(unset)* | Optional link to your runbooks/docs wiki in the UI. |
| `ASSISTANT_LAUNCH_URL` | *(unset)* | Optional deep-link template with `{bot}` and `{prompt}` placeholders. |
| `TERMINAL_ENABLED` | `false` | Set `true` to enable the TOTP-protected allowlisted host diagnostic console. |

**Installer overrides (`install.sh`):** `HCC_INSTALL_DIR`, `HCC_DATA_DIR`, `HCC_PORT`, `HCC_REPO_URL`.

---

## Privacy Scan

Before pushing commits or sharing screenshots, run the built-in privacy scanner:

```bash
npm run privacy:scan
```

`scripts/privacy-scan.mjs` scans every tracked file and branch commit author/committer metadata for personal emails, real `.ts.net` tailnet names, private/CGNAT IPs outside RFC 5737 / demo ranges, private keys, bearer tokens, and salted SHA-256 blocklist hashes.

Other verification commands from `package.json`:

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

---

## Troubleshooting & FAQ

- **Why do I see Demo devices and fictional bots after starting?**
  Homelab Command Center defaults to Demo Mode (`DEMO_MODE=true`) when first started outside Docker Compose so you can inspect the UI safely. Open the **Setup** tab and toggle to **Live Mode**, or set `DEMO_MODE=false` in `.env`.
- **Tailscale shows "Not Connected" in Docker.**
  On Linux, uncomment the read-only socket mount `/var/run/tailscale/tailscaled.sock:/var/run/tailscale/tailscaled.sock:ro` in `docker-compose.yml`. On macOS/Windows Docker Desktop (or remote servers), configure `TAILSCALE_OAUTH_CLIENT_ID`, `TAILSCALE_OAUTH_CLIENT_SECRET`, and `TAILSCALE_TAILNET` in `.env`.
- **Session cookie doesn't stick behind Tailscale Serve.**
  Set `TRUST_PROXY=true` in `.env` and restart the service so Next.js honors `X-Forwarded-Proto: https`.
- **3D view is slow or WebGL isn't available on my device.**
  Use the **Quality** selector (`Low` / `Medium` / `High`) in the top bar or switch to **2D Map** (Network) / **2D Plan** (Bots). Both views automatically fall back to 2D if WebGL fails to initialize.
- **How do I reset a forgotten passphrase?**
  Stop the server, remove `DATA_DIR/auth.json`, and restart — the app will re-enter first-run bootstrap on the next visit.
- **Does this work with Claude, Grok, ChatGPT, Gemini, or local Ollama?**
  Yes. Bot Ingest v1.0 is completely model- and provider-agnostic — any script or orchestrator that can send a JSON `POST` to `/api/bots/ingest` shows up in the 3D office, Fleet Roster, Needs You, Mailbox, and Alerts views.

---

## Credits & Licenses

- **Application Code:** Licensed under the [MIT License](LICENSE).
- **3D Office Assets, Panorama & Local Fonts:** All bundled 3D models, PBR textures, HDRI lighting maps, the Manhattan skyline panorama, and local fonts (`Space Grotesk`, `Instrument Sans`, `Geist Mono`) are attributed by file and license (CC0 1.0, CC BY-SA 3.0, CC BY 4.0, Apache-2.0, SIL OFL 1.1) in:
  - [`CREDITS.md`](CREDITS.md) — High-level third-party summary
  - [`public/office/CREDITS.md`](public/office/CREDITS.md) — Full per-file attribution table & source links

---

## Roadmap

- [ ] Historical latency sparklines and 24-hour uptime bars per Tailscale node
- [ ] Optional Prometheus `/metrics` exporter behind Bearer auth
- [ ] Multi-floor / custom zone layouts for large 50+ bot fleets
- [ ] Pre-built multi-arch (`linux/amd64`, `linux/arm64`) container images for one-line Raspberry Pi & NAS deployment
- [ ] Native push notifications for Bot "Needs You" approval escalations
