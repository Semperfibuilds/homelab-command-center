# Frequently Asked Questions (FAQ)

### Is Homelab Command Center free and open source?
Yes. All first-party application code in `src/`, `scripts/`, tests, installers, and documentation is licensed under the **[MIT License](../LICENSE)** (`Copyright (c) 2026 Homelab Command Center Contributors`). Bundled third-party 3D models, PBR textures, HDRI maps, fonts, and the Manhattan skyline panorama in `public/` remain under their original open licenses (CC0 1.0, CC BY 4.0, CC BY-SA 3.0, Apache-2.0, SIL OFL 1.1) — see [`CREDITS.md`](../CREDITS.md) and [`public/office/CREDITS.md`](../public/office/CREDITS.md).

### Does it phone home, send telemetry, or load assets from external CDNs?
No. There is zero telemetry, no external analytics, and no CDN asset loading at runtime — every 3D `.glb` model, texture, HDRI map, panorama, and font is bundled locally in `public/`. Outbound network calls happen only when you explicitly configure Tailscale cloud API/OAuth polling, run a manual speed test (`speed.cloudflare.com`), or configure an HTTPS alert webhook / Web Push endpoint.

### Does it require a database (PostgreSQL, Redis, SQLite)?
No. All state is stored atomically as local JSON files inside `DATA_DIR` (`./data` locally or `/data` in Docker) with backup-recovery reads (`src/lib/storage.ts`).

### Should I use Tailscale Serve or Tailscale Funnel?
**Always use `tailscale serve --bg 3847` (private to your tailnet) and keep Funnel OFF.** Tailscale Serve gives your own devices automatic HTTPS certificates without exposing your homelab dashboard to the public internet. Requests carrying `Tailscale-Funnel-Request` are blocked globally with HTTP `403` via `src/proxy.ts` and auth helpers.

### Which AI models and agent frameworks work with the Bots 3D Office?
Any of them. Bot Ingest v1.0 (`POST /api/bots/ingest`) is completely provider- and model-agnostic. You can push live fleet snapshots from **Grok**, **Claude**, **OpenAI / ChatGPT**, **Gemini**, **local Ollama**, **LangGraph**, **CrewAI**, **AutoGen**, or simple cron/bash/Python scripts. See [`BOT-INTEGRATION.md`](BOT-INTEGRATION.md) and [`bot-ingest-schema.json`](bot-ingest-schema.json).

### Can I try it without connecting my real Tailscale network or bots?
Yes. Start with `DEMO_MODE=true` (the default for `npm run dev` and `./install.sh --demo`). Demo Mode loads 10 fictional homelab devices (`aurora-lab.example.ts.net`) and 30 fictional bots across 6 divisions so you can test every 3D/2D view, theme, and mobile PWA layout safely.

### Does it work on iPhone, iPad, and Android?
Yes. Connect your phone/tablet to Tailscale, open `https://<host>.<tailnet>.ts.net`, and install it as a PWA (**Share → Add to Home Screen** on iOS/iPadOS Safari, or **Menu → Install app** on Android Chrome). Portrait viewports automatically use tuned 3D camera angles, edge-clamped labels, bottom dock navigation, and tap-to-open inspector sheets.

### Can I run it on a Raspberry Pi or mini PC?
Yes. It runs smoothly on Raspberry Pi 4/5, Intel N100 mini PCs, NAS boxes (via Docker Compose), macOS, Linux, and Windows. See [`DEPLOYMENT.md`](DEPLOYMENT.md) for Raspberry Pi build memory and 3D quality tips.

### Why is `npm run privacy:scan` included?
Because homelab dashboards are often forked or customized with personal tailnet names, LAN IPs, or agent names. Running `npm run privacy:scan` before committing ensures no personal emails, real `.ts.net` hostnames, non-demo private IPs, tokens, or private keys leak into Git history or pull requests.
