# Security & Privacy Model

Homelab Command Center is built to be **private by default**, **authenticated by default**, and **safe to self-host** on a personal Tailscale tailnet without third-party cloud accounts.

---

## 1. Authentication & Session Security (`src/lib/auth.ts`)

- **No default passwords:** On first boot (when `COMMAND_CENTER_PASSPHRASE` is unset and no `auth.json` exists), the app enters bootstrap mode and requires the operator to choose a passphrase of **at least 12 characters**.
- **Password hashing:** Passphrases are hashed with Node.js `crypto.scrypt` using a random per-install salt and compared with `crypto.timingSafeEqual`.
- **Signed sessions:** Browser sessions use HMAC-SHA256 signed cookies (`HttpOnly`, `SameSite=Lax`, and `Secure` in production when the request is recognized as HTTPS or, with `TRUST_PROXY` not `true`, when the browser `Origin` or `Referer` is `https:` on the same `Host`). Session secrets (`>= 32` chars) are auto-generated if not supplied via `COMMAND_CENTER_SESSION_SECRET`. `POST /api/auth/logout` revokes both dashboard (`hcc_session`, via session epoch bump) and terminal (`hcc_term_sess`) sessions server-side and clears both cookies.
- **Protected endpoints & Funnel block:** Requests carrying `Tailscale-Funnel-Request` are blocked globally with HTTP `403` via `src/proxy.ts` and auth helpers. Every read and write API route requires a valid session cookie, **except**:
  - `GET /api/health` (minimal `{ ok, service, version }` liveness probe)
  - `/api/auth/*` (bootstrap, login, logout, auth status)
  - `POST /api/bots/ingest` (protected by Bearer token `Authorization: Bearer <token>` with constant-time comparison)
- **File permissions:** `DATA_DIR` is created with `0700` permissions; secrets and sensitive state (`DATA_DIR/auth.json`, `DATA_DIR/config.json`, `DATA_DIR/webpush-vapid.json`, `DATA_DIR/webpush-subs.json`, `DATA_DIR/terminal-2fa.json`, `DATA_DIR/terminal-sessions.json`, `DATA_DIR/terminal.disabled`, `DATA_DIR/terminal-audit.jsonl`, `.env`) are written with `0600` permissions.
- **CSRF defense:** State-changing cookie-authenticated requests (and auth `POST` routes) verify same-origin headers (`isSameOriginRequest`): checks `Sec-Fetch-Site` (denies `cross-site`), then validates `Origin` (or `Referer` if `Origin` is absent) against the expected scheme and host (rightmost `X-Forwarded-Host` when `TRUST_PROXY=true`, else `Host`).
- **Reverse-proxy headers:** `TRUST_PROXY=true` is required behind Tailscale Serve or another reverse proxy. It enables trusting rightmost `X-Forwarded-Proto`, `X-Forwarded-Host`, and `X-Forwarded-For` headers for `Secure` cookies, CSRF checks, rate limiting, and `TERMINAL_OWNER_LOGIN` verification (`X-Real-IP` is always ignored). When `TRUST_PROXY` is not `true`, `X-Forwarded-Proto` is ignored (including when Next.js standalone copies it into the request URL), and the `Secure` cookie flag is still set in production when the browser `Origin` or `Referer` is `https:` on the same `Host`.

---

## 2. SSRF Protection (`src/lib/ssrf.ts`)

All outbound HTTP calls configured by the operator — including alert webhooks and Web Push subscriptions — pass through `validateOutboundUrl` and `pinnedHttpsRequest`:

