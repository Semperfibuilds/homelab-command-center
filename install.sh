#!/usr/bin/env bash
set -euo pipefail

# Homelab Command Center — One-Line Installer (Linux, macOS, Raspberry Pi)
# Binds locally to 127.0.0.1:3847 and optionally exposes privately via Tailscale Serve (never Funnel).

REPO_URL="${HCC_REPO_URL:-https://github.com/Semperfibuilds/homelab-command-center.git}"
SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
USING_LOCAL_CHECKOUT=0
if [[ -z "${HCC_INSTALL_DIR:-}" && -f "$SCRIPT_DIR/package.json" && -f "$SCRIPT_DIR/src/app/page.tsx" ]]; then
  INSTALL_DIR="$SCRIPT_DIR"
  USING_LOCAL_CHECKOUT=1
else
  INSTALL_DIR="${HCC_INSTALL_DIR:-$HOME/.homelab-command-center}"
fi
DATA_DIR="${HCC_DATA_DIR:-$INSTALL_DIR/data}"
PORT="${HCC_PORT:-3847}"

DEMO_MODE=0
NO_SERVE=0
UPDATE_ONLY=0
UNINSTALL=0
PURGE=0
DRY_RUN=0

usage() {
  cat <<EOF
Homelab Command Center Installer (Linux / macOS / Raspberry Pi)

Usage:
  install.sh [options]

Options:
  --demo         Start with Demo Mode enabled (fictional tailnet + 30-bot fleet)
  --no-serve     Skip automatic 'tailscale serve --bg $PORT' setup
  --update       Pull latest changes, rebuild, and restart service
  --uninstall    Stop and remove background service (keeps data in $DATA_DIR)
  --purge        Uninstall AND delete $INSTALL_DIR including all data
  --dry-run      Print planned steps without modifying the system
  -h, --help     Show this help message
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --demo) DEMO_MODE=1; shift ;;
    --no-serve) NO_SERVE=1; shift ;;
    --update) UPDATE_ONLY=1; shift ;;
    --uninstall) UNINSTALL=1; shift ;;
    --purge) UNINSTALL=1; PURGE=1; shift ;;
    --dry-run) DRY_RUN=1; shift ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unknown option: $1" >&2; usage >&2; exit 1 ;;
  esac
done

log() { printf '[homelab-cc] %s\n' "$*"; }

run_cmd() {
  if [[ "$DRY_RUN" -eq 1 ]]; then
    printf '[dry-run] %s\n' "$*"
  else
    "$@"
  fi
}

OS="$(uname -s)"

uninstall_service() {
  log "Removing Homelab Command Center service..."
  if [[ "$OS" == "Linux" ]] && command -v systemctl >/dev/null 2>&1; then
    run_cmd systemctl --user disable --now homelab-command-center.service 2>/dev/null || true
    run_cmd rm -f "$HOME/.config/systemd/user/homelab-command-center.service"
    run_cmd systemctl --user daemon-reload 2>/dev/null || true
  elif [[ "$OS" == "Darwin" ]]; then
    PLIST="$HOME/Library/LaunchAgents/com.homelab.command-center.plist"
    run_cmd launchctl unload "$PLIST" 2>/dev/null || true
    run_cmd rm -f "$PLIST"
  fi

  if [[ "$PURGE" -eq 1 ]]; then
    log "Purging installation directory: $INSTALL_DIR"
    run_cmd rm -rf "$INSTALL_DIR"
  else
    log "Data preserved at: $DATA_DIR (pass --purge to remove all data)."
  fi
  log "Uninstall complete."
}

if [[ "$UNINSTALL" -eq 1 ]]; then
  uninstall_service
  exit 0
fi

# Verify prerequisites
for bin in git node npm; do
  if ! command -v "$bin" >/dev/null 2>&1; then
    if [[ "$DRY_RUN" -eq 1 ]]; then
      log "Prerequisite check (dry-run): '$bin' not found in PATH."
    else
      echo "Error: '$bin' is required. Please install Node.js 20+ and git first." >&2
      exit 1
    fi
  fi
done

if command -v node >/dev/null 2>&1; then
  NODE_MAJOR="$(node -p 'parseInt(process.versions.node.split(".")[0], 10)')"
  if [[ "$NODE_MAJOR" -lt 20 ]]; then
    echo "Error: Node.js 20+ is required (found v$(node -v))." >&2
    exit 1
  fi
fi

# Clone or update repository (use current checkout directly when run inside one)
if [[ "$USING_LOCAL_CHECKOUT" -eq 1 && "$UPDATE_ONLY" -eq 0 ]]; then
  log "Installing directly from local checkout at $INSTALL_DIR..."
elif [[ -d "$INSTALL_DIR/.git" ]]; then
  log "Updating existing installation in $INSTALL_DIR..."
  run_cmd git -C "$INSTALL_DIR" pull --ff-only
elif [[ "$UPDATE_ONLY" -eq 1 ]]; then
  echo "Error: No existing installation found at $INSTALL_DIR." >&2
  exit 1
else
  log "Cloning Homelab Command Center into $INSTALL_DIR..."
  run_cmd git clone --depth 1 "$REPO_URL" "$INSTALL_DIR"
fi

