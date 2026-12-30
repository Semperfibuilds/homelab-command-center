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
$DefaultInstallDir = Join-Path $env:USERPROFILE ".homelab-command-center"
$UsingLocalCheckout = $false
if (-not $PSBoundParameters.ContainsKey("InstallDir") -and $PSScriptRoot) {
  $LocalPkg = Join-Path $PSScriptRoot "package.json"
  $LocalPage = Join-Path $PSScriptRoot "src\app\page.tsx"
  if ((Test-Path $LocalPkg) -and (Test-Path $LocalPage) -and ((Get-Content -LiteralPath $LocalPkg -Raw -Encoding UTF8) -match '"name"\s*:\s*"homelab-command-center"')) {
    $InstallDir = $PSScriptRoot
    $UsingLocalCheckout = $true
  }
}
$DataDir = Join-Path $InstallDir "data"
$EnvFile = Join-Path $InstallDir ".env"
$TaskName = "HomelabCommandCenter"
$Utf8NoBom = New-Object System.Text.UTF8Encoding($false)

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

function Get-NormalizedPath([string]$PathValue) {
  if ([string]::IsNullOrWhiteSpace($PathValue)) {
    return ""
  }
  $full = [System.IO.Path]::GetFullPath($PathValue)
  $root = [System.IO.Path]::GetPathRoot($full)
  if ($full -eq $root) {
    return $full
  }
  return $full.TrimEnd([char[]]"\/")
}

function Test-ForbiddenPurgeTarget([string]$TargetPath) {
  $norm = Get-NormalizedPath $TargetPath
  if ([string]::IsNullOrEmpty($norm)) {
    return $true
  }
  $root = [System.IO.Path]::GetPathRoot($norm)
  if ($norm -ieq $root) {
    return $true
  }
  foreach ($protectedHome in @($env:USERPROFILE, $HOME)) {
    $homeNorm = Get-NormalizedPath $protectedHome
    if (-not [string]::IsNullOrEmpty($homeNorm)) {
      if ($norm -ieq $homeNorm) {
        return $true
      }
      $normWithSep = $norm + [System.IO.Path]::DirectorySeparatorChar
      if ($homeNorm.StartsWith($normWithSep, [System.StringComparison]::OrdinalIgnoreCase)) {
        return $true
      }
    }
  }
  $pwdNorm = Get-NormalizedPath (Get-Location).ProviderPath
  if (-not [string]::IsNullOrEmpty($pwdNorm) -and ($norm -ieq $pwdNorm)) {
    return $true
  }
  return $false
}

function Test-SafeInstallPurgeTarget([string]$TargetPath) {
  if (Test-ForbiddenPurgeTarget $TargetPath) {
    return $false
  }
  $pkgPath = Join-Path $TargetPath "package.json"
  if ((Test-Path -LiteralPath $pkgPath) -and ((Get-Content -LiteralPath $pkgPath -Raw -Encoding UTF8) -match '"name"\s*:\s*"homelab-command-center"')) {
    return $true
  }
  $norm = Get-NormalizedPath $TargetPath
  $defaultNorm = Get-NormalizedPath $DefaultInstallDir
  if (($norm -ieq $defaultNorm) -and ((Test-Path -LiteralPath (Join-Path $TargetPath ".env")) -or (Test-Path -LiteralPath (Join-Path $TargetPath ".next")))) {
    return $true
  }
  return $false
}

