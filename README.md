# Homelab Command Center

**Self-hosted command center for your Tailscale homelab network and AI bot fleet — in one lightweight, private Next.js server.**

Homelab Command Center combines a real-time 3D/2D Tailscale network operations deck with a live 3D Manhattan penthouse AI bot office. It runs on Linux, macOS, Windows, Raspberry Pi, or Docker, binds strictly to `127.0.0.1:3847`, and exposes private HTTPS access over **Tailscale Serve** (never public Tailscale Funnel).

---

## Screenshots

### Network Operations — Desktop & Phone
| 3D Neural Core & Tailnet Vitals (Desktop) | Mobile Network View (Phone) |
| --- | --- |
| ![Network Desktop](docs/screenshots/network-desktop.png) | ![Network Phone](docs/screenshots/network-phone.png) |

### AI Bot Fleet 3D Office — Desktop & Phone
| 3D Manhattan Penthouse Office (Desktop) | Mobile 3D Office (Phone) |
| --- | --- |
| ![Bots Office Desktop](docs/screenshots/bots-office-desktop.png) | ![Bots Office Phone](docs/screenshots/bots-office-phone.png) |

### Bot Inspector & Plug-and-Play Setup
| Bot Details & AI Check-In Inspector | Setup, Demo/Live Toggle & Bot Ingest |
| --- | --- |
| ![Bot Inspector](docs/screenshots/bot-inspector.png) | ![Setup Screen](docs/screenshots/setup-screen.png) |

---

## Key Features

### Network Module (Homelab & Tailscale)
- **Zero-config Tailscale auto-detection**: Reads your local Tailscale daemon (`tailscale status --json`) first, with optional Tailscale API key or OAuth credentials for Docker deployments.
- **3D Neural Core & 2D Topology Map**: Interactive Three.js Neural Core with live latency rings plus a draggable 2D SVG topology canvas with canonical revision-checked persistence.
- **Devices & Host Vitals**: Real-time CPU, RAM, disk, uptime, local Ollama model status, and authenticated per-device ping tests.
- **Ops, Speed Test & Web Push**: Quick/Fiber throughput tests counting only server-confirmed upload bytes with incompressible random payloads, uptime alerts, SSRF-hardened webhooks, and VAPID Web Push notifications.
- **2FA Diagnostic Console**: Optional, opt-in allowlisted host diagnostics protected by RFC 6238 TOTP with persistent disk-backed exponential lockout, replay protection, kill switch, audit log, and hard blocking of any `Tailscale-Funnel-Request`.

### Bots Module (AI Fleet Command)
- **3D Manhattan Penthouse Office**: Interactive Three.js office floor with walking humanoid bots, zone camera presets (Overview, Command, Engineering, Operations, Analytics, Security, Studio, Boardroom, Lounge, Coffee), adaptive quality presets (`High`, `Balanced`, `Low`), and a 2D floor plan fallback.
- **Provider-Agnostic Bot Ingest v1.0**: Push live fleet snapshots from **any** AI assistant, cron job, or automation runner (Grok Bot, ChatGPT, Claude, Gemini, local Ollama, GitHub Actions, etc.) to `POST /api/bots/ingest` using your generated Bearer token.
- **Rich Demo Mode**: Ships with a complete fictional 10-node homelab (`aurora-lab.example.ts.net`) and 30-bot / 6-division demo fleet so you can explore every view immediately before connecting live data.
- **Needs You, Inter-Bot Mailbox & Unified Alerts**: Triage decisions waiting on you, inspect inter-bot handoffs, copy AI check-in prompts with one click, and view unified Network + Bot alerts.

### Shared Experience & Security
- **First-Run Passphrase Bootstrap**: No default passwords or hardcoded secrets. On first boot, choose a passphrase (`>= 12` chars) stored with scrypt + random salt and `0600` file permissions.
- **8 Visual Themes & Command Palette**: Switch themes (`Neural Core`, `Sunset`, `Frost`, `Synthwave`, `Terminal`, `Ocean`, `Ember`, `Monochrome`) and jump to any device, bot, view, or theme via `Cmd/Ctrl + K`.
- **TV Wallboard & Mobile PWA**: Full-screen wallboard mode and installable Progressive Web App manifest + service worker for phones and tablets.

---

## Quick Start

