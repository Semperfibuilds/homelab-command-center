# Architecture Overview

Homelab Command Center is a single self-hosted **Next.js 16** (App Router + React 19 + TypeScript 5) server backed by atomic local JSON persistence (`DATA_DIR`). It requires no external database, no message broker, and no cloud account.

---

## High-Level Component Map

```text
src/
├── proxy.ts                        # Global Tailscale-Funnel-Request hard-block (HTTP 403)
├── app/
│   ├── page.tsx                    # Unified app shell entry point
│   ├── manifest.ts                 # Installable PWA web app manifest
│   └── api/                        # 15 Next.js Route Handlers (see docs/API.md)
│       ├── health/route.ts         # Public liveness probe
│       ├── auth/{bootstrap,login,logout,status}/route.ts
│       ├── network/{state,ping,topology,alerts}/route.ts
│       ├── bots/{state,ingest}/route.ts
│       ├── ops/speedtest/route.ts
│       ├── push/route.ts
│       ├── setup/route.ts
│       └── terminal/route.ts
├── components/
│   ├── CommandCenter.tsx           # Root shell, auth gate, TopBar, IconRail, TV Wallboard
│   ├── CommandPalette.tsx          # Cmd/Ctrl+K fuzzy jump across nodes, bots, views, themes
│   ├── SetupView.tsx               # Demo/Live toggle, Tailscale status, Bot Ingest snippets
│   ├── network/                    # NeuralCoreCanvas (3D), TopologyMap2D (SVG), Devices, Ops, Terminal
│   ├── bots/                       # BotsOfficeView, RosterPanel, BotInspector, NeedsYou, Mailbox, Alerts
│   └── scene/                      # R3F 3D Manhattan penthouse (OfficeScene, BotFleetLayer, ZoneLabels, CameraRig)
├── lib/
│   ├── auth.ts                     # Scrypt passphrase bootstrap, HMAC session cookies, Bearer auth
│   ├── ssrf.ts                     # validateOutboundUrl, validateOllamaUrl, pinnedHttpsRequest
│   ├── tailscale.ts                # Socket -> CLI -> Tailscale OAuth / API discovery chain
│   ├── network-label-layout.ts     # Aspect-aware 3D camera pose & 2D label decluttering engine
│   ├── office-layout.ts            # Procedural penthouse floor plan & portrait/desktop camera framing
│   ├── bot-behavior.ts             # Autonomous walking, seating, and lounge POI simulation
│   ├── bot-schema.ts               # Provider-agnostic Bot Ingest Schema v1.0 validator & normalizer
│   ├── demo-data.ts                # 100% fictional 10-node homelab + 30-bot / 6-division demo dataset
│   ├── speedtest.ts                # Server-confirmed upload & download throughput calculations
│   ├── terminal-auth.ts            # Persistent RFC 6238 TOTP 2FA, lockout, kill switch, audit log
│   └── storage.ts                  # Atomic JSON writes + backup recovery inside DATA_DIR
└── store/
    └── command-center.ts           # Zustand client state (domain, view, selections, quality, theme)
```

---

## API Routes Summary

See **[API Reference](API.md)** for full request/response schemas and HTTP status codes.