function Test-HccDataDir([string]$TargetPath) {
  if (-not (Test-Path -LiteralPath $TargetPath -PathType Container)) {
    return $false
  }
  if (Test-Path -LiteralPath (Join-Path $TargetPath ".hcc-managed-data") -PathType Leaf) {
    return $true
  }
  # Legacy HCC data directories created before .hcc-managed-data existed
  $authPath = Join-Path $TargetPath "auth.json"
  if (Test-Path -LiteralPath $authPath -PathType Leaf) {
    $authContent = Get-Content -LiteralPath $authPath -Raw -Encoding UTF8 -ErrorAction SilentlyContinue
    if ($authContent -and ($authContent -match '"passphraseHash"')) {
      foreach ($stateFile in @("network-aux.json", "topology-layout.json", "bots-state.json", "terminal-2fa.json", "webpush-vapid.json")) {
        if (Test-Path -LiteralPath (Join-Path $TargetPath $stateFile) -PathType Leaf) {
          return $true
        }
      }
      $configPath = Join-Path $TargetPath "config.json"
      if (Test-Path -LiteralPath $configPath -PathType Leaf) {
        $configContent = Get-Content -LiteralPath $configPath -Raw -Encoding UTF8 -ErrorAction SilentlyContinue
        if ($configContent -and ($configContent -match '"(ollamaUrl|demoMode)"')) {
          return $true
        }
      }
    }
  }
  return $false
}

function Test-SafeDataPurgeTarget([string]$TargetPath) {
  if (Test-ForbiddenPurgeTarget $TargetPath) {
    return $false
  }
  return (Test-HccDataDir $TargetPath)
}

function Get-EnvDataDir([string]$EnvPath, [string]$BaseInstallDir) {
  if (-not (Test-Path -LiteralPath $EnvPath -PathType Leaf)) {
    return ""
  }
  try {
    $raw = [System.IO.File]::ReadAllText($EnvPath, $Utf8NoBom)
    $hasValue = $false
    $lastValue = ""
    foreach ($rawLine in ($raw -split "`r?`n")) {
      $line = $rawLine.TrimStart([char]0xFEFF).TrimEnd("`r")
      if ($line -match '^\s*#' -or [string]::IsNullOrWhiteSpace($line)) {
        continue
      }
      if ($line -match '^\s*(?:export\s+)?DATA_DIR\s*=(.*)$') {
        $hasValue = $true
        $val = $matches[1].Trim()
        if ($val.Length -ge 2) {
          if (($val.StartsWith('"') -and $val.EndsWith('"')) -or ($val.StartsWith("'") -and $val.EndsWith("'"))) {
            $val = $val.Substring(1, $val.Length - 2)
          }
        }
        $lastValue = $val
      }
    }
    if (-not $hasValue -or [string]::IsNullOrWhiteSpace($lastValue)) {
      return ""
    }
    if (-not [System.IO.Path]::IsPathRooted($lastValue)) {
      return (Get-NormalizedPath (Join-Path $BaseInstallDir $lastValue))
    }
    return (Get-NormalizedPath $lastValue)
  } catch {
    return ""
  }
}

function Test-HccConfigEvidence([string]$FilePath) {
  if (-not (Test-Path -LiteralPath $FilePath -PathType Leaf)) {
    return $false
  }
  $content = Get-Content -LiteralPath $FilePath -Raw -Encoding UTF8 -ErrorAction SilentlyContinue
  if (-not $content) {
    return $false
  }
  if ($content -match '"(ollamaUrl|forceDemoBots|lanDevices|deviceLabels|workspaceChatUrl|workspaceDocsUrl|assistantLaunchUrl|tailscaleTailnet)"\s*:') {
    return $true
  }
  if (($content -match '"demoMode"\s*:') -and ($content -match '"(ollamaUrl|forceDemoBots|lanDevices|deviceLabels|workspaceChatUrl|workspaceDocsUrl|assistantLaunchUrl|webhookUrl|tailscaleTailnet)"\s*:')) {
    return $true
  }
  return $false
}

function Test-HccAuthEvidence([string]$FilePath) {
  if (-not (Test-Path -LiteralPath $FilePath -PathType Leaf)) {
    return $false
  }
  $content = Get-Content -LiteralPath $FilePath -Raw -Encoding UTF8 -ErrorAction SilentlyContinue
  if (-not $content) {
    return $false
  }
  return (($content -match '"sessionSecret"\s*:') -and ($content -match '"ingestToken"\s*:'))
}