# Prepare data dir & .env (never overwrite existing secrets)
run_cmd mkdir -p "$DATA_DIR"
run_cmd chmod 700 "$DATA_DIR"

ENV_FILE="$INSTALL_DIR/.env"
if [[ ! -f "$ENV_FILE" ]]; then
  log "Generating secure .env configuration..."
  if [[ "$DRY_RUN" -eq 1 ]]; then
    printf '[dry-run] write %s (chmod 600) with DEMO_MODE=%s\n' "$ENV_FILE" "$DEMO_MODE"
  else
    SESSION_SECRET="$(node -e 'console.log(require("crypto").randomBytes(32).toString("hex"))')"
    INGEST_TOKEN="hcc_$(node -e 'console.log(require("crypto").randomBytes(24).toString("hex"))')"
    cat >"$ENV_FILE" <<EOF
HOST=127.0.0.1
PORT=$PORT
DATA_DIR=$DATA_DIR
DEMO_MODE=$([[ "$DEMO_MODE" -eq 1 ]] && echo "true" || echo "false")
COMMAND_CENTER_SESSION_SECRET=$SESSION_SECRET
COMMAND_CENTER_INGEST_TOKEN=$INGEST_TOKEN
TERMINAL_ENABLED=false
EOF
    chmod 600 "$ENV_FILE"
  fi
elif [[ "$DEMO_MODE" -eq 1 ]]; then
  log "Note: existing $ENV_FILE preserved. Toggle Demo Mode anytime inside Setup."
fi

log "Installing dependencies and building standalone bundle..."
run_cmd npm --prefix "$INSTALL_DIR" ci
run_cmd npm --prefix "$INSTALL_DIR" run build

# Copy static & public assets into standalone output
if [[ "$DRY_RUN" -eq 1 ]]; then
  printf '[dry-run] copy .next/static and public into .next/standalone\n'
else
  cp -R "$INSTALL_DIR/.next/static" "$INSTALL_DIR/.next/standalone/.next/static"
  cp -R "$INSTALL_DIR/public" "$INSTALL_DIR/.next/standalone/public"
fi

# Configure background service
if [[ "$OS" == "Linux" ]] && command -v systemctl >/dev/null 2>&1; then
  log "Configuring systemd user service..."
  SERVICE_DIR="$HOME/.config/systemd/user"
  SERVICE_FILE="$SERVICE_DIR/homelab-command-center.service"
  run_cmd mkdir -p "$SERVICE_DIR"
  if [[ "$DRY_RUN" -eq 1 ]]; then
    printf '[dry-run] write %s and enable systemd user unit\n' "$SERVICE_FILE"
  else
    NODE_BIN="$(command -v node)"
    cat >"$SERVICE_FILE" <<EOF
[Unit]
Description=Homelab Command Center
After=network-online.target

[Service]
Type=simple
WorkingDirectory=$INSTALL_DIR/.next/standalone
EnvironmentFile=$ENV_FILE
Environment=HOSTNAME=127.0.0.1
Environment=PORT=$PORT
ExecStart=$NODE_BIN $INSTALL_DIR/.next/standalone/server.js
Restart=on-failure
RestartSec=3

[Install]
WantedBy=default.target
EOF
    systemctl --user daemon-reload
    systemctl --user enable --now homelab-command-center.service
    if command -v loginctl >/dev/null 2>&1; then
      loginctl enable-linger "$USER" 2>/dev/null || log "Note: run 'sudo loginctl enable-linger $USER' so the user service stays running after logout/reboot."
    fi
  fi
elif [[ "$OS" == "Darwin" ]]; then
  log "Configuring macOS LaunchAgent..."
  PLIST="$HOME/Library/LaunchAgents/com.homelab.command-center.plist"
  run_cmd mkdir -p "$HOME/Library/LaunchAgents"
  if [[ "$DRY_RUN" -eq 1 ]]; then
    printf '[dry-run] write %s and load launchd agent\n' "$PLIST"
  else
    NODE_BIN="$(command -v node)"
    cat >"$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>com.homelab.command-center</string>
  <key>WorkingDirectory</key><string>$INSTALL_DIR/.next/standalone</string>
  <key>ProgramArguments</key>
  <array>
    <string>/bin/bash</string>
    <string>-lc</string>
    <string>set -a; source "$ENV_FILE"; set +a; HOSTNAME=127.0.0.1 PORT=$PORT exec "$NODE_BIN" "$INSTALL_DIR/.next/standalone/server.js"</string>
  </array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
</dict>
</plist>
EOF
    launchctl unload "$PLIST" 2>/dev/null || true
    launchctl load "$PLIST"
  fi
else
  log "Start manually with: cd $INSTALL_DIR && npm start"
fi

# Configure private Tailscale Serve (NEVER Funnel)
if [[ "$NO_SERVE" -eq 0 ]] && command -v tailscale >/dev/null 2>&1; then
  log "Configuring private Tailscale Serve HTTPS on port $PORT (tailnet-only, Funnel OFF)..."
  run_cmd tailscale serve --bg "$PORT" || log "Could not run 'tailscale serve --bg $PORT' automatically; run it manually with sudo if required."
fi

log "Homelab Command Center is ready!"
log "Local URL: http://127.0.0.1:$PORT"
log "Open the URL in your browser to create your operator passphrase on first launch."