| Route | Methods | Auth | Purpose |
| --- | --- | --- | --- |
| `/api/health` | `GET` | Public | Minimal liveness check (`{ ok, service, version }`) |
| `/api/auth/status` | `GET` | Public | Reports `{ authenticated, configured, needsBootstrap }` |
| `/api/auth/bootstrap` | `POST` | Public (first run) | Sets initial operator passphrase (`>= 12` chars) |
| `/api/auth/login` | `POST` | Public (rate-limited) | Verifies passphrase and sets HMAC session cookie |
| `/api/auth/logout` | `POST` | Same-origin | Revokes dashboard & terminal sessions server-side and clears both cookies |
| `/api/network/state` | `GET` | Session | Live Tailscale nodes, host vitals, Ollama status (or Demo snapshot) |
| `/api/network/ping` | `POST` | Session | Authenticated ping probe for a single inventory device |
| `/api/network/topology` | `POST` | Session | Canonical revision-checked 2D topology coordinate persistence |
| `/api/network/alerts` | `POST` | Session | Acknowledge alerts (`ack`) or mute a device (`mute`) |
| `/api/ops/speedtest` | `GET`, `POST` | Session | Quick/Fiber download & server-confirmed upload throughput tests |
| `/api/push` | `GET`, `POST`, `DELETE` | Session | VAPID status, SSRF-validated Web Push subscriptions, wakeup test |
| `/api/bots/state` | `GET` | Session | Current bot fleet snapshot (Demo or Live ingested state) |
| `/api/bots/ingest` | `POST` | Bearer token | Provider-agnostic Bot Ingest v1.0 JSON snapshot endpoint (2 MB max) |
| `/api/setup` | `GET`, `POST` | Session | Demo/Live toggle, Tailscale status, config patch, POST token reveal/rotation |
| `/api/terminal` | `GET`, `POST` | Session + TOTP | Opt-in allowlisted host diagnostics (`TERMINAL_ENABLED`, `TERMINAL_OWNER_LOGIN`, global Funnel `403`) |

---

## 3D Visualization & Responsive Layout Design

1. **Network 3D Neural Core (`NeuralCoreCanvas.tsx` + `network-label-layout.ts`)**
   - Uses Three.js `OrbitControls` with procedural hardware meshes (routers, towers, laptops, tablets, phones, SBCs) arranged in concentric tiers around a geodesic Neural Core.
   - `computeNeuralCameraPose` adapts FOV, distance, and elevation angle (~46° on narrow portrait viewports, ~28° on desktop) so the full outer ring fits cleanly on phones (`360px` / `390px`), tablets (`820px`), and desktops (`1440px+`).
   - `layoutNetworkLabels` clamps every projected pill inside viewport safe bounds, maintains a keep-out box around the central core, and resolves 2D AABB collisions radially outward so no labels overlap or obscure their pedestals.

2. **Bots 3D Manhattan Penthouse (`OfficeScene.tsx`, `BotFleetLayer.tsx`, `office-layout.ts`)**
   - Built with React Three Fiber (`@react-three/fiber` + `@react-three/drei`) using locally bundled GLB furniture, PBR textures, HDRI interior lighting, and a 360° Manhattan dusk panorama (`8192×4096` desktop / `4096×2048` phone).
   - `fitOverviewCamera` switches between wide landscape and deep portrait framing so phones and portrait tablets frame the furnished floor edge-to-edge without empty foreground wood floor.
   - `BotFleetLayer` runs ray-AABB opaque-wall occlusion (`nametag-visibility.ts`) and priority-sorted 2D bounding-box decluttering so floating nametags sit strictly above their own visible robots and open `BotInspector` on tap/click.
   - Both 3D modules offer one-click 2D fallbacks (`TopologyMap2D` and `FloorPlan2D`) and automatic fallback when WebGL is unavailable.

---

## Local Persistence (`DATA_DIR`)

All runtime state lives under `DATA_DIR` (`0700`; default `./data`, or `/data` in Docker):

- `auth.json` (`0600`) — `scrypt` passphrase hash + salt, session secret, session epoch, Bearer ingest token
- `config.json` (`0600`) — Demo/Live mode preference, Ollama URL, webhook URL, workspace/assistant links, device labels
- `topology-layout.json` (`0644`) — Saved 2D topology coordinates & monotonic revision counter
- `network-aux.json` (`0644`) — Telemetry history, network alerts, and device mute windows
- `bots-state.json` (`0644`) — Latest validated Bot Ingest v1.0 snapshot
- `speedtests.json` (`0644`) — Quick/Fiber speed test history (up to 60 entries)
- `webpush-vapid.json` (`0600`) & `webpush-subs.json` (`0600`) — VAPID keypair and Web Push subscriptions
- `terminal-2fa.json` (`0600`), `terminal-sessions.json` (`0600`), `terminal.disabled` (`0600`), `terminal-audit.jsonl` (`0600`) — Optional 2FA console state, hashed sessions, kill switch & audit trail
