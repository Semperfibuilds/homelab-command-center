# Deployment & Operations Guide

This guide covers production deployment across Docker, Linux (`systemd`), macOS (`launchd`), Windows (Scheduled Task), and Raspberry Pi, plus updating, uninstalling, and backing up `DATA_DIR`.

---

## 1. Docker Compose (Home Servers & NAS)

```bash
git clone https://github.com/Semperfibuilds/homelab-command-center.git
cd homelab-command-center
cp .env.example .env
docker compose up -d --build
```

- **Port binding:** `docker-compose.yml` binds `127.0.0.1:3847:3847` on the host (setting `HOSTNAME=0.0.0.0` inside the container) so the container is never exposed on LAN/WAN.
- **Persistent volume:** Runtime data is stored in the named Docker volume `hcc-data` mounted at `/data` (`DATA_DIR=/data`).
- **Tailscale inside Docker:**
  - *Linux host:* Uncomment `/var/run/tailscale/tailscaled.sock:/var/run/tailscale/tailscaled.sock:ro` in `docker-compose.yml` and run `docker compose up -d`.
  - *macOS / Windows / remote NAS:* Configure `TAILSCALE_OAUTH_CLIENT_ID`, `TAILSCALE_OAUTH_CLIENT_SECRET`, and `TAILSCALE_TAILNET` in `.env` (with `devices:core:read` scope).
- **Private HTTPS exposure on the host:**
  ```bash
  tailscale serve --bg 3847   # Also set TRUST_PROXY=true in .env
  tailscale serve status
  ```
  Set `TRUST_PROXY=true` in `.env` (required behind Tailscale Serve / reverse proxies) and restart with `docker compose up -d`. Native installers (`install.sh` / `install.ps1`) set `TRUST_PROXY=true` automatically unless `--no-serve` / `-NoServe` is passed.

### Updating Docker Deployment
```bash
git pull --ff-only
docker compose up -d --build
```

---

## 2. Linux (`systemd` User Service)

Run `./install.sh` from a clone (or via `curl -fsSL https://raw.githubusercontent.com/Semperfibuilds/homelab-command-center/main/install.sh | bash`).

- **Service unit:** `~/.config/systemd/user/homelab-command-center.service`
- **Common commands:**
  ```bash
  systemctl --user status homelab-command-center.service
  systemctl --user restart homelab-command-center.service
  journalctl --user -u homelab-command-center.service -f
  ```
- **Run after logout on headless servers:**
  ```bash
  sudo loginctl enable-linger "$USER"
  ```

---

## 3. macOS (`launchd` LaunchAgent)

`./install.sh` automatically detects macOS and installs a LaunchAgent:

- **Plist:** `~/Library/LaunchAgents/com.homelab.command-center.plist`
- **Common commands:**
  ```bash
  launchctl list | grep homelab
  launchctl kickstart -k "gui/$(id -u)/com.homelab.command-center"
  ```
- **Mac App Store Tailscale:** Both Homebrew (`tailscale`) and `/Applications/Tailscale.app/Contents/MacOS/Tailscale` are auto-detected (or set `TAILSCALE_BIN` in `.env`).

---

## 4. Windows (Scheduled Task)

Run `.\install.ps1` in PowerShell (or `irm https://raw.githubusercontent.com/Semperfibuilds/homelab-command-center/main/install.ps1 | iex`).

- **Scheduled Task name:** `HomelabCommandCenter`
- **Common commands:**
  ```powershell
  Get-ScheduledTask -TaskName HomelabCommandCenter
  Start-ScheduledTask -TaskName HomelabCommandCenter
  Stop-ScheduledTask -TaskName HomelabCommandCenter
  ```

---

## 5. Raspberry Pi & Low-Power SBC Notes

- **Node.js memory during builds:** On 2 GB–4 GB Raspberry Pi boards, run `NODE_OPTIONS="--max-old-space-size=1536" npm run build` (or build on a workstation / Docker host).
- **Client 3D rendering:** On Pi desktops or older tablets, switch the top-bar quality setting to **Low**, or use **2D Map** (Network) and **2D Plan** (Bots). Both scenes automatically fall back to 2D if WebGL is unavailable.
- **Keep `DEMO_MODE=false` once connected:** Live polling is lightweight (periodic `tailscale status --json` or API read + local JSON file writes).

