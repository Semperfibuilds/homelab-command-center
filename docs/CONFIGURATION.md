# Configuration & Environment Variables

Homelab Command Center works out of the box with local-only defaults. You can configure it via environment variables (`.env` / Docker Compose / shell) and update non-secret preferences live from the **Setup** tab (`DATA_DIR/config.json`).

All variables below have been cross-checked against [`.env.example`](../.env.example), [`docker-compose.yml`](../docker-compose.yml), [`install.sh`](../install.sh), [`install.ps1`](../install.ps1), and `src/`.

---

## 1. Server, Storage & Mode

| Variable | Default | Read By | Description |
| --- | --- | --- | --- |
| `BIND_HOST` | `127.0.0.1` | `.env.example`, installers | Network interface bound by `install.sh` / `install.ps1`. Keep `127.0.0.1` and expose privately via Tailscale Serve. |
| `PORT` | `3847` | Next.js / installers / Docker | Local HTTP port for the command center server. |
| `DATA_DIR` | `./data` (`/data` in Docker) | `src/lib/storage.ts` | Persistent directory for JSON state files and `0600` secrets. Created automatically if missing. |
| `DEMO_MODE` | `true` (`false` in `docker-compose.yml`) | `src/lib/config-store.ts` | `true` loads 10 fictional homelab devices + 30 fictional bots. `false` uses live Tailscale + Bot Ingest. Toggleable at runtime on the **Setup** tab. |
| `TRUST_PROXY` | `false` | `src/lib/auth.ts` | Set to `true` behind Tailscale Serve or another TLS-terminating reverse proxy so `X-Forwarded-Proto: https` marks cookies `Secure`. |

---

## 2. Authentication & Secrets

No default passwords ever exist. If secret environment variables are omitted, the app prompts for a first-run passphrase (`>= 12` chars) in the browser and auto-generates random session/ingest secrets stored in `DATA_DIR/auth.json` with `0600` permissions.

| Variable | Alias | Requirement | Read By | Description |
| --- | --- | --- | --- | --- |
| `COMMAND_CENTER_PASSPHRASE` | `DASHBOARD_PASSPHRASE` | Min 12 chars | `src/lib/auth.ts` | Optional pre-seeded operator login passphrase. Overrides `auth.json` hash when set. |
| `COMMAND_CENTER_SESSION_SECRET` | `SESSION_SECRET` | Min 32 chars | `src/lib/auth.ts` | HMAC-SHA256 signing key for `hcc_session` cookies. Auto-generated if unset. |
| `COMMAND_CENTER_INGEST_TOKEN` | `BOT_INGEST_TOKEN` | Min 24 chars | `src/lib/auth.ts` | Bearer token required by `POST /api/bots/ingest`. Auto-generated and rotatable via **Setup** if unset. |

---

## 3. Tailscale Discovery

Live network discovery runs in priority order: **(1)** local `tailscaled` Unix socket → **(2)** local `tailscale` CLI → **(3)** Tailscale OAuth client → **(4)** Tailscale API key.

| Variable | Default | Read By | Description |
| --- | --- | --- | --- |
| `TAILSCALE_SOCK` | `/run/tailscale/tailscaled.sock` | `src/lib/tailscale.ts` | Path to local `tailscaled` socket for zero-config Linux/Docker discovery. |
| `TAILSCALE_BIN` | *(auto-detected)* | `src/lib/tailscale.ts` | Explicit path to the `tailscale` binary (useful when `tailscale` is outside `PATH`). |
| `TAILSCALE_TAILNET` | `-` | `src/lib/tailscale.ts`, `src/lib/config-store.ts` | Tailnet name (e.g., `example.ts.net` or `-` for default tailnet) used with OAuth or API key polling. |
| `TAILSCALE_OAUTH_CLIENT_ID` | *(unset)* | `src/lib/tailscale.ts` | Tailscale OAuth client ID with `devices:core:read` scope (recommended for Docker/NAS). |
| `TAILSCALE_OAUTH_CLIENT_SECRET` | *(unset)* | `src/lib/tailscale.ts` | Tailscale OAuth client secret paired with `TAILSCALE_OAUTH_CLIENT_ID`. |
| `TAILSCALE_API_KEY` | *(unset)* | `src/lib/tailscale.ts` | Alternative Tailscale API key for cloud API device polling. |

---

## 4. Integrations & Optional 2FA Diagnostic Console

| Variable | Default | Read By | Description |
| --- | --- | --- | --- |
| `OLLAMA_URL` | `auto` | `src/lib/config-store.ts` | Probes localhost and tailnet peers on `:11434` (`auto`), uses an explicit URL (e.g., `http://127.0.0.1:11434`), or disables probing (`off`). |
| `WORKSPACE_CHAT_URL` | *(unset)* | `src/lib/config-store.ts` | Optional HTTPS link to your team/homelab chat tool shown in the UI and Command Palette. |
| `WORKSPACE_DOCS_URL` | *(unset)* | `src/lib/config-store.ts` | Optional HTTPS link to your runbooks/wiki shown in the UI and Command Palette. |
| `ASSISTANT_LAUNCH_URL` | *(unset)* | `src/lib/config-store.ts` | Optional deep-link template supporting `{bot}` and `{prompt}` placeholders for quick AI check-ins. |
| `TERMINAL_ENABLED` | `false` | `src/lib/terminal-auth.ts` | Set to `true` to enable execution of the 7 allowlisted read-only host diagnostic commands behind RFC 6238 TOTP 2FA. |
| `TERMINAL_OWNER_LOGIN` | *(unset)* | `.env.example` (reserved) | Optional placeholder in `.env.example` for Tailscale Serve identity header pinning; currently informational while TOTP 2FA + Funnel hard-blocking guard `/api/terminal`. |

---

## 5. Installer & Script Environment Overrides

These variables are read by the installers and example scripts (not the Next.js server):

| Variable | Default | Used By | Description |
| --- | --- | --- | --- |
| `HCC_INSTALL_DIR` | `$HOME/.homelab-command-center` (or local checkout) | `install.sh` | Target installation directory on Linux/macOS. |
| `HCC_DATA_DIR` | `$HCC_INSTALL_DIR/data` | `install.sh` | Override `DATA_DIR` written into the generated `.env`. |
| `HCC_PORT` | `3847` | `install.sh` | Override listen port and Tailscale Serve target port. |
| `HCC_REPO_URL` | `https://github.com/Semperfibuilds/homelab-command-center.git` | `install.sh` | Git remote cloned during remote installs. |
| `BOT_INGEST_URL` | `http://127.0.0.1:3847/api/bots/ingest` | `scripts/push-bots-example.sh` | Target ingest endpoint for the example push script. |
| `BOT_INGEST_TOKEN` | *(required)* | `scripts/push-bots-example.sh` | Bearer token sent by the example push script. |

---

## 6. Runtime Configuration (`DATA_DIR/config.json`)

Preferences updated on the **Setup** tab (or via `POST /api/setup`) are persisted atomically to `DATA_DIR/config.json` and survive restarts:
- `demoMode` (`boolean`) and `forceDemoBots` (`boolean`)
- `ollamaUrl`, `tailscaleTailnet`, `workspaceChatUrl`, `workspaceDocsUrl`, `assistantLaunchUrl`
- `webhookUrl` (validated by the SSRF guard in `src/lib/ssrf.ts`)
- `deviceLabels` (custom display names per device ID)
