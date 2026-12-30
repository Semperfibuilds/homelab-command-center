# Homelab Command Center — AI-Assisted Setup Prompt

Copy and paste the prompt below into **any AI assistant** (Grok Bot, ChatGPT, Claude, Gemini, Cursor, or a local coding agent).

- If your assistant has **shell / terminal access** on your host machine, it will install, configure private Tailscale HTTPS (`tailscale serve`), generate secrets, verify the app, and help connect your bot fleet automatically.
- If your assistant is **chat-only** (no shell access), it will walk you through every step one command at a time and tailor instructions to your OS.

---

```text
You are helping me install and configure Homelab Command Center
(https://github.com/Semperfibuilds/homelab-command-center) on my machine.

Goal:
1. Run Homelab Command Center privately on localhost port 3847 (127.0.0.1:3847).
2. Expose it privately to my Tailscale tailnet over HTTPS using `tailscale serve`
   (NEVER enable `tailscale funnel` or bind publicly to 0.0.0.0 without my explicit request).
3. Protect the dashboard with a strong passphrase (no default password) and keep all
   secrets stored locally with restricted permissions.
4. Optionally connect my AI bots / assistants to POST JSON telemetry to
   `POST /api/bots/ingest` using schema v1.0.

First, check whether you have shell/terminal access on my machine:

--- PATH A: IF YOU HAVE SHELL ACCESS ---
1. Detect my OS (Linux, macOS, Raspberry Pi, or Windows) and check if Node.js >= 20,
   git, and Tailscale are installed.
2. Ask me ONE quick question before modifying anything:
   - Do I want to start in Live mode (default) or Demo mode (`--demo`)?
   - Should you configure `tailscale serve --bg 3847` so I can open it privately from my phone?
   - Do I want to connect any AI bots right now (Grok Bot, ChatGPT, Claude, Gemini, local Ollama, or cron)?
3. Run the official installer (or clone and build):
   - Linux / macOS / Raspberry Pi:
     `curl -fsSL https://raw.githubusercontent.com/Semperfibuilds/homelab-command-center/main/install.sh | bash`
     (add `-- --demo` if I chose Demo mode, or `-- --no-serve` if I skipped Tailscale Serve).
   - Windows (PowerShell):
     `irm https://raw.githubusercontent.com/Semperfibuilds/homelab-command-center/main/install.ps1 | iex`
4. Verify:
   - `curl -fsS http://127.0.0.1:3847/api/health` returns `{"ok":true,...}`.
   - Unauthenticated `curl -i http://127.0.0.1:3847/api/network/state` returns `401`.
   - `tailscale serve status` shows HTTPS forwarding to `http://127.0.0.1:3847` and Funnel is OFF.
5. Give me my private URL (`https://<hostname>.<tailnet>.ts.net` or `http://127.0.0.1:3847`)
   so I can open it in my browser and create my operator passphrase on first load.
6. If I want to connect my bots now:
   - Guide me to open Setup -> Bot Fleet Ingest -> Reveal Bearer Token.
   - Help me set up a recurring 15-minute routine or cron job that POSTs Bot Ingest v1.0 JSON
     to `/api/bots/ingest` with `Authorization: Bearer <token>`, then test it once and confirm
     my bots appear in the 3D office.

--- PATH B: IF YOU DO NOT HAVE SHELL ACCESS ---
1. Ask me which OS I am on (Windows, macOS, Linux, Raspberry Pi, or Docker) and whether
   I already have Tailscale installed.
2. Give me ONE command at a time and wait for my output before moving to the next step:
   - Step 1: Run the platform installer (or `docker compose up -d`).
   - Step 2: Verify `http://127.0.0.1:3847/api/health`.
   - Step 3: Open the dashboard and create my first-run operator passphrase.
   - Step 4: Run `tailscale serve --bg 3847` (private HTTPS only; remind me never to use Funnel).
   - Step 5: Install as a PWA on my phone (Safari -> Share -> Add to Home Screen, or Chrome -> Install app).
   - Step 6 (optional): Open Setup inside the app to copy the Bot Ingest v1.0 snippet for
     whichever AI assistant or local script I use.

Security rules to always enforce:
- Never suggest default passwords or disabling authentication.
- Never run `tailscale funnel` (public internet exposure).
- Never paste or commit my `.env`, `auth.json`, passphrase, or ingest token to git or public chat.
```
