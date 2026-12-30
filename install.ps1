<#
.SYNOPSIS
  Homelab Command Center — Windows PowerShell Installer
.DESCRIPTION
  Installs Homelab Command Center on Windows, binds locally to 127.0.0.1:3847,
  generates secure random secrets (no default passwords), creates a background
  Scheduled Task, and optionally configures private Tailscale Serve (never Funnel).
#>
[CmdletBinding()]
param(
  [switch]$Demo,
  [switch]$NoServe,
  [switch]$Update,
  [switch]$Uninstall,
  [switch]$Purge,
  [switch]$DryRun,
  [string]$InstallDir = "$env:USERPROFILE\.homelab-command-center",
  [int]$Port = 3847,
  [string]$RepoUrl = "https://github.com/Semperfibuilds/homelab-command-center.git"
)

$ErrorActionPreference = "Stop"
$UsingLocalCheckout = $false
if (-not $PSBoundParameters.ContainsKey("InstallDir") -and $PSScriptRoot) {
  $LocalPkg = Join-Path $PSScriptRoot "package.json"
  $LocalPage = Join-Path $PSScriptRoot "src\app\page.tsx"
  if ((Test-Path $LocalPkg) -and (Test-Path $LocalPage)) {
    $InstallDir = $PSScriptRoot
    $UsingLocalCheckout = $true
  }
}
$DataDir = Join-Path $InstallDir "data"
$EnvFile = Join-Path $InstallDir ".env"
$TaskName = "HomelabCommandCenter"

function Write-Log([string]$Message) {
  Write-Host "[homelab-cc] $Message"
}

function Invoke-Step([string]$Description, [scriptblock]$Action) {
  if ($DryRun) {
    Write-Host "[dry-run] $Description"
  } else {
    & $Action
  }
}

if ($Uninstall -or $Purge) {
  Write-Log "Removing Scheduled Task '$TaskName'..."
  Invoke-Step "Unregister Scheduled Task $TaskName" {
    if (Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue) {
      Stop-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
      Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
    }
  }
  if ($Purge) {
    Write-Log "Purging $InstallDir (including data)..."
    Invoke-Step "Remove-Item -Recurse -Force $InstallDir" {
      if (Test-Path $InstallDir) { Remove-Item -Recurse -Force $InstallDir }
    }
  } else {
    Write-Log "Data preserved in $DataDir. Pass -Purge to remove everything."
  }
  Write-Log "Uninstall complete."
  exit 0
}

# Prerequisite checks
foreach ($cmd in @("git", "node", "npm")) {
  if (-not (Get-Command $cmd -ErrorAction SilentlyContinue)) {
    if ($DryRun) {
      Write-Log "Prerequisite check (dry-run): '$cmd' not found."
    } else {
      throw "Missing required tool '$cmd'. Install Git and Node.js 20+ first."
    }
  }
}

if (Get-Command node -ErrorAction SilentlyContinue) {
  $nodeMajor = [int](node -p "parseInt(process.versions.node.split('.')[0], 10)")
  if ($nodeMajor -lt 20) {
    throw "Node.js 20+ is required (found v$nodeMajor)."
  }
}

# Clone or update (use current checkout directly when run inside one)
if ($UsingLocalCheckout -and -not $Update) {
  Write-Log "Installing directly from local checkout at $InstallDir..."
} elseif (Test-Path (Join-Path $InstallDir ".git")) {
  Write-Log "Updating existing repository in $InstallDir..."
  Invoke-Step "git -C $InstallDir pull --ff-only" { git -C $InstallDir pull --ff-only }
} elseif ($Update) {
  throw "No existing installation found at $InstallDir."
} else {
  Write-Log "Cloning Homelab Command Center into $InstallDir..."
  Invoke-Step "git clone --depth 1 $RepoUrl $InstallDir" { git clone --depth 1 $RepoUrl $InstallDir }
}

Invoke-Step "Create data directory $DataDir" {
  New-Item -ItemType Directory -Force -Path $DataDir | Out-Null
}

if (-not (Test-Path $EnvFile)) {
  Write-Log "Generating secure .env file..."
  Invoke-Step "Write $EnvFile with random COMMAND_CENTER_SESSION_SECRET and COMMAND_CENTER_INGEST_TOKEN" {
    $sessionSecret = node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
    $ingestToken = "hcc_" + (node -e "console.log(require('crypto').randomBytes(24).toString('hex'))")
    $demoFlag = if ($Demo) { "true" } else { "false" }
    @"
HOST=127.0.0.1
PORT=$Port
DATA_DIR=$DataDir
DEMO_MODE=$demoFlag
COMMAND_CENTER_SESSION_SECRET=$sessionSecret
COMMAND_CENTER_INGEST_TOKEN=$ingestToken
TERMINAL_ENABLED=false
"@ | Set-Content -Path $EnvFile -Encoding UTF8
  }
}

Write-Log "Installing npm dependencies and building production bundle..."
Invoke-Step "npm ci & npm run build" {
  Push-Location $InstallDir
  try {
    npm ci
    npm run build
    Copy-Item -Recurse -Force ".next\static" ".next\standalone\.next\static"
    Copy-Item -Recurse -Force "public" ".next\standalone\public"
  } finally {
    Pop-Location
  }
}

# Create runner script and Scheduled Task
$RunScript = Join-Path $InstallDir "start-server.ps1"
Invoke-Step "Write $RunScript and register Scheduled Task $TaskName" {
  @"
Get-Content '$EnvFile' | ForEach-Object {
  if (`$_ -match '^([^#=]+)=(.*)$') {
    [Environment]::SetEnvironmentVariable(`$matches[1].Trim(), `$matches[2].Trim(), 'Process')
  }
}
`$env:HOSTNAME = '127.0.0.1'
`$env:PORT = '$Port'
Set-Location '$InstallDir\.next\standalone'
node '$InstallDir\.next\standalone\server.js'
"@ | Set-Content -Path $RunScript -Encoding UTF8

  $action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-NoProfile -WindowStyle Hidden -File `"$RunScript`""
  $trigger = New-ScheduledTaskTrigger -AtLogOn
  $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero)
  Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Settings $settings -Force | Out-Null
  Start-ScheduledTask -TaskName $TaskName
}

if (-not $NoServe -and (Get-Command tailscale -ErrorAction SilentlyContinue)) {
  Write-Log "Configuring private Tailscale Serve HTTPS on port $Port (Funnel OFF)..."
  Invoke-Step "tailscale serve --bg $Port" { tailscale serve --bg $Port }
}

Write-Log "Homelab Command Center installed!"
Write-Log "Open http://127.0.0.1:$Port in your browser to create your operator passphrase."