---

## 6. Updating & Uninstalling

### Native Installers
- **Linux / macOS:**
  - Update in place: `./install.sh --update`
  - Uninstall service (keeps `DATA_DIR`): `./install.sh --uninstall`
  - Uninstall and delete install directory + data: `./install.sh --purge`
- **Windows:**
  - Update in place: `.\install.ps1 -Update`
  - Uninstall task (keeps `data\`): `.\install.ps1 -Uninstall`
  - Uninstall and delete install directory + data: `.\install.ps1 -Purge`

### Removing Tailscale Serve Entry
```bash
tailscale serve --https=443 off
# or reset all serve rules:
tailscale serve reset
```

---

## 7. Backup & Restore of `DATA_DIR`

Every piece of state lives inside `DATA_DIR` (`./data` for native installs, or the `hcc-data` volume at `/data` in Docker):

| File | Permissions | Contents |
| --- | --- | --- |
| `auth.json` | `0600` | `scrypt` passphrase hash & salt, HMAC session secret, session epoch, Bearer ingest token |
| `config.json` | `0600` | Demo/Live toggle, Ollama URL, webhook URL, workspace links, device labels |
| `topology-layout.json` | `0644` | Saved 2D topology node coordinates & monotonic revision |
| `network-aux.json` | `0644` | Telemetry history, network alerts, muted device windows |
| `bots-state.json` | `0644` | Latest validated Bot Ingest v1.0 snapshot |
| `speedtests.json` | `0644` | Recent Quick/Fiber speed test history (last 60 entries) |
| `webpush-vapid.json` | `0600` | Generated VAPID keypair for Web Push |
| `webpush-subs.json` | `0600` | Saved browser Web Push subscriber endpoints |
| `terminal-2fa.json` | `0600` | Enrolled TOTP secret, lockout counters, replay step (if 2FA console used) |
| `terminal-sessions.json` | `0600` | SHA-256 hashed active `hcc_term_sess` terminal sessions (if 2FA console used) |
| `terminal.disabled` | `0600` | Present only when the terminal kill switch is active |
| `terminal-audit.jsonl` | `0600` | Append-only audit trail for the optional 2FA console |

### Backup (Native Install)
```bash
# Stop the service briefly for a clean point-in-time archive
systemctl --user stop homelab-command-center.service
tar -czf "hcc-backup-$(date +%Y%m%d).tar.gz" -C "$HOME/.homelab-command-center" data .env
chmod 600 "hcc-backup-$(date +%Y%m%d).tar.gz"
systemctl --user start homelab-command-center.service
```

### Backup (Docker Volume)
```bash
docker compose stop
docker run --rm -v hcc-data:/data -v "$PWD":/backup alpine \
  tar -czf "/backup/hcc-data-$(date +%Y%m%d).tar.gz" -C /data .
chmod 600 "hcc-data-$(date +%Y%m%d).tar.gz"
docker compose start
```

### Restore
1. Stop the running service (`systemctl --user stop ...`, `launchctl`, Scheduled Task, or `docker compose stop`).
2. Extract the backup archive into `DATA_DIR` (or into the `hcc-data` Docker volume).
3. Enforce strict permissions on secret files:
   ```bash
   chmod 600 "$DATA_DIR"/auth.json "$DATA_DIR"/config.json "$DATA_DIR"/webpush-vapid.json "$DATA_DIR"/webpush-subs.json "$DATA_DIR"/terminal-2fa.json "$DATA_DIR"/terminal-sessions.json "$DATA_DIR"/terminal.disabled "$DATA_DIR"/terminal-audit.jsonl 2>/dev/null || true
   ```
4. Start the service and verify `curl -fsS http://127.0.0.1:3847/api/health`.

> **Security tip:** Because `auth.json`, `webpush-vapid.json`, and `terminal-2fa.json` contain secret keys, encrypt backup archives before storing them off-host and never commit them to Git.
