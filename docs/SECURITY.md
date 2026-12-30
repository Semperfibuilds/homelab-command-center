# Security & Privacy Model

Homelab Command Center is built to be **private by default**, **authenticated by default**, and **safe to self-host** on a personal Tailscale tailnet without third-party cloud accounts.

---

## 1. Authentication & Session Security (`src/lib/auth.ts`)

- **No default passwords:** On first boot (when `COMMAND_CENTER_PASSPHRASE` is unset and no `auth.json` exists), the app enters bootstrap mode and requires the operator to choose a passphrase of **at least 12 characters**.
- **Password hashing:** Passphrases are hashed with Node.js `crypto.scrypt` using a random per-install salt and compared with `crypto.timingSafeEqual`.
- **Signed sessions:** Browser sessions use HMAC-SHA256 signed cookies (`HttpOnly`, `SameSite=Lax`, and `Secure` over HTTPS / `TRUST_PROXY=true`). Session secrets (`>= 32` chars) are auto-generated if not supplied via `COMMAND_CENTER_SESSION_SECRET`.
- **Protected endpoints:** Every read and write API route requires a valid session cookie, **except**:
  - `GET /api/health` (minimal `{ ok, service, version }` liveness probe)
  - `/api/auth/*` (bootstrap, login, logout, auth status)
  - `POST /api/bots/ingest` (protected by Bearer token `Authorization: Bearer <token>` with constant-time comparison)
- **File permissions:** Secrets (`DATA_DIR/auth.json`, `DATA_DIR/terminal-2fa.json`, `.env`) are written atomically with `0600` permissions.
- **CSRF defense:** State-changing cookie-authenticated requests verify same-origin headers (`isSameOriginRequest`).

---

## 2. SSRF Protection (`src/lib/ssrf.ts`)

All outbound HTTP calls configured by the operator — including alert webhooks and Web Push subscriptions — pass through `assertSafeOutboundUrl`:

1. **HTTPS only:** Rejects `http:`, `file:`, `data:`, and non-HTTPS schemes.
2. **Hostname & TLD blocking:** Rejects `localhost`, `.local`, `.internal`, `.ts.net`, and raw literal private IP targets.
3. **Fail-closed DNS resolution:** Resolves all A and AAAA records before connecting and rejects loopback (`127.0.0.0/8`, `::1`), RFC 1918 private ranges (`10/8`, `172.16/12`, `192.168/16`), RFC 6598 CGNAT (Tailscale range), link-local / cloud metadata (`169.254.0.0/16`, `fe80::/10`), unique-local IPv6 (`fc00::/7`), and IPv4-mapped IPv6 addresses (`::ffff:...`).
4. **Web Push host allowlist:** Restricts push endpoints to known browser push providers (FCM, Mozilla Push, Apple Push, Windows WNS).
5. **No open redirects:** Outbound requests use `redirect: "manual"` so a remote `302` cannot pivot into an internal address.

---

## 3. Optional 2FA Diagnostic Console (`src/lib/terminal-auth.ts`, `src/app/api/terminal/route.ts`)

The host diagnostic console is **disabled by default** (`TERMINAL_ENABLED=false`). When explicitly enabled:

- **Fixed command allowlist only:** Runs only 7 read-only host commands (`uptime`, `hostname`, `uname -a`, `df -h`, `free -h`, `tailscale status`, `tailscale serve status`) via `execFile` with static argument arrays — never a raw interactive shell.
- **RFC 6238 TOTP 2FA:** Requires a 6-digit 30-second authenticator code enrolled per host.
- **Persistent disk-backed lockout & replay protection:** Failed attempts (`MAX_FAILURES = 5`), exponential lockout deadlines (15 min up to 60 min), and `lastUsedStep` replay state are stored in `DATA_DIR/terminal-2fa.json` so restarting the server never resets lockouts.
- **Funnel hard-block:** Any request carrying the `Tailscale-Funnel-Request` header receives HTTP `403`.
- **Kill switch & audit log:** Emergency disable writes `DATA_DIR/terminal.disabled`; every enrollment, verification, command execution, and lockout is appended to `DATA_DIR/terminal-audit.jsonl`.

---

## 4. Local-Only Binding & Private Tailnet Exposure

- Defaults to `BIND_HOST=127.0.0.1` and `PORT=3847` (`docker-compose.yml` maps `127.0.0.1:3847:3847`).
- Installers (`install.sh` / `install.ps1`) configure private `tailscale serve --bg 3847` and never run `tailscale funnel`.
- All 3D models, PBR textures, HDRI lighting maps, and fonts (`Space Grotesk`, `Instrument Sans`, `Geist Mono`) are bundled locally under `public/` with zero external CDN requests.

---

## 5. Automated Privacy Gate (`npm run privacy:scan`)

`scripts/privacy-scan.mjs` scans every tracked repository file and branch commit metadata against:
- Salted SHA-256 hash blocklists (so no private identifiers exist in plaintext anywhere in the scanner or repo),
- Structural regexes for real personal emails, non-example `.ts.net` tailnet domains, real CGNAT/LAN IPs outside RFC 2606 / RFC 5737 / demo ranges, private keys, and bearer tokens,
- Author/committer email checks ensuring branch commits use GitHub noreply metadata.

Run `npm run privacy:scan` before committing or opening any pull request.
