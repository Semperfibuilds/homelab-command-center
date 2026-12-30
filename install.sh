#!/usr/bin/env bash
set -euo pipefail

# Homelab Command Center — One-Line Installer (Linux, macOS, Raspberry Pi)
# Binds locally to 127.0.0.1:3847 and optionally exposes privately via Tailscale Serve (never Funnel).

REPO_URL="${HCC_REPO_URL:-https://github.com/Semperfibuilds/homelab-command-center.git}"
DEFAULT_INSTALL_DIR="$HOME/.homelab-command-center"
if [[ -n "${BASH_SOURCE[0]:-}" && -f "${BASH_SOURCE[0]:-}" ]]; then
  SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
else
  SCRIPT_DIR=""
fi
USING_LOCAL_CHECKOUT=0
if [[ -z "${HCC_INSTALL_DIR:-}" && -n "$SCRIPT_DIR" && -f "$SCRIPT_DIR/package.json" && -f "$SCRIPT_DIR/src/app/page.tsx" ]] && grep -q '"name"[[:space:]]*:[[:space:]]*"homelab-command-center"' "$SCRIPT_DIR/package.json"; then
  INSTALL_DIR="$SCRIPT_DIR"
  USING_LOCAL_CHECKOUT=1
else
  INSTALL_DIR="${HCC_INSTALL_DIR:-$DEFAULT_INSTALL_DIR}"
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
  --purge        Uninstall AND delete $INSTALL_DIR and $DATA_DIR (refuses local checkouts or unrelated dirs)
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

canonical_dir() {
  local target="$1"
  if [[ -z "$target" ]]; then
    printf '%s\n' ""
    return 0
  fi
  if [[ -d "$target" ]]; then
    (cd -- "$target" 2>/dev/null && pwd -P) || {
      local trimmed="$target"
      while [[ "$trimmed" != "/" && "$trimmed" == */ ]]; do
        trimmed="${trimmed%/}"
      done
      printf '%s\n' "${trimmed:-/}"
    }
  else
    local trimmed="$target"
    while [[ "$trimmed" != "/" && "$trimmed" == */ ]]; do
      trimmed="${trimmed%/}"
    done
    printf '%s\n' "${trimmed:-/}"
  fi
}