function Test-ForbiddenAdoptionTarget([string]$TargetPath) {
  $norm = Get-NormalizedPath $TargetPath
  if ([string]::IsNullOrEmpty($norm)) {
    return $true
  }
  $root = [System.IO.Path]::GetPathRoot($norm)
  if ($norm -ieq $root) {
    return $true
  }
  foreach ($protectedHome in @($env:USERPROFILE, $HOME)) {
    $homeNorm = Get-NormalizedPath $protectedHome
    if (-not [string]::IsNullOrEmpty($homeNorm)) {
      if ($norm -ieq $homeNorm) {
        return $true
      }
      $normWithSep = $norm + [System.IO.Path]::DirectorySeparatorChar
      if ($homeNorm.StartsWith($normWithSep, [System.StringComparison]::OrdinalIgnoreCase)) {
        return $true
      }
    }
  }
  $installNorm = Get-NormalizedPath $InstallDir
  if (-not [string]::IsNullOrEmpty($installNorm) -and ($norm -ieq $installNorm)) {
    return $true
  }
  return $false
}

function Test-AdoptableHccDataDir([string]$TargetPath) {
  if (-not (Test-Path -LiteralPath $TargetPath -PathType Container)) {
    return $false
  }
  if (Test-HccDataDir $TargetPath) {
    return $true
  }
  if (Test-ForbiddenAdoptionTarget $TargetPath) {
    return $false
  }
  $norm = Get-NormalizedPath $TargetPath
  if ($ExistingInstall) {
    $defaultDataNorm = Get-NormalizedPath (Join-Path $InstallDir "data")
    if (-not [string]::IsNullOrEmpty($defaultDataNorm) -and ($norm -ieq $defaultDataNorm)) {
      return $true
    }
  }
  if ($ExistingInstall -and (Test-Path -LiteralPath $EnvFile -PathType Leaf)) {
    $envDataDir = Get-EnvDataDir $EnvFile $InstallDir
    if (-not [string]::IsNullOrEmpty($envDataDir) -and ($norm -ieq $envDataDir)) {
      return $true
    }
  }
  $pwdNorm = Get-NormalizedPath (Get-Location).ProviderPath
  if (-not [string]::IsNullOrEmpty($pwdNorm) -and ($norm -ieq $pwdNorm)) {
    return $false
  }
  $stateFiles = @(
    "bots-state.json",
    "topology-layout.json",
    "network-aux.json",
    "speedtests.json",
    "terminal-2fa.json",
    "terminal.disabled",
    "terminal-audit.jsonl",
    "webpush-vapid.json",
    "webpush-subs.json"
  )
  foreach ($stateFile in $stateFiles) {
    if ((Test-Path -LiteralPath (Join-Path $TargetPath $stateFile) -PathType Leaf) -or (Test-Path -LiteralPath (Join-Path $TargetPath "$stateFile.bak") -PathType Leaf)) {
      return $true
    }
  }
  if ((Test-HccConfigEvidence (Join-Path $TargetPath "config.json")) -or (Test-HccConfigEvidence (Join-Path $TargetPath "config.json.bak"))) {
    return $true
  }
  if ((Test-HccAuthEvidence (Join-Path $TargetPath "auth.json")) -or (Test-HccAuthEvidence (Join-Path $TargetPath "auth.json.bak"))) {
    return $true
  }
  return $false
}

function Stop-ExistingServer {
  if (Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue) {
    Stop-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
  }
  $serverJs = [System.IO.Path]::GetFullPath((Join-Path $InstallDir ".next\standalone\server.js"))
  $serverProcs = Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" -ErrorAction SilentlyContinue | Where-Object {
    $_.CommandLine -and ($_.CommandLine.IndexOf($serverJs, [System.StringComparison]::OrdinalIgnoreCase) -ge 0)
  }
  foreach ($proc in $serverProcs) {
    Stop-Process -Id $proc.ProcessId -Force -ErrorAction SilentlyContinue
  }
  Start-Sleep -Milliseconds 500
}

