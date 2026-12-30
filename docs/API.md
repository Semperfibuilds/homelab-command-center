# API Reference

All HTTP endpoints live under `src/app/api/` and return JSON with `Cache-Control: private, no-store`. Requests carrying `Tailscale-Funnel-Request` are blocked globally with HTTP `403` via `src/proxy.ts` and auth helpers.

## Authentication & CSRF Rules

| Mechanism | Applies To | Header / Cookie |
| --- | --- | --- |
| **Public** | `GET /api/health`, `GET /api/auth/status`, `POST /api/auth/bootstrap`, `POST /api/auth/login` | None |
| **Session Cookie** | All other dashboard read/write endpoints | `HttpOnly`, `SameSite=Lax` HMAC-SHA256 cookie (`hcc_session`) |
| **Same-Origin Check** | All cookie-authenticated `POST` / `DELETE` routes (and auth `POST` routes) | Checks `Sec-Fetch-Site` (denies `cross-site`), then verifies `Origin` (or `Referer` if `Origin` is absent) matches expected scheme and host (rightmost `X-Forwarded-Host` when `TRUST_PROXY=true`, else `Host`); otherwise HTTP `403` |
| **Bearer Token** | `POST /api/bots/ingest` | `Authorization: Bearer <COMMAND_CENTER_INGEST_TOKEN>` |
| **Terminal 2FA Cookie** | `POST /api/terminal` (`action: "exec"`) | `hcc_term_sess` cookie issued after RFC 6238 TOTP verification (8h TTL; requires `TERMINAL_ENABLED=true`) |

---

## Health & Authentication

### `GET /api/health`
- **Auth:** Public
- **Response (`200`):**
  ```json
  { "ok": true, "service": "homelab-command-center", "version": "1.0.0" }
  ```

### `GET /api/auth/status`
- **Auth:** Public
- **Response (`200`):**
  ```json
  { "authenticated": false, "configured": true, "needsBootstrap": false }
  ```

### `POST /api/auth/bootstrap`
- **Auth:** Public (first run only; same-origin required)
- **Request Body:**
  ```json
  { "passphrase": "your-strong-passphrase-12-plus-chars" }
  ```
- **Response (`200`):** `{ "ok": true }` + sets `hcc_session` cookie.
- **Errors:** `400` (invalid JSON, passphrase `< 12` chars, or passphrase already configured), `403` (cross-origin request denied).

### `POST /api/auth/login`
- **Auth:** Public (same-origin required, rate-limited per client)
- **Request Body:**
  ```json
  { "passphrase": "your-strong-passphrase-12-plus-chars" }
  ```
- **Response (`200`):** `{ "ok": true }` + sets `hcc_session` cookie.
- **Errors:** `400` (invalid JSON), `401` (invalid passphrase), `403` (cross-origin), `429` (too many login attempts; includes `Retry-After` header), `503` (passphrase not bootstrapped yet).

### `POST /api/auth/logout`
- **Auth:** Same-origin required; blocks `Tailscale-Funnel-Request` with HTTP `403`.
- **Response (`200`):** `{ "ok": true }`; revokes both dashboard (`hcc_session`) and terminal (`hcc_term_sess`) sessions server-side and clears both cookies (`maxAge: 0`).
- **Errors:** `403` (cross-origin or Funnel blocked).

---

## Network Module

### `GET /api/network/state`
- **Auth:** Session cookie
- **Response (`200`):** Complete `NetworkState` object (`source: "demo" | "live"`, `generatedAt`, `tailscale`, `host`, `devices[]`, `history[]`, `ollama`, `speedTests[]`, `speedTestRunning`, `speedTestCooldownSec`, `uptime[]`, `alerts[]`, `topology`, `push`).
- **Errors:** `401` (unauthenticated).

### `POST /api/network/ping`
- **Auth:** Session cookie + same-origin
- **Request Body:**
  ```json
  { "deviceId": "router-core" }
  ```
- **Response (`200`):**
  ```json
  {
    "ok": true,
    "deviceId": "router-core",
    "reachable": true,
    "latencyMs": 2.4,
    "simulated": false
  }
  ```
- **Errors:** `400` (invalid JSON, missing `deviceId`, or device has no pingable IP), `401`, `403`, `404` (device not found in inventory).

### `POST /api/network/topology`
- **Auth:** Session cookie + same-origin
- **Purpose:** Persists 2D topology coordinates with canonical equality checks and monotonic revisions to prevent autosave loops.
- **Request Body:**
  ```json
  {
    "expectedRevision": 3,
    "positions": {
      "router-core": { "x": 50, "y": 50 }
    }
  }
  ```
- **Response (`200`):**
  ```json
  {
    "ok": true,
    "changed": true,
    "layout": {
      "revision": 4,
      "updatedAt": "2026-12-30T06:00:00.000Z",
      "positions": { "router-core": { "x": 50, "y": 50 } }
    }
  }
  ```
