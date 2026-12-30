# Changelog

All notable changes to **Homelab Command Center** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [1.0.0] - 2026-12-30

### Added
- **Unified Self-Hosted Command Center (Next.js 16 + React 19 + TypeScript 5):** Single local-first server bound to `127.0.0.1:3847` with atomic JSON persistence under `DATA_DIR` and zero external database requirements.
- **Network Module:**
  - Interactive **3D Neural Core** (`Three.js`) with procedural hardware models, aspect-aware portrait/desktop framing (`computeNeuralCameraPose`), and collision-free, edge-clamped 2D label decluttering (`layoutNetworkLabels`).
  - Draggable **2D Topology Map** with monotonic revision persistence (`POST /api/network/topology`) and automatic WebGL fallback.
  - Zero-config **Tailscale discovery** across local `tailscaled.sock`, the `tailscale` CLI, Tailscale OAuth clients, and Tailscale API keys.
  - Authenticated device ping (`POST /api/network/ping`), local/tailnet Ollama probing, server-confirmed Quick/Fiber speed tests (`GET`/`POST /api/ops/speedtest`), uptime alerts with SSRF-guarded webhooks & VAPID Web Push (`/api/push`), and an opt-in RFC 6238 TOTP 2FA host diagnostic console (`/api/terminal`).
- **Bots 3D Office Module:**
  - Interactive **3D Manhattan penthouse office** (`@react-three/fiber` + `@react-three/drei`) with locally bundled GLB furniture, PBR textures, dusk skyline panorama, autonomous walking bots, glass meeting rooms, and ray-occluded nametags.
  - **2D Floor Plan** fallback, **Fleet Roster**, slide-over **Bot Inspector**, **Needs You** approval inbox, **Mailbox** inter-bot feed, and **Alerts** timeline.
  - Provider-agnostic **Bot Ingest API v1.0** (`POST /api/bots/ingest`) validated against [`docs/bot-ingest-schema.json`](docs/bot-ingest-schema.json) with Bearer token authentication and example push script ([`scripts/push-bots-example.sh`](scripts/push-bots-example.sh)).
- **Shell, Onboarding & Demo Mode:**
  - Safe built-in **Demo Mode** with 10 fictional homelab devices (`aurora-lab.example.ts.net`) and 30 fictional bots across 6 divisions.
  - First-run passphrase bootstrap (min 12 chars, `scrypt` hashing, `0600` file permissions, HMAC-SHA256 `HttpOnly` session cookies).
  - 8 built-in themes (`Neural Core`, `Sunset`, `Frost (Light)`, `Synthwave`, `Terminal`, `Ocean`, `Forest`, `High Contrast`), `Cmd/Ctrl+K` Command Palette, **TV / Wallboard Mode**, and installable mobile **PWA** (iPhone, iPad, Android).
  - Cross-platform deployment via **Docker Compose**, `install.sh` (Linux/macOS/Raspberry Pi), `install.ps1` (Windows Scheduled Task), private **Tailscale Serve** HTTPS setup, and pasteable AI-assisted onboarding ([`SETUP-PROMPT.md`](SETUP-PROMPT.md)).
- **Security, Privacy & Documentation:**
  - Automated privacy scanner (`npm run privacy:scan`) guarding tracked files and branch commit metadata.
  - Full MIT licensing (`LICENSE`, `package.json`, SPDX headers on first-party code) with strict separation from CC/Apache/OFL third-party assets (`CREDITS.md`, `public/office/CREDITS.md`).
  - Complete documentation suite under `docs/` (`README.md`, `API.md`, `ARCHITECTURE.md`, `BOT-INTEGRATION.md`, `CONFIGURATION.md`, `DEPLOYMENT.md`, `FAQ.md`, `MANUAL-SETUP.md`, `SECURITY.md`, `SETUP.md`, `TROUBLESHOOTING.md`) and optimized Demo Mode screenshots in `docs/screenshots/`.
