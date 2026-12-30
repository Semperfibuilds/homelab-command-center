# Troubleshooting Guide

Common setup, Tailscale, authentication, Bot Ingest, and rendering issues — with concrete fixes.

---

## 1. Dashboard Still Shows Fictional Demo Data
- **Cause:** Native runs default to `DEMO_MODE=true` so you can safely explore the UI before wiring up Tailscale or bot runners.
- **Fix:** Open the **Setup** tab and toggle **Demo Mode** off, or set `DEMO_MODE=false` in `.env` and restart the server. If you only want live Tailscale devices while previewing the 3D office, enable `forceDemoBots` on the Setup tab.

---

## 2. Tailscale Shows "Not Connected" or Zero Live Devices
- **On Linux / macOS / Windows native installs:**
  - Verify `tailscale status --json` works as the same user running Homelab Command Center.
  - If `tailscale` is installed outside `PATH` (for example, Mac App Store or custom path), set `TAILSCALE_BIN=/full/path/to/tailscale` in `.env`.
- **Inside Docker:**
  - *Linux host:* Uncomment `/var/run/tailscale/tailscaled.sock:/var/run/tailscale/tailscaled.sock:ro` in `docker-compose.yml` and run `docker compose up -d`.
  - *macOS / Windows Docker Desktop:* Docker containers cannot mount the host Tailscale socket directly. Create a read-only Tailscale OAuth client (`devices:core:read`) and set `TAILSCALE_OAUTH_CLIENT_ID`, `TAILSCALE_OAUTH_CLIENT_SECRET`, and `TAILSCALE_TAILNET` in `.env`.

---

## 3. Login Cookie Does Not Stick Behind Tailscale Serve / Reverse Proxy
- **Cause:** Session cookies set `Secure` in production only when the request is recognized as HTTPS, or (when `TRUST_PROXY` is not `true`) when the browser `Origin` or `Referer` is `https:` on the same `Host`. Behind a TLS-terminating proxy (`tailscale serve`), the local hop to `127.0.0.1:3847` is HTTP.
- **Fix:** Set `TRUST_PROXY=true` in `.env` and restart the server (required behind Tailscale Serve / reverse proxies; `install.sh` and `install.ps1` set it automatically unless `--no-serve` / `-NoServe` is passed, while Docker users behind Tailscale Serve must set it in `.env`). With `TRUST_PROXY=true`, `src/lib/auth.ts` honors the rightmost `X-Forwarded-Proto` and `X-Forwarded-Host` values. When `TRUST_PROXY` is not `true`, `X-Forwarded-Proto` is ignored (including when Next.js standalone copies it into the request URL), though `Secure` is still set when `Origin` or `Referer` is `https:` on the same `Host`. Also confirm your browser URL matches the host served by Tailscale Serve (same-origin CSRF checks compare `Origin`, or `Referer` if `Origin` is absent, against the expected scheme and host).

---

## 4. Forgotten Operator Passphrase
- **Fix:** Stop Homelab Command Center, remove `DATA_DIR/auth.json` (and unset `COMMAND_CENTER_PASSPHRASE` / `DASHBOARD_PASSPHRASE` if set in `.env`), and restart the server. The next browser visit opens the first-run bootstrap screen where you can set a new 12+ character passphrase.
- **Note:** Removing `auth.json` also rotates the auto-generated Bot Ingest token unless `COMMAND_CENTER_INGEST_TOKEN` is set in `.env`.

---

## 5. Bot Ingest (`POST /api/bots/ingest`) Returns Errors
- **`401 Unauthorized`:** Confirm your request includes `Authorization: Bearer <token>` matching the token revealed on the **Setup** tab (or `COMMAND_CENTER_INGEST_TOKEN` in `.env`).
- **`413 Payload Too Large`:** Payloads are capped at **2 MB** (`2,097,152` bytes). Trim verbose log arrays or send summaries per bot.
- **`400 Bad Request`:** Check that your JSON includes `"schemaVersion": "1.0"` and a valid `bots` array matching [`bot-ingest-schema.json`](bot-ingest-schema.json). Test with `BOT_INGEST_TOKEN="<token>" ./scripts/push-bots-example.sh`.

---

## 6. Webhook URL, Ollama URL, or Web Push Endpoint Rejected (`400`)
- **Cause:** `src/lib/ssrf.ts` (`validateOutboundUrl`) blocks non-HTTPS URLs, non-443 ports, URL credentials, raw private/loopback/CGNAT/link-local/special IPs, `.local`, `.internal`, `.localhost`, `.ts.net`, `.home.arpa`, and `.lan` hostnames, and restricts Web Push endpoints to known browser push hosts (FCM, Mozilla, Apple, WNS). For `ollamaUrl`, `validateOllamaUrl` only allows `auto`, `off`, localhost/loopback `:11434`, Tailscale CGNAT/ULA IP `:11434`, or `*.ts.net` (HTTP `:11434`, HTTPS `:443` or `:11434`) targets, with redirects disabled.
- **Fix:** Use a public HTTPS webhook endpoint (such as Slack, Discord, or an external HTTPS relay), standard browser Web Push subscriptions over Tailscale Serve HTTPS, or an allowed localhost/Tailscale Ollama URL.

---

## 7. 3D Canvas Is Slow, Blank, or WebGL Context Fails
- **Cause:** Low-power GPUs (Raspberry Pi, older phones, headless VMs) or browser hardware acceleration disabled.
- **Fix:**
  1. Switch the top-bar quality menu to **Low**.
  2. Toggle **2D Map** (Network) or **2D Plan** (Bots) — both views also fall back to 2D automatically when WebGL fails to initialize.
  3. On mobile Safari/Chrome, close unused heavy WebGL tabs if iOS/Android reclaims GPU contexts.

---

## 8. 2FA Diagnostic Console Locked Out or Returns `403`
- **`403` mentioning Funnel:** Requests carrying `Tailscale-Funnel-Request` are blocked globally across all routes via `src/proxy.ts` and auth helpers. Disable Funnel (`tailscale funnel off`) and use private `tailscale serve --bg 3847` only.
- **`403` mentioning `TERMINAL_ENABLED`:** The console is disabled by default — when `TERMINAL_ENABLED=false`, **all** `POST /api/terminal` actions return HTTP `403`. Set `TERMINAL_ENABLED=true` in `.env` and restart.
- **`403` mentioning `TERMINAL_OWNER_LOGIN`:** When `TERMINAL_OWNER_LOGIN` is set and `TRUST_PROXY=true`, `/api/terminal` requires a matching `Tailscale-User-Login` header from Tailscale Serve. Confirm you are signed in to the matching Tailscale account and accessing via Tailscale Serve.
- **`403` on re-enrollment:** Rotating an already-enrolled TOTP secret requires a fresh valid 6-digit authenticator `code` (an existing terminal session cookie alone is not sufficient).
- **`429` TOTP Lockout:** After 5 failed 6-digit codes, lockout persists on disk (`DATA_DIR/terminal-2fa.json`) for 15 minutes (escalating up to 60 minutes) even across restarts. Wait for the cooldown window, or if you have host shell access and lost your authenticator device, stop the server and remove `DATA_DIR/terminal-2fa.json` to re-enroll.
- **Kill switch active:** Use `action: "resume"` in the Console UI with a valid 6-digit TOTP code (or remove `DATA_DIR/terminal.disabled` on the host if locked out).

---

## 9. Speed Test Returns `429` or `409`
- **`409 Conflict`:** Another speed test is currently running.
- **`429 Too Many Requests`:** A 60-second cooldown applies after a successful test (15 seconds after a failed probe). Wait for `retryAfterSec` to expire.