- **Errors:** `400` (invalid JSON or missing `positions` object), `401`, `403`, `409` (stale `expectedRevision`; response includes current `layout`).

### `POST /api/network/alerts`
- **Auth:** Session cookie + same-origin
- **Request Body (acknowledge alert):**
  ```json
  { "action": "ack", "alertId": "alert-123" }
  ```
- **Request Body (mute device alerts):**
  ```json
  { "action": "mute", "deviceId": "nas-vault", "minutes": 60 }
  ```
- **Response (`200`):** `{ "ok": true }` (for `ack`) or `{ "ok": true, "mutedUntil": "2026-12-30T07:00:00.000Z" }` (for `mute`).
- **Errors:** `400` (invalid JSON or unsupported `action`), `401`, `403`.

---

## Speed Test & Web Push

### `GET /api/ops/speedtest`
- **Auth:** Session cookie
- **Response (`200`):**
  ```json
  { "history": [], "running": false, "cooldownSec": 0 }
  ```
- **Errors:** `401`.

### `POST /api/ops/speedtest`
- **Auth:** Session cookie + same-origin
- **Request Body:**
  ```json
  { "mode": "quick" }
  ```
  `mode` accepts `"quick"` (default) or `"fiber"`.
- **Response (`200`):** `{ "ok": true, "entry": { ... }, "history": [ ... ] }` with server-confirmed upload & download Mbps.
- **Errors:** `401`, `403`, `409` (test already running), `429` (cooldown active; includes `retryAfterSec`), `502` (remote speed test probe failed).

### `GET /api/push`
- **Auth:** Session cookie
- **Response (`200`):** Current VAPID public key, subscription count, and configured state.
- **Errors:** `401`.

### `POST /api/push`
- **Auth:** Session cookie + same-origin
- **Request Body (register subscription):**
  ```json
  { "endpoint": "https://fcm.googleapis.com/fcm/send/example-token" }
  ```
  All endpoints pass SSRF + known browser push host allowlist validation (`src/lib/ssrf.ts`).
- **Request Body (send zero-payload wakeup test):**
  ```json
  { "action": "test" }
  ```
- **Response (`200`):** `{ "ok": true, "status": { ... } }` or test dispatch summary.
- **Errors:** `400` (invalid JSON or endpoint rejected by SSRF/allowlist guard), `401`, `403`.

### `DELETE /api/push`
- **Auth:** Session cookie + same-origin
- **Response (`200`):** `{ "ok": true, "status": { ... } }` (clears saved push subscriptions).
- **Errors:** `401`, `403`.

---

## Bots Module & Bot Ingest v1.0

### `GET /api/bots/state`
- **Auth:** Session cookie
- **Response (`200`):** Current bot fleet state (`source: "demo" | "live"`, `syncedAt`, `hasLiveIngest`, `state` containing `fleetSummary`, `divisions[]`, `bots[]`, `needsYou[]`, `mailbox[]`, `mailboxTotal`, `activeComms[]`).
- **Errors:** `401`.

### `POST /api/bots/ingest`
- **Auth:** `Authorization: Bearer <COMMAND_CENTER_INGEST_TOKEN>` (constant-time verification; no cookie required)
- **Limits:** Maximum body size **2 MB** (`2,097,152` bytes).
- **Request Body:** JSON matching [`bot-ingest-schema.json`](bot-ingest-schema.json):
  ```json
  {
    "schemaVersion": "1.0",
    "generatedAt": "2026-12-30T06:00:00.000Z",
    "bots": [
      {
        "id": "example-coordinator",
        "name": "Meridian",
        "division": "command",
        "title": "Ops Coordinator",
        "status": "working",
        "completionPct": 80,
        "currentActivity": "Verifying scheduled backup checksums"
      }
    ],
    "needsYou": [],
    "mailbox": []
  }
  ```
- **Response (`200`):**
  ```json
  {
    "ok": true,
    "syncedAt": "2026-12-30T06:00:00.000Z",
    "botCount": 1,
    "divisionCount": 1,
    "needsYouCount": 0,
    "mailboxCount": 0
  }
  ```
- **Side Effects:** Persists snapshot to `DATA_DIR/bots-state.json` and dispatches notifications for newly added `needsYou` or `alertsForHuman` entries.
- **Errors:** `400` (invalid JSON or schema validation failure), `401` (missing or invalid Bearer token), `413` (payload exceeds 2 MB).

---

## Setup & Configuration