is_forbidden_purge_target() {
  local target="$1"
  [[ -z "$target" ]] && return 0
  local canon home_canon pwd_canon
  canon="$(canonical_dir "$target")"
  home_canon="$(canonical_dir "${HOME:-}")"
  pwd_canon="$(canonical_dir "$PWD")"
  [[ -z "$canon" || "$canon" == "/" ]] && return 0
  [[ -n "$home_canon" && ( "$canon" == "$home_canon" || "$home_canon" == "$canon"/* ) ]] && return 0
  [[ -n "$pwd_canon" && "$canon" == "$pwd_canon" ]] && return 0
  return 1
}

is_safe_install_purge_target() {
  local target="$1"
  if is_forbidden_purge_target "$target"; then
    return 1
  fi
  if [[ -f "$target/package.json" ]] && grep -q '"name"[[:space:]]*:[[:space:]]*"homelab-command-center"' "$target/package.json"; then
    return 0
  fi
  local target_canon default_canon
  target_canon="$(canonical_dir "$target")"
  default_canon="$(canonical_dir "$DEFAULT_INSTALL_DIR")"
  if [[ "$target_canon" == "$default_canon" && ( -f "$target/.env" || -d "$target/.next" ) ]]; then
    return 0
  fi
  return 1
}

is_hcc_data_dir() {
  local target="$1"
  [[ -d "$target" ]] || return 1
  if [[ -f "$target/.hcc-managed-data" ]]; then
    return 0
  fi
  # Legacy HCC data directories created before .hcc-managed-data existed
  if [[ -f "$target/auth.json" ]] && grep -Fq '"passphraseHash"' "$target/auth.json" 2>/dev/null; then
    local state_file
    for state_file in "network-aux.json" "topology-layout.json" "bots-state.json" "terminal-2fa.json" "webpush-vapid.json"; do
      if [[ -f "$target/$state_file" ]]; then
        return 0
      fi
    done
    if [[ -f "$target/config.json" ]] && grep -Eq '"(ollamaUrl|demoMode)"' "$target/config.json" 2>/dev/null; then
      return 0
    fi
  fi
  return 1
}

is_safe_data_purge_target() {
  local target="$1"
  if is_forbidden_purge_target "$target"; then
    return 1
  fi
  is_hcc_data_dir "$target"
}

read_env_data_dir() {
  local env_file="$1"
  local base_dir="$2"
  [[ -f "$env_file" ]] || return 0
  local line trimmed has_value=0 last_value="" val check_ws
  while IFS= read -r line || [[ -n "$line" ]]; do
    line="${line#$'\xef\xbb\xbf'}"
    line="${line%$'\r'}"
    trimmed="${line#"${line%%[![:space:]]*}"}"
    [[ -z "$trimmed" || "$trimmed" == \#* ]] && continue
    if [[ "$trimmed" =~ ^(export[[:space:]]+)?DATA_DIR[[:space:]]*=(.*)$ ]]; then
      has_value=1
      val="${BASH_REMATCH[2]}"
      val="${val#"${val%%[![:space:]]*}"}"
      val="${val%"${val##*[![:space:]]}"}"
      if [[ "${#val}" -ge 2 && "${val:0:1}" == '"' && "${val: -1}" == '"' ]]; then
        val="${val:1:${#val}-2}"
      elif [[ "${#val}" -ge 2 && "${val:0:1}" == "'" && "${val: -1}" == "'" ]]; then
        val="${val:1:${#val}-2}"
      fi
      last_value="$val"
    fi
  done < "$env_file"
  check_ws="${last_value#"${last_value%%[![:space:]]*}"}"
  if [[ "$has_value" -eq 0 || -z "$check_ws" ]]; then
    return 0
  fi
  case "$last_value" in
    /*|[A-Za-z]:/*|[A-Za-z]:\\*)
      printf '%s\n' "$last_value"
      ;;
    *)
      printf '%s\n' "$base_dir/$last_value"
      ;;
  esac
}

has_hcc_config_evidence() {
  local file="$1"
  [[ -f "$file" ]] || return 1
  if grep -Eq '"(ollamaUrl|forceDemoBots|lanDevices|deviceLabels|workspaceChatUrl|workspaceDocsUrl|assistantLaunchUrl|tailscaleTailnet)"[[:space:]]*:' "$file" 2>/dev/null; then
    return 0
  fi
  if grep -Eq '"demoMode"[[:space:]]*:' "$file" 2>/dev/null && grep -Eq '"(ollamaUrl|forceDemoBots|lanDevices|deviceLabels|workspaceChatUrl|workspaceDocsUrl|assistantLaunchUrl|webhookUrl|tailscaleTailnet)"[[:space:]]*:' "$file" 2>/dev/null; then
    return 0
  fi
  return 1
}

has_hcc_auth_evidence() {
  local file="$1"
  [[ -f "$file" ]] || return 1
  if grep -Eq '"sessionSecret"[[:space:]]*:' "$file" 2>/dev/null && grep -Eq '"ingestToken"[[:space:]]*:' "$file" 2>/dev/null; then
    return 0
  fi
  return 1
}

is_forbidden_adoption_target() {
  local target="$1"
  [[ -z "$target" ]] && return 0
  local canon home_canon install_canon
  canon="$(canonical_dir "$target")"
  home_canon="$(canonical_dir "${HOME:-}")"
  install_canon="$(canonical_dir "$INSTALL_DIR")"
  [[ -z "$canon" || "$canon" == "/" ]] && return 0
  [[ -n "$home_canon" && ( "$canon" == "$home_canon" || "$home_canon" == "$canon"/* ) ]] && return 0
  [[ -n "$install_canon" && "$canon" == "$install_canon" ]] && return 0
  return 1
}

is_adoptable_hcc_data_dir() {
  local target="$1"
  [[ -d "$target" ]] || return 1
  if is_hcc_data_dir "$target"; then
    return 0
  fi
  if is_forbidden_adoption_target "$target"; then
    return 1
  fi
  local target_canon
  target_canon="$(canonical_dir "$target")"
  if [[ "${EXISTING_INSTALL:-0}" -eq 1 ]]; then
    local default_data_canon
    default_data_canon="$(canonical_dir "$INSTALL_DIR/data")"
    if [[ -n "$default_data_canon" && "$target_canon" == "$default_data_canon" ]]; then
      return 0
    fi
  fi
  if [[ "${EXISTING_INSTALL:-0}" -eq 1 && -f "$INSTALL_DIR/.env" ]]; then
    local env_data_dir env_data_canon
    env_data_dir="$(read_env_data_dir "$INSTALL_DIR/.env" "$INSTALL_DIR")"
    if [[ -n "$env_data_dir" ]]; then
      env_data_canon="$(canonical_dir "$env_data_dir")"
      if [[ -n "$env_data_canon" && "$target_canon" == "$env_data_canon" ]]; then
        return 0
      fi
    fi
  fi
  local pwd_canon
  pwd_canon="$(canonical_dir "$PWD")"
  if [[ -n "$pwd_canon" && "$target_canon" == "$pwd_canon" ]]; then
    return 1
  fi
  local state_file
  for state_file in \
    "bots-state.json" \
    "topology-layout.json" \
    "network-aux.json" \
    "speedtests.json" \
    "terminal-2fa.json" \
    "terminal.disabled" \
    "terminal-audit.jsonl" \
    "webpush-vapid.json" \
    "webpush-subs.json"; do
    if [[ -f "$target/$state_file" || -f "$target/$state_file.bak" ]]; then
      return 0
    fi
  done
  if has_hcc_config_evidence "$target/config.json" || has_hcc_config_evidence "$target/config.json.bak"; then
    return 0
  fi
  if has_hcc_auth_evidence "$target/auth.json" || has_hcc_auth_evidence "$target/auth.json.bak"; then
    return 0
  fi
  return 1
}

has_systemd_user_bus() {
  command -v systemctl >/dev/null 2>&1 && systemctl --user show-environment >/dev/null 2>&1
}

uninstall_service() {
  log "Removing Homelab Command Center service..."
  if [[ "$OS" == "Linux" ]] && command -v systemctl >/dev/null 2>&1; then
    if has_systemd_user_bus; then
      run_cmd systemctl --user disable --now homelab-command-center.service 2>/dev/null || true
    fi
    run_cmd rm -f "$HOME/.config/systemd/user/homelab-command-center.service"
    if has_systemd_user_bus; then
      run_cmd systemctl --user daemon-reload 2>/dev/null || true
    fi
  elif [[ "$OS" == "Darwin" ]]; then
    PLIST="$HOME/Library/LaunchAgents/com.homelab.command-center.plist"
    run_cmd launchctl unload "$PLIST" 2>/dev/null || true
    run_cmd rm -f "$PLIST"
  fi

  if [[ "$PURGE" -eq 1 ]]; then
    local install_canon data_canon data_inside_install=0
    install_canon="$(canonical_dir "$INSTALL_DIR")"
    data_canon="$(canonical_dir "$DATA_DIR")"
    if [[ -n "$install_canon" && ( "$data_canon" == "$install_canon" || "$data_canon" == "$install_canon/"* ) ]]; then
      data_inside_install=1
    fi

    if [[ "$USING_LOCAL_CHECKOUT" -eq 1 ]]; then
      log "Refusing to delete local checkout at $INSTALL_DIR; remove it manually if desired."
    elif [[ -e "$INSTALL_DIR" ]]; then
      if is_safe_install_purge_target "$INSTALL_DIR"; then
        log "Purging installation directory: $INSTALL_DIR"
        run_cmd rm -rf "$INSTALL_DIR"
      else
        log "Warning: refusing to delete '$INSTALL_DIR' because it does not appear to be a managed Homelab Command Center directory (or is /, \$HOME, an ancestor of \$HOME, or \$PWD)."
      fi
    fi

    if [[ -e "$DATA_DIR" ]] && [[ "$USING_LOCAL_CHECKOUT" -eq 1 || "$data_inside_install" -eq 0 ]]; then
      if is_safe_data_purge_target "$DATA_DIR"; then
        log "Purging data directory: $DATA_DIR"
        run_cmd rm -rf "$DATA_DIR"
      else
        log "Warning: refusing to delete '$DATA_DIR' because it lacks a .hcc-managed-data marker or verified legacy HCC state files (or is /, \$HOME, an ancestor of \$HOME, or \$PWD)."
      fi
    fi

    log "Note: if Tailscale Serve was configured for port $PORT, review 'tailscale serve status' to remove it."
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

# Detect existing installation BEFORE cloning so a fresh clone is not treated as existing
EXISTING_INSTALL=0
if [[ "$UPDATE_ONLY" -eq 1 || -f "$INSTALL_DIR/.env" ]]; then
  EXISTING_INSTALL=1
elif [[ -f "$INSTALL_DIR/package.json" ]] && grep -q '"name"[[:space:]]*:[[:space:]]*"homelab-command-center"' "$INSTALL_DIR/package.json" 2>/dev/null; then
  EXISTING_INSTALL=1
fi

if [[ -z "${HCC_DATA_DIR:-}" && "$EXISTING_INSTALL" -eq 1 ]]; then
  ENV_DATA_DIR="$(read_env_data_dir "$INSTALL_DIR/.env" "$INSTALL_DIR")"
  if [[ -n "$ENV_DATA_DIR" ]]; then
    DATA_DIR="$ENV_DATA_DIR"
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

# Prepare data dir & .env (never overwrite existing secrets or adopt unrelated dirs)
if [[ -d "$DATA_DIR" ]] && [[ -n "$(ls -A "$DATA_DIR" 2>/dev/null)" ]] && ! is_adoptable_hcc_data_dir "$DATA_DIR"; then
  echo "Error: Refusing to adopt pre-existing non-empty directory '$DATA_DIR' as a Homelab Command Center data directory. Point HCC_DATA_DIR to a new/empty directory or an existing Homelab Command Center data directory." >&2
  exit 1
fi
run_cmd mkdir -p "$DATA_DIR"
run_cmd chmod 700 "$DATA_DIR"
if [[ "$DRY_RUN" -eq 1 ]]; then
  printf '[dry-run] create %s/.hcc-managed-data (chmod 600)\n' "$DATA_DIR"
else
  if [[ ! -f "$DATA_DIR/.hcc-managed-data" ]]; then
    (umask 077 && : >"$DATA_DIR/.hcc-managed-data")
  fi
  chmod 600 "$DATA_DIR/.hcc-managed-data"
fi

ENV_FILE="$INSTALL_DIR/.env"
TRUST_PROXY_VALUE="$([[ "$NO_SERVE" -eq 1 ]] && echo "false" || echo "true")"
if [[ ! -f "$ENV_FILE" ]]; then
  log "Generating secure .env configuration..."
  if [[ "$DRY_RUN" -eq 1 ]]; then
    printf '[dry-run] write %s (umask 077, chmod 600) with HOSTNAME=127.0.0.1 DEMO_MODE=%s TRUST_PROXY=%s\n' "$ENV_FILE" "$DEMO_MODE" "$TRUST_PROXY_VALUE"
  else
    SESSION_SECRET="$(node -e 'console.log(require("crypto").randomBytes(32).toString("hex"))')"
    INGEST_TOKEN="hcc_$(node -e 'console.log(require("crypto").randomBytes(24).toString("hex"))')"
    DEMO_MODE_VALUE="$([[ "$DEMO_MODE" -eq 1 ]] && echo "true" || echo "false")"
    (
      umask 077
      cat >"$ENV_FILE" <<EOF
HOSTNAME=127.0.0.1
BIND_HOST=127.0.0.1
PORT=$PORT
DATA_DIR=$DATA_DIR
DEMO_MODE=$DEMO_MODE_VALUE
TRUST_PROXY=$TRUST_PROXY_VALUE
COMMAND_CENTER_SESSION_SECRET=$SESSION_SECRET
COMMAND_CENTER_INGEST_TOKEN=$INGEST_TOKEN
TERMINAL_ENABLED=false
EOF
    )
    chmod 600 "$ENV_FILE"
  fi
else
  if [[ "$NO_SERVE" -eq 0 ]] && ! grep -Eq '^[[:space:]]*TRUST_PROXY=' "$ENV_FILE"; then
    if [[ "$DRY_RUN" -eq 1 ]]; then
      printf '[dry-run] append TRUST_PROXY=true to %s\n' "$ENV_FILE"
    else
      if [[ -s "$ENV_FILE" && -n "$(tail -c 1 "$ENV_FILE")" ]]; then
        printf '\nTRUST_PROXY=true\n' >>"$ENV_FILE"
      else
        printf 'TRUST_PROXY=true\n' >>"$ENV_FILE"
      fi
      log "Added TRUST_PROXY=true to existing $ENV_FILE for Tailscale Serve."
    fi
  fi
  if [[ "$DEMO_MODE" -eq 1 ]]; then
    log "Note: existing $ENV_FILE preserved. Toggle Demo Mode anytime inside Setup."
  fi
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
  SERVICE_DIR="$HOME/.config/systemd/user"
  SERVICE_FILE="$SERVICE_DIR/homelab-command-center.service"
  if [[ "$DRY_RUN" -eq 1 ]]; then
    log "Configuring systemd user service..."
    run_cmd mkdir -p "$SERVICE_DIR"
    printf '[dry-run] write %s, enable --now, and restart systemd user unit (if user D-Bus is active)\n' "$SERVICE_FILE"
  elif has_systemd_user_bus; then
    log "Configuring systemd user service..."
    mkdir -p "$SERVICE_DIR"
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
    systemctl --user restart homelab-command-center.service
    if command -v loginctl >/dev/null 2>&1; then
      CURRENT_USER="${USER:-$(id -un)}"
      loginctl enable-linger "$CURRENT_USER" 2>/dev/null || log "Note: run 'sudo loginctl enable-linger $CURRENT_USER' so the user service stays running after logout/reboot."
    fi
  else
    log "Note: systemctl is installed, but no active systemd user D-Bus session was detected."
    log "Start manually with: cd $INSTALL_DIR && set -a && source .env && set +a && node .next/standalone/server.js"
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