1. **HTTPS only:** Rejects `http:`, `file:`, `data:`, non-HTTPS schemes, URL credentials, and non-443 ports.
2. **Hostname & TLD blocking:** Rejects `localhost`, `.local`, `.internal`, `.localhost`, `.ts.net`, `.home.arpa`, `.lan`, and raw literal private/special IP targets.
3. **Fail-closed DNS resolution:** Resolves all A and AAAA records before connecting and rejects loopback (`127.0.0.0/8`, `::1`), RFC 1918 private ranges (`10/8`, `172.16/12`, `192.168/16`), Tailscale CGNAT (RFC 6598), link-local / cloud metadata (`169.254.0.0/16`, `fe80::/10`), unique-local IPv6 (`fc00::/7`), IPv4-mapped/compatible/translated IPv6 (`::ffff:...`, `::/96`), NAT64 (`64:ff9b::/96`, `64:ff9b:1::/48`), 6to4 (`2002::/16`), Teredo (`2001::/32`), benchmarking, TEST-NET, and multicast ranges.
4. **Web Push host allowlist:** Restricts push endpoints to known browser push providers (FCM, Mozilla Push, Apple Push, Windows WNS).
5. **IP pinning & no redirects:** `pinnedHttpsRequest` pins connections to the validated IP addresses (preventing DNS rebinding) and never follows redirects.
6. **Ollama URL validation (`validateOllamaUrl`):** `ollamaUrl` only permits `auto`, `off`, localhost/loopback `:11434`, Tailscale CGNAT/ULA IP `:11434`, or MagicDNS `*.ts.net` (HTTP `:11434`, HTTPS `:443` or `:11434`) targets, with `redirect: "manual"` on probe requests.

---

## 3. Optional 2FA Diagnostic Console (`src/lib/terminal-auth.ts`, `src/app/api/terminal/route.ts`)

The host diagnostic console is **disabled by default** (`TERMINAL_ENABLED=false`), which disables **all** `POST /api/terminal` actions with HTTP `403`. When explicitly enabled:

- **Fixed command allowlist only:** Supports only 7 read-only host diagnostics (`uptime`, `hostname`, `uname`, `disk`, `memory`, `tailscale_status`, `tailscale_serve`) via in-process `os.*` / `fs.statfsSync` reads and `execFile` with static argument arrays — never a raw interactive shell.
- **RFC 6238 TOTP 2FA:** Requires a 6-digit 30-second authenticator code enrolled per host. Re-enrollment requires a fresh valid 6-digit code and revokes all existing terminal sessions.
- **Owner identity pinning:** When `TERMINAL_OWNER_LOGIN` is set and `TRUST_PROXY=true`, requests must carry a matching `Tailscale-User-Login` header (otherwise HTTP `403`).
- **Persistent disk-backed lockout, sessions & replay protection:** Failed attempts (`MAX_FAILURES = 5`), exponential lockout deadlines (15 min up to 60 min), and `lastUsedStep` replay state are stored in `DATA_DIR/terminal-2fa.json` (`0600`). Hashed `hcc_term_sess` session tokens are stored in `DATA_DIR/terminal-sessions.json` (`0600`) so logout, kill switch, and re-enrollment revoke access server-side.
- **Funnel hard-block:** Blocked globally across all routes with HTTP `403` when `Tailscale-Funnel-Request` is present.
- **Kill switch & audit log:** Emergency disable writes `DATA_DIR/terminal.disabled` (`0600`) and revokes all terminal sessions; every enrollment, verification, command execution, and lockout is appended to `DATA_DIR/terminal-audit.jsonl` (`0600`).

---

## 4. Local-Only Binding & Private Tailnet Exposure

- Installers (`install.sh` / `install.ps1`) hardcode `127.0.0.1` (`HOSTNAME=127.0.0.1` and `BIND_HOST=127.0.0.1`) with `PORT=3847` and automatically set `TRUST_PROXY=true` when Tailscale Serve is enabled (unless `--no-serve` / `-NoServe`).
- `docker-compose.yml` binds `127.0.0.1:3847:3847` on the host (setting `HOSTNAME=0.0.0.0` inside the container); Docker users behind Tailscale Serve should set `TRUST_PROXY=true` in `.env`.
- Installers configure private `tailscale serve --bg 3847` and never run `tailscale funnel`.
- All 3D models, PBR textures, HDRI lighting maps, and fonts (`Space Grotesk`, `Instrument Sans`, `Geist Mono`) are bundled locally under `public/` with zero external CDN requests.

---

## 5. Automated Privacy Gate (`npm run privacy:scan`)

`scripts/privacy-scan.mjs` scans every tracked repository file and branch commit metadata against:
- Salted SHA-256 hash blocklists (so no private identifiers exist in plaintext anywhere in the scanner or repo),
- Structural regexes for real personal emails, non-example `.ts.net` tailnet domains, real CGNAT/LAN IPs outside RFC 2606 / RFC 5737 / demo ranges, private keys, and bearer tokens,
- Author/committer email checks ensuring branch commits use GitHub noreply metadata.

Run `npm run privacy:scan` before committing or opening any pull request.