### Option 1: AI-Assisted Setup (Easiest)
Open [`SETUP-PROMPT.md`](SETUP-PROMPT.md), copy the prompt, and paste it into your AI assistant (Claude Code, Codex, Cursor, ChatGPT, Claude, Gemini, etc.). It automatically detects whether the assistant has terminal access and walks through install, passphrase setup, Tailscale Serve HTTPS, and connecting your bot fleet.

### Option 2: One-Line Installers

**Linux / macOS / Raspberry Pi:**
```bash
git clone https://github.com/Semperfibuilds/homelab-command-center.git
cd homelab-command-center
./install.sh
```
Try Demo Mode without touching Tailscale Serve:
```bash
./install.sh --demo --no-serve
```
Supported flags: `--demo`, `--no-serve`, `--update`, `--uninstall`, `--purge`, `--dry-run`.

**Windows (PowerShell):**
```powershell
git clone https://github.com/Semperfibuilds/homelab-command-center.git
cd homelab-command-center
.\install.ps1
```
Supported flags: `-Demo`, `-NoServe`, `-Update`, `-Uninstall`, `-Purge`, `-DryRun`.

### Option 3: Docker Compose
```bash
git clone https://github.com/Semperfibuilds/homelab-command-center.git
cd homelab-command-center
docker compose up -d --build
```
Open `http://127.0.0.1:3847` (or expose privately over your tailnet with `tailscale serve --bg 3847`).

### Option 4: Local Development
```bash
npm install
DEMO_MODE=true npm run dev
```

For full manual setup, systemd/launchd/Scheduled Task details, and reverse-proxy notes, see [`docs/MANUAL-SETUP.md`](docs/MANUAL-SETUP.md).

---

## Connecting Your AI Bots (Bot Ingest v1.0)

1. Open the **Setup** tab in the app and click **Reveal** to copy your Bearer Ingest Token.
2. Push a JSON snapshot matching [`docs/bot-ingest-schema.json`](docs/bot-ingest-schema.json) to `POST /api/bots/ingest`:

```bash
curl -X POST "http://127.0.0.1:3847/api/bots/ingest" \
  -H "Authorization: Bearer <YOUR_BOT_INGEST_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{
    "schemaVersion": "1.0",
    "generatedAt": "2026-12-30T12:00:00Z",
    "bots": [
      {
        "id": "bot-ops-01",
        "name": "Ops Coordinator",
        "division": "command",
        "title": "Fleet Triage",
        "status": "working",
        "completionPct": 82,
        "currentActivity": "Reviewing overnight builds"
      }
    ]
  }'
```

See [`docs/BOT-INTEGRATION.md`](docs/BOT-INTEGRATION.md) for full schema documentation, assistant routine templates (Grok Bot, ChatGPT, Claude, Gemini, local Ollama), and [`scripts/push-bots-example.sh`](scripts/push-bots-example.sh).

---

## Security & Privacy Architecture

- **Authenticated by default**: Every data, ping, topology, speed test, push, setup, and terminal API route requires a valid `HttpOnly`, `SameSite=Lax` HMAC-signed session cookie (except `/api/health`, `/api/auth/*`, and Bearer-authenticated `/api/bots/ingest`).
- **SSRF protection (`src/lib/ssrf.ts`)**: All outbound webhook and Web Push targets enforce HTTPS, fail-closed DNS resolution, block private/loopback/CGNAT/link-local/IPv4-mapped IPv6/`.ts.net`/`.local` targets, restrict Web Push to known browser push service domains, and disable redirects (`redirect: "manual"`).
- **Private Tailnet only**: Binds to `127.0.0.1:3847` by default; installers configure private `tailscale serve --bg 3847` only and never enable public Funnel.
- **Automated Privacy Gate (`npm run privacy:scan`)**: Runs in CI and locally to verify zero personal emails, real tailnet domains, real CGNAT IPs, credentials, SSH keys, or private names appear in tracked files or commit metadata.

---

## Verification & Checks

```bash
npm run privacy:scan
npm run lint
npm run typecheck
npm test
npm run build
```

---

## License & Credits

- Application code is licensed under the [MIT License](LICENSE).
- Third-party 3D models, HDRI, textures, and fonts are locally bundled and attributed in [`CREDITS.md`](CREDITS.md).
