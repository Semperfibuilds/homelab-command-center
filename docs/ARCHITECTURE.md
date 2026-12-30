# Architecture Overview

Homelab Command Center is a single self-hosted **Next.js 16** (App Router + React 19 + TypeScript 5) server backed by atomic local JSON persistence (`DATA_DIR`). It requires no external database, no message broker, and no cloud account.

---

## High-Level Component Map

```text
src/
├── app/
│   ├── page.tsx                    # Unified app shell entry point
│   ├── manifest.ts                 # Installable PWA web app manifest
│   └── api/                        # 15 authenticated Next.js Route Handlers
│       ├── health/route.ts         # Public liveness probe
│       ├── auth/{bootstrap,login,logout,status}/route.ts
│       ├── network/{state,ping,topology,alerts}/route.ts
│       ├── bots/{state,ingest}/route.ts
│       ├── ops/speedtest/route.ts
│       ├── push/route.ts
│       ├── setup/route.ts
│       └── terminal/route.ts
├── components/
│   ├── AppShell.tsx                # Top bar, navigation rail/dock, TV mode, Command Palette
│   ├── CommandPalette.tsx          # Cmd/Ctrl+K fuzzy jump across nodes, bots, views, themes
│   ├── network/                    # NeuralCoreCanvas (3D), TopologyMap2D (SVG), Devices, Ops, Console
│   ├── bots/                       # BotsOfficeView, RosterPanel, BotInspector, NeedsYou, Mailbox, Alerts
│   ├── scene/                      # R3F 3D Manhattan penthouse (OfficeScene, BotFleetLayer, ZoneLabels, CameraRig)
│   └── setup/                      # SetupView (Demo/Live toggle, Tailscale status, Bot Ingest snippets)
├── lib/
│   ├── auth.ts                     # Scrypt passphrase bootstrap, HMAC session cookies, Bearer auth
│   ├── ssrf.ts                     # Outbound HTTPS + DNS SSRF guard for webhooks & Web Push
│   ├── tailscale.ts                # Socket -> CLI -> Tailscale API / OAuth discovery chain
│   ├── network-label-layout.ts     # Aspect-aware 3D camera pose & 2D label decluttering engine
│   ├── office-layout.ts            # Procedural penthouse floor plan & portrait/desktop camera framing
│   ├── bot-sim.ts                  # Autonomous walking, seating, coffee/lounge POI simulation
│   ├── bot-ingest.ts               # Provider-agnostic Bot Ingest Schema v1.0 validator & normalizer
│   ├── demo-data.ts                # 100% fictional 10-node homelab + 30-bot / 6-division demo dataset
│   ├── speedtest.ts                # Server-confirmed upload & download throughput calculations
│   ├── terminal-auth.ts            # Persistent RFC 6238 TOTP 2FA, lockout, kill switch, audit log
│   └── storage.ts                  # Atomic JSON writes + backup recovery inside DATA_DIR
└── store/
    └── command-center.ts           # Zustand client state (domain, view, selections, quality, theme)
```

---

## API Routes Summary

| Route | Methods | Auth | Purpose |
| --- | --- | --- | --- |
| `/api/health` | `GET` | Public | Minimal liveness check (`{ ok, service, version }`) |
| `/api/auth/status` | `GET` | Public | Reports `{ initialized, authenticated }` for first-run bootstrap |
| `/api/auth/bootstrap` | `POST` | Public (first run only) | Sets initial operator passphrase (`>= 12` chars) |
| `/api/auth/login` | `POST` | Public | Verifies passphrase and sets HMAC session cookie |
| `/api/auth/logout` | `POST` | Session | Clears session cookie |
| `/api/network/state` | `GET` | Session | Live Tailscale nodes, host vitals, Ollama status (or Demo snapshot) |
| `/api/network/ping` | `POST` | Session | Authenticated ICMP/TCP latency probe for a single device |
| `/api/network/topology` | `GET`, `PUT` | Session | Canonical revision-checked 2D topology coordinate persistence |
| `/api/network/alerts` | `GET`, `POST`, `DELETE` | Session | Uptime alert rules, webhook targets (SSRF-guarded), alert history |
| `/api/ops/speedtest` | `GET`, `POST` | Session | Quick/Fiber download & server-confirmed upload throughput tests |
| `/api/push` | `GET`, `POST`, `DELETE` | Session | VAPID key status and SSRF-validated Web Push subscriptions |
| `/api/bots/state` | `GET` | Session | Current bot fleet snapshot (Demo or Live ingested state) |
| `/api/bots/ingest` | `POST` | Bearer token | Provider-agnostic Bot Ingest v1.0 JSON snapshot endpoint |
| `/api/setup` | `GET`, `PATCH`, `POST` | Session | Demo/Live toggle, Tailscale status, token reveal/rotation |
| `/api/terminal` | `GET`, `POST` | Session + TOTP | Opt-in allowlisted host diagnostics (blocks Funnel with `403`) |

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

All runtime state lives under `DATA_DIR` (default `./data`, or `/data` in Docker):

- `auth.json` (`0600`) — Scrypt passphrase hash + salt, session secret, Bearer ingest token
- `config.json` — Demo/Live mode preference, Ollama URL, optional workspace & assistant URLs
- `network-state.json` — Saved 2D topology coordinates, monotonic revision counter, alert rules & history
- `bots-live.json` — Latest validated Bot Ingest v1.0 snapshot
- `push-subscriptions.json` — VAPID keypair + Web Push subscriber endpoints
- `terminal-2fa.json` (`0600`), `terminal.disabled`, `terminal-audit.jsonl` — Optional 2FA console state & audit trail