function Protect-HccAcl([string]$PathValue, [switch]$IsDirectory) {
  $currentPrincipal = if ($env:USERDOMAIN) { "$env:USERDOMAIN\$env:USERNAME" } else { $env:USERNAME }
  if ($IsDirectory) {
    & icacls $PathValue /inheritance:r /grant:r "${currentPrincipal}:(OI)(CI)(F)" "SYSTEM:(OI)(CI)(F)" | Out-Null
  } else {
    & icacls $PathValue /inheritance:r /grant:r "${currentPrincipal}:(F)" "SYSTEM:(F)" | Out-Null
  }
  if ($LASTEXITCODE -ne 0) {
    Write-Log "Warning: could not restrict NTFS ACLs on $PathValue (icacls exit code $LASTEXITCODE)."
  }
}

if ($Uninstall -or $Purge) {
  Write-Log "Removing Scheduled Task '$TaskName'..."
  Invoke-Step "Stop existing server and unregister Scheduled Task $TaskName" {
    Stop-ExistingServer
    if (Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue) {
      Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
    }
  }
  if ($Purge) {
    if ($UsingLocalCheckout) {
      Write-Log "Refusing to delete local checkout at $InstallDir; remove it manually if desired."
      if (Test-Path -LiteralPath $DataDir) {
        if (Test-SafeDataPurgeTarget $DataDir) {
          Write-Log "Purging data directory: $DataDir"
          Invoke-Step "Remove-Item -Recurse -Force $DataDir" {
            Remove-Item -LiteralPath $DataDir -Recurse -Force
          }
        } else {
          Write-Log "Warning: refusing to delete '$DataDir' because it lacks a .hcc-managed-data marker or verified legacy HCC state files (or is root, USERPROFILE/HOME, an ancestor of USERPROFILE/HOME, or current directory)."
        }
      }
    } elseif (Test-Path -LiteralPath $InstallDir) {
      if (Test-SafeInstallPurgeTarget $InstallDir) {
        Write-Log "Purging $InstallDir (including data)..."
        Invoke-Step "Remove-Item -Recurse -Force $InstallDir" {
          Remove-Item -LiteralPath $InstallDir -Recurse -Force
        }
      } else {
        Write-Log "Warning: refusing to delete '$InstallDir' because it does not appear to be a managed Homelab Command Center directory (or is root, USERPROFILE/HOME, an ancestor of USERPROFILE/HOME, or current directory)."
      }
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

# Detect existing installation BEFORE cloning so a fresh clone is not treated as existing
$ExistingInstall = $false
if ($Update -or (Test-Path -LiteralPath $EnvFile -PathType Leaf)) {
  $ExistingInstall = $true
} else {
  $installPkg = Join-Path $InstallDir "package.json"
  if ((Test-Path -LiteralPath $installPkg -PathType Leaf) -and ((Get-Content -LiteralPath $installPkg -Raw -Encoding UTF8) -match '"name"\s*:\s*"homelab-command-center"')) {
    $ExistingInstall = $true
  }
}

if ($ExistingInstall -and (Test-Path -LiteralPath $EnvFile -PathType Leaf)) {
  $envDataDir = Get-EnvDataDir $EnvFile $InstallDir
  if (-not [string]::IsNullOrEmpty($envDataDir)) {
    $DataDir = $envDataDir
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

# Prepare data dir (never adopt, mark, or change ACLs on a pre-existing non-empty unrelated dir)
if ((Test-Path -LiteralPath $DataDir -PathType Container) -and ($null -ne (Get-ChildItem -LiteralPath $DataDir -Force -ErrorAction SilentlyContinue | Select-Object -First 1)) -and -not (Test-AdoptableHccDataDir $DataDir)) {
  throw "Refusing to adopt pre-existing non-empty directory '$DataDir' as a Homelab Command Center data directory. Choose a new/empty directory or point to an existing Homelab Command Center data directory."
}

Invoke-Step "Create data directory $DataDir and restrict NTFS ACLs" {
  New-Item -ItemType Directory -Force -Path $DataDir | Out-Null
  $markerFile = Join-Path $DataDir ".hcc-managed-data"
  if (-not (Test-Path -LiteralPath $markerFile)) {
    [System.IO.File]::WriteAllText($markerFile, "", $Utf8NoBom)
  }
  Protect-HccAcl -PathValue $DataDir -IsDirectory
}

$trustProxyFlag = if ($NoServe) { "false" } else { "true" }
if (-not (Test-Path -LiteralPath $EnvFile)) {
  Write-Log "Generating secure .env file..."
  Invoke-Step "Write $EnvFile (UTF-8 no BOM, restricted ACL) with HOSTNAME=127.0.0.1 and TRUST_PROXY=$trustProxyFlag" {
    $sessionSecret = node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
    $ingestToken = "hcc_" + (node -e "console.log(require('crypto').randomBytes(24).toString('hex'))")
    $demoFlag = if ($Demo) { "true" } else { "false" }
    $envContent = @"
HOSTNAME=127.0.0.1
BIND_HOST=127.0.0.1
PORT=$Port
DATA_DIR=$DataDir
DEMO_MODE=$demoFlag
TRUST_PROXY=$trustProxyFlag
COMMAND_CENTER_SESSION_SECRET=$sessionSecret
COMMAND_CENTER_INGEST_TOKEN=$ingestToken
TERMINAL_ENABLED=false
"@
    [System.IO.File]::WriteAllText($EnvFile, $envContent, $Utf8NoBom)
  }
} elseif (-not $NoServe) {
  $envRaw = [System.IO.File]::ReadAllText($EnvFile, $Utf8NoBom)
  $hasTrustProxy = $false
  foreach ($envLine in ($envRaw -split "`r?`n")) {
    if ($envLine.TrimStart([char]0xFEFF) -match '^\s*TRUST_PROXY=') {
      $hasTrustProxy = $true
      break
    }
  }
  if (-not $hasTrustProxy) {
    Invoke-Step "Append TRUST_PROXY=true to existing $EnvFile (UTF-8 no BOM)" {
      $prefix = if ($envRaw.Length -gt 0 -and -not $envRaw.EndsWith("`n")) { "`n" } else { "" }
      [System.IO.File]::AppendAllText($EnvFile, "${prefix}TRUST_PROXY=true`n", $Utf8NoBom)
      Write-Log "Added TRUST_PROXY=true to existing $EnvFile for Tailscale Serve."
    }
  }
}

Invoke-Step "Restrict NTFS ACLs on $EnvFile" {
  if (Test-Path -LiteralPath $EnvFile) {
    Protect-HccAcl -PathValue $EnvFile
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
Invoke-Step "Write $RunScript (UTF-8 no BOM), stop existing server, and register Scheduled Task $TaskName" {
  $standaloneDir = Join-Path $InstallDir ".next\standalone"
  $serverJs = Join-Path $standaloneDir "server.js"
  $escapedEnvFile = $EnvFile.Replace("'", "''")
  $escapedStandaloneDir = $standaloneDir.Replace("'", "''")
  $escapedServerJs = $serverJs.Replace("'", "''")
  $runScriptContent = @"
Get-Content -LiteralPath '$escapedEnvFile' -Encoding UTF8 | ForEach-Object {
  `$line = `$_.TrimStart([char]0xFEFF)
  if (`$line -match '^([^#=]+)=(.*)$') {
    [Environment]::SetEnvironmentVariable(`$matches[1].Trim(), `$matches[2].Trim(), 'Process')
  }
}
`$env:HOSTNAME = '127.0.0.1'
`$env:PORT = '$Port'
Set-Location -LiteralPath '$escapedStandaloneDir'
node '$escapedServerJs'
"@
  [System.IO.File]::WriteAllText($RunScript, $runScriptContent, $Utf8NoBom)

  Stop-ExistingServer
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