### `GET /api/setup`
- **Auth:** Session cookie (does **not** accept `?revealToken=1`; use `POST /api/setup` with `{ "action": "reveal_ingest_token" }` to retrieve the full token)
- **Response (`200`):**
  ```json
  {
    "config": { "demoMode": true, "ollamaUrl": "auto", "...": "..." },
    "tailscale": { "connected": false, "method": "none", "...": "..." },
    "auth": {
      "passphraseSource": "file",
      "ingestTokenSource": "file",
      "ingestTokenPreview": "hcc_••••1234"
    },
    "bots": { "hasLiveIngest": false, "lastSyncedAt": null, "botCount": 0 }
  }
  ```
- **Errors:** `401`, `403` (Funnel blocked).

### `POST /api/setup`
- **Auth:** Session cookie + same-origin
- **Request Body (reveal ingest token):**
  ```json
  { "action": "reveal_ingest_token" }
  ```
  Returns `{ "ok": true, "ingestToken": "..." }`.
- **Request Body (rotate ingest token):**
  ```json
  { "action": "rotateIngestToken" }
  ```
- **Request Body (update runtime config — any subset of fields):**
  ```json
  {
    "demoMode": false,
    "forceDemoBots": false,
    "ollamaUrl": "auto",
    "tailscaleTailnet": "example.ts.net",
    "workspaceChatUrl": "https://chat.example.com",
    "workspaceDocsUrl": "https://docs.example.com",
    "assistantLaunchUrl": "https://assistant.example.com/?bot={bot}&prompt={prompt}",
    "webhookUrl": "https://hooks.example.com/homelab"
  }
  ```
  `ollamaUrl` is validated with `validateOllamaUrl` (`src/lib/ssrf.ts`): only `auto`, `off`, localhost/loopback `:11434`, Tailscale CGNAT/ULA IP `:11434`, or `*.ts.net` (HTTP `:11434`, HTTPS `:443` or `:11434`) targets are allowed, with redirects disabled. `webhookUrl` (when non-empty) is validated with `validateOutboundUrl` (`src/lib/ssrf.ts`).
- **Response (`200`):** `{ "ok": true, "config": { ... } }`, `{ "ok": true, "ingestToken": "..." }`, or `{ "ok": true, "ingestToken": "...", "ingestTokenPreview": "..." }`.
- **Errors:** `400` (invalid JSON, `ollamaUrl` rejected, or `webhookUrl` rejected by SSRF guard), `401`, `403` (cross-origin or Funnel blocked).

---

## Optional 2FA Host Diagnostic Console

### `GET /api/terminal`
- **Auth:** Session cookie; rejects `Tailscale-Funnel-Request` with HTTP `403`. When `TERMINAL_OWNER_LOGIN` is set and `TRUST_PROXY=true`, `Tailscale-User-Login` must match (otherwise HTTP `403`).
- **Response (`200`):** Terminal feature status (`enabled`, `enrolled`, `unlocked`, `killed`, `lockedUntilMs`, `failures`, `audit`) plus the 7 allowlisted diagnostic commands (`uptime`, `hostname`, `uname`, `disk`, `memory`, `tailscale_status`, `tailscale_serve`).
- **Errors:** `401`, `403` (Funnel blocked or `TERMINAL_OWNER_LOGIN` mismatch).

### `POST /api/terminal`
- **Auth:** Session cookie + same-origin; rejects `Tailscale-Funnel-Request` with HTTP `403`. When `TERMINAL_OWNER_LOGIN` is set and `TRUST_PROXY=true`, `Tailscale-User-Login` must match (otherwise HTTP `403`). Requires `TERMINAL_ENABLED=true` — when disabled (`false`), **all** `POST /api/terminal` actions return HTTP `403`.
- **Supported `action` values:**
  - `enroll` — Enrolls RFC 6238 TOTP (`{ "action": "enroll", "account": "operator@example.ts.net" }`). If already enrolled, requires a fresh valid 6-digit `code` (an existing terminal session cookie alone is not sufficient) and revokes all existing terminal sessions.
  - `unlock` — Verifies 6-digit TOTP (`{ "action": "unlock", "code": "123456" }`) and sets `hcc_term_sess` cookie (8h TTL).
  - `lock` — Revokes and clears `hcc_term_sess`.
  - `kill` — Activates emergency kill switch (`DATA_DIR/terminal.disabled`), revokes all terminal sessions, and clears `hcc_term_sess`.
  - `resume` — Clears kill switch after fresh TOTP verification (`{ "action": "resume", "code": "123456" }`).
  - `exec` — Runs one allowlisted diagnostic command (`{ "action": "exec", "command": "uptime" }`). Requires an active `hcc_term_sess` cookie.
- **Errors:** `400` (invalid JSON, unsupported action, or non-allowlisted command), `401` (unauthenticated, invalid TOTP code, or locked terminal), `403` (cross-origin, Funnel header present, `TERMINAL_OWNER_LOGIN` mismatch, `TERMINAL_ENABLED` disabled, kill switch active, or re-enrollment without a valid 6-digit `code`), `429` (TOTP lockout active; includes `lockedUntilMs`).
