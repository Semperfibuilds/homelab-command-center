import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { scanText } from "../scripts/privacy-scan.mjs";

const ROOT = process.cwd();

function isBashAvailable(): boolean {
  const res = spawnSync("bash", ["--version"], { stdio: "ignore" });
  return !res.error && res.status === 0;
}

const HAS_BASH = isBashAvailable();

describe("Cross-platform installers & privacy scanner", () => {
  it("validates install.sh syntax, dry-run execution, and safety constraints", () => {
    if (HAS_BASH) {
      execFileSync("bash", ["-n", path.join(ROOT, "install.sh")]);
      execFileSync("bash", ["-n", path.join(ROOT, "scripts/push-bots-example.sh")]);

      const dryRunOut = execFileSync(
        "bash",
        [path.join(ROOT, "install.sh"), "--dry-run", "--demo", "--no-serve"],
        { encoding: "utf8" },
      );
      expect(dryRunOut).toContain("[dry-run]");
      expect(dryRunOut).toContain("DEMO_MODE=1");
    } else {
      console.warn(
        "[installers-test] Skipping bash syntax/dry-run sub-checks: bash is not installed on PATH.",
      );
    }

    const scriptContent = fs.readFileSync(path.join(ROOT, "install.sh"), "utf8");
    expect(scriptContent).toContain("127.0.0.1");
    expect(scriptContent).toContain("tailscale serve --bg");
    expect(scriptContent).not.toMatch(/tailscale\s+funnel\s+/i);
  });

  it("validates install.ps1 flags, localhost binding, and absence of Funnel", () => {
    const ps1 = fs.readFileSync(path.join(ROOT, "install.ps1"), "utf8");
    for (const flag of ["-Demo", "-NoServe", "-Update", "-Uninstall", "-Purge", "-DryRun"]) {
      expect(ps1).toContain(flag.replace("-", "$"));
    }
    expect(ps1).toContain("127.0.0.1");
    expect(ps1).toContain("tailscale serve --bg");
    expect(ps1).not.toMatch(/tailscale\s+funnel\s+/i);
  });

  it("enforces H-07 fixes in install.sh (piped bash, systemd restart/bus check, env, safe purge)", () => {
    const scriptPath = path.join(ROOT, "install.sh");
    const scriptContent = fs.readFileSync(scriptPath, "utf8");

    expect(scriptContent).toContain("${BASH_SOURCE[0]:-}");
    expect(scriptContent).toContain('"name"[[:space:]]*:[[:space:]]*"homelab-command-center"');
    expect(scriptContent).toContain("systemctl --user show-environment");
    expect(scriptContent).toContain("systemctl --user restart homelab-command-center.service");
    expect(scriptContent).toContain("${USER:-$(id -un)}");
    expect(scriptContent).not.toMatch(/loginctl enable-linger "\$USER"/);
    expect(scriptContent).toContain("umask 077");
    expect(scriptContent).toContain("HOSTNAME=127.0.0.1");
    expect(scriptContent).toContain("BIND_HOST=127.0.0.1");
    expect(scriptContent).toMatch(/TRUST_PROXY=\$TRUST_PROXY_VALUE/);
    expect(scriptContent).toContain(".hcc-managed-data");
    expect(scriptContent).toContain("is_forbidden_purge_target");
    expect(scriptContent).toContain("is_safe_install_purge_target");
    expect(scriptContent).toContain("is_safe_data_purge_target");
    expect(scriptContent).toContain("Refusing to delete local checkout");

    // Functional: piped execution & safe purge inside an isolated temp HOME
    if (!HAS_BASH) {
      console.warn(
        "[installers-test] Skipping H-07 functional bash sub-checks: bash is not installed on PATH.",
      );
      return;
    }

    const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), "hcc-purge-test-"));
    const tmpHome = path.join(tmpBase, "home");
    const unrelatedInstall = path.join(tmpBase, "unrelated-install");
    const unrelatedData = path.join(tmpBase, "unrelated-data");
    fs.mkdirSync(tmpHome, { recursive: true });
    fs.mkdirSync(unrelatedInstall, { recursive: true });
    fs.mkdirSync(unrelatedData, { recursive: true });
    fs.writeFileSync(path.join(unrelatedInstall, "keep.txt"), "do not delete");
    fs.writeFileSync(path.join(unrelatedData, "notes.txt"), "do not delete");

    const toBashPath = (p: string) => (process.platform === "win32" ? p.replace(/\\/g, "/") : p);
    const isolatedEnv = {
      ...process.env,
      HOME: toBashPath(tmpHome),
      XDG_RUNTIME_DIR: toBashPath(path.join(tmpHome, "no-xdg")),
    };
    try {
      // Piped execution inside repo checkout must not emit unbound variable or switch to local checkout
      const pipedNoServe = spawnSync(
        "bash",
        ["-s", "--", "--dry-run", "--demo", "--no-serve"],
        {
          input: scriptContent,
          cwd: ROOT,
          encoding: "utf8",
          env: isolatedEnv,
        },
      );
      expect(pipedNoServe.status).toBe(0);
      expect(pipedNoServe.stderr).not.toContain("unbound variable");
      expect(pipedNoServe.stdout).not.toContain("Installing directly from local checkout");
      expect(pipedNoServe.stdout).toContain("TRUST_PROXY=false");
      expect(pipedNoServe.stdout).toContain("HOSTNAME=127.0.0.1");

      const pipedWithServe = spawnSync(
        "bash",
        ["-s", "--", "--dry-run"],
        {
          input: scriptContent,
          cwd: ROOT,
          encoding: "utf8",
          env: isolatedEnv,
        },
      );
      expect(pipedWithServe.status).toBe(0);
      expect(pipedWithServe.stderr).not.toContain("unbound variable");
      expect(pipedWithServe.stdout).toContain("TRUST_PROXY=true");

      // --purge must refuse to delete unrelated install and custom data directories
      const purgeRes = spawnSync("bash", [scriptPath, "--purge"], {
        cwd: tmpBase,
        encoding: "utf8",
        env: {
          ...isolatedEnv,
          HCC_INSTALL_DIR: toBashPath(unrelatedInstall),
          HCC_DATA_DIR: toBashPath(unrelatedData),
        },
      });
      expect(purgeRes.status).toBe(0);
      expect(purgeRes.stdout).toContain("refusing to delete");
      expect(fs.existsSync(path.join(unrelatedInstall, "keep.txt"))).toBe(true);
      expect(fs.existsSync(path.join(unrelatedData, "notes.txt"))).toBe(true);

      // --purge run from a local checkout must refuse to delete the checkout itself
      const checkoutPurgeRes = spawnSync("bash", [scriptPath, "--purge"], {
        cwd: tmpBase,
        encoding: "utf8",
        env: {
          ...isolatedEnv,
          HCC_DATA_DIR: toBashPath(unrelatedData),
        },
      });
      expect(checkoutPurgeRes.status).toBe(0);
      expect(checkoutPurgeRes.stdout).toContain("Refusing to delete local checkout");
      expect(fs.existsSync(path.join(ROOT, "package.json"))).toBe(true);
      expect(fs.existsSync(path.join(unrelatedData, "notes.txt"))).toBe(true);
    } finally {
      fs.rmSync(tmpBase, { recursive: true, force: true });
    }
  });

  it("enforces M-11 fixes in install.ps1 (no BOM, stop before restart, quote escaping, env, ACLs, safe purge)", () => {
    const ps1 = fs.readFileSync(path.join(ROOT, "install.ps1"), "utf8");

    expect(ps1).toContain("System.Text.UTF8Encoding($false)");
    expect(ps1).toContain("[System.IO.File]::WriteAllText");
    expect(ps1).not.toMatch(/Set-Content\s+.*-Encoding\s+UTF8/i);
    expect(ps1).toContain("0xFEFF");
    expect(ps1).toContain("HOSTNAME=127.0.0.1");
    expect(ps1).toContain("BIND_HOST=127.0.0.1");
    expect(ps1).toContain("TRUST_PROXY=$trustProxyFlag");
    expect(ps1).toMatch(/\$trustProxyFlag\s*=\s*if\s*\(\$NoServe\)\s*\{\s*"false"\s*\}\s*else\s*\{\s*"true"\s*\}/);
    expect(ps1).toContain("Stop-ScheduledTask");
    expect(ps1).toContain("Get-CimInstance Win32_Process");
    expect(ps1).toContain("Stop-Process");
    expect(ps1).toContain("Stop-ExistingServer");
    expect(ps1).toContain(".Replace(\"'\", \"''\")");
    expect(ps1).toContain("icacls");
    expect(ps1).toContain("/inheritance:r");
    expect(ps1).toContain("SYSTEM:(F)");
    expect(ps1).toContain("SYSTEM:(OI)(CI)(F)");
    expect(ps1).toContain("(OI)(CI)(F)");
    expect(ps1).toContain("Test-ForbiddenPurgeTarget");
    expect(ps1).toContain("Test-SafeInstallPurgeTarget");
    expect(ps1).toContain("Test-SafeDataPurgeTarget");
    expect(ps1).toContain("Refusing to delete local checkout");
    expect(ps1).toContain(".hcc-managed-data");
  });

  it("enforces strict purge safety, non-adoption of unrelated DATA_DIR, and TRUST_PROXY update on existing .env", () => {
    const scriptPath = path.join(ROOT, "install.sh");
    const sh = fs.readFileSync(scriptPath, "utf8");
    const ps1 = fs.readFileSync(path.join(ROOT, "install.ps1"), "utf8");

    // Static assertions: install.sh
    expect(sh).toContain('"$home_canon" == "$canon"/*');
    expect(sh).toContain("is_hcc_data_dir");
    expect(sh).toContain('"passphraseHash"');
    expect(sh).toContain("network-aux.json");
    expect(sh).toContain("topology-layout.json");
    expect(sh).toContain("bots-state.json");
    expect(sh).toContain("terminal-2fa.json");
    expect(sh).toContain("webpush-vapid.json");
    expect(sh).toContain("(ollamaUrl|demoMode)");
    expect(sh).not.toMatch(/for\s+marker\s+in\s+".hcc-managed-data"\s+"config\.json"/);
    expect(sh).toContain("Refusing to adopt pre-existing non-empty directory");
    expect(sh.indexOf("Refusing to adopt pre-existing non-empty directory")).toBeLessThan(
      sh.indexOf('run_cmd chmod 700 "$DATA_DIR"'),
    );
    expect(sh).toContain("^[[:space:]]*TRUST_PROXY=");
    expect(sh).toContain("TRUST_PROXY=true");
    expect(sh).toContain("[dry-run] append TRUST_PROXY=true");

    // Static assertions: install.ps1
    expect(ps1).toContain("@($env:USERPROFILE, $HOME)");
    expect(ps1).toContain("StartsWith($normWithSep, [System.StringComparison]::OrdinalIgnoreCase)");
    expect(ps1).toContain("Test-HccDataDir");
    expect(ps1).toContain('"passphraseHash"');
    expect(ps1).toContain("network-aux.json");
    expect(ps1).toContain("topology-layout.json");
    expect(ps1).toContain("bots-state.json");
    expect(ps1).toContain("terminal-2fa.json");
    expect(ps1).toContain("webpush-vapid.json");
    expect(ps1).toContain("(ollamaUrl|demoMode)");
    expect(ps1).not.toMatch(/@\("\.hcc-managed-data",\s*"config\.json",\s*"auth\.json"/);
    expect(ps1).toContain("Refusing to adopt pre-existing non-empty directory");
    expect(ps1.indexOf("Refusing to adopt pre-existing non-empty directory")).toBeLessThan(
      ps1.indexOf("Protect-HccAcl -PathValue $DataDir -IsDirectory"),
    );
    expect(ps1).toContain("AppendAllText($EnvFile");
    expect(ps1).toContain("TRUST_PROXY=true");
    expect(ps1).toContain("Append TRUST_PROXY=true to existing");
    expect(ps1).toContain("TrimStart([char]0xFEFF) -match '^\\s*TRUST_PROXY='");

    if (!HAS_BASH) {
      console.warn(
        "[installers-test] Skipping strict purge/DATA_DIR/TRUST_PROXY bash sub-checks: bash is not installed on PATH.",
      );
      return;
    }

    const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), "hcc-strict-safety-"));
    const tmpHome = path.join(tmpBase, "home");
    const tmpCwd = path.join(tmpBase, "cwd");
    const configOnlyDir = path.join(tmpBase, "config-only");
    const authOnlyDir = path.join(tmpBase, "auth-only");
    const managedDir = path.join(tmpBase, "managed-data");
    const legacyDir = path.join(tmpBase, "legacy-data");
    const ancestorDir = path.join(tmpBase, "ancestor-parent");
    const nestedHome = path.join(ancestorDir, "nested-home");
    const fakeInstall = path.join(tmpBase, "fake-install");
    const emptyDataDir = path.join(tmpBase, "empty-data");

    fs.mkdirSync(tmpHome, { recursive: true });
    fs.mkdirSync(tmpCwd, { recursive: true });
    fs.mkdirSync(configOnlyDir, { recursive: true });
    fs.mkdirSync(authOnlyDir, { recursive: true });
    fs.mkdirSync(managedDir, { recursive: true });
    fs.mkdirSync(legacyDir, { recursive: true });
    fs.mkdirSync(nestedHome, { recursive: true });
    fs.mkdirSync(path.join(fakeInstall, ".git"), { recursive: true });
    fs.mkdirSync(emptyDataDir, { recursive: true });

    fs.writeFileSync(path.join(configOnlyDir, "config.json"), '{"unrelated":true}\n');
    fs.writeFileSync(path.join(authOnlyDir, "auth.json"), '{"user":"demo"}\n');
    fs.writeFileSync(path.join(managedDir, ".hcc-managed-data"), "");
    fs.writeFileSync(path.join(managedDir, "dummy.json"), '{"ok":true}\n');
    fs.writeFileSync(path.join(legacyDir, "auth.json"), '{"passphraseHash":"abc123"}\n');
    fs.writeFileSync(path.join(legacyDir, "config.json"), '{"ollamaUrl":"http://127.0.0.1:11434"}\n');
    fs.writeFileSync(path.join(ancestorDir, ".hcc-managed-data"), "");

    const toBashPath = (p: string) => (process.platform === "win32" ? p.replace(/\\/g, "/") : p);
    const isolatedEnv = {
      ...process.env,
      HOME: toBashPath(tmpHome),
      XDG_RUNTIME_DIR: toBashPath(path.join(tmpHome, "no-xdg")),
    };

    try {
      // 1. config.json-only directory survives --purge untouched
      const configPurge = spawnSync("bash", [scriptPath, "--purge"], {
        cwd: tmpCwd,
        encoding: "utf8",
        env: { ...isolatedEnv, HCC_DATA_DIR: toBashPath(configOnlyDir) },
      });
      expect(configPurge.status).toBe(0);
      expect(configPurge.stdout).toContain("refusing to delete");
      expect(fs.existsSync(path.join(configOnlyDir, "config.json"))).toBe(true);

      // 2. auth.json without passphraseHash survives --purge untouched
      const authPurge = spawnSync("bash", [scriptPath, "--purge"], {
        cwd: tmpCwd,
        encoding: "utf8",
        env: { ...isolatedEnv, HCC_DATA_DIR: toBashPath(authOnlyDir) },
      });
      expect(authPurge.status).toBe(0);
      expect(authPurge.stdout).toContain("refusing to delete");
      expect(fs.existsSync(path.join(authOnlyDir, "auth.json"))).toBe(true);

      // 3. .hcc-managed-data directory IS removed by --purge
      const managedPurge = spawnSync("bash", [scriptPath, "--purge"], {
        cwd: tmpCwd,
        encoding: "utf8",
        env: { ...isolatedEnv, HCC_DATA_DIR: toBashPath(managedDir) },
      });
      expect(managedPurge.status).toBe(0);
      expect(fs.existsSync(managedDir)).toBe(false);

      // 4. Verified legacy HCC data dir IS removed by --purge
      const legacyPurge = spawnSync("bash", [scriptPath, "--purge"], {
        cwd: tmpCwd,
        encoding: "utf8",
        env: { ...isolatedEnv, HCC_DATA_DIR: toBashPath(legacyDir) },
      });
      expect(legacyPurge.status).toBe(0);
      expect(fs.existsSync(legacyDir)).toBe(false);

      // 5. Strict ancestor of HOME survives --purge even if marker file exists
      const ancestorPurge = spawnSync("bash", [scriptPath, "--purge"], {
        cwd: tmpCwd,
        encoding: "utf8",
        env: {
          ...isolatedEnv,
          HOME: toBashPath(nestedHome),
          HCC_DATA_DIR: toBashPath(ancestorDir),
        },
      });
      expect(ancestorPurge.status).toBe(0);
      expect(ancestorPurge.stdout).toContain("refusing to delete");
      expect(fs.existsSync(path.join(ancestorDir, ".hcc-managed-data"))).toBe(true);

      // 6. Install refuses to adopt/mark/chmod a pre-existing non-empty unrelated DATA_DIR
      const adoptRes = spawnSync("bash", [scriptPath, "--update", "--dry-run"], {
        cwd: tmpCwd,
        encoding: "utf8",
        env: {
          ...isolatedEnv,
          HCC_INSTALL_DIR: toBashPath(fakeInstall),
          HCC_DATA_DIR: toBashPath(configOnlyDir),
        },
      });
      expect(adoptRes.status).not.toBe(0);
      expect(adoptRes.stderr).toContain("Refusing to adopt pre-existing non-empty directory");
      expect(adoptRes.stdout).not.toContain("chmod 700");
      expect(fs.existsSync(path.join(configOnlyDir, ".hcc-managed-data"))).toBe(false);

      // 7. Existing .env without TRUST_PROXY= appends TRUST_PROXY=true when Serve is enabled
      fs.writeFileSync(path.join(fakeInstall, ".env"), "HOSTNAME=127.0.0.1\nPORT=3847\n");
      const envAppendRes = spawnSync("bash", [scriptPath, "--update", "--dry-run"], {
        cwd: tmpCwd,
        encoding: "utf8",
        env: {
          ...isolatedEnv,
          HCC_INSTALL_DIR: toBashPath(fakeInstall),
          HCC_DATA_DIR: toBashPath(emptyDataDir),
        },
      });
      expect(envAppendRes.status).toBe(0);
      expect(envAppendRes.stdout).toContain("[dry-run] append TRUST_PROXY=true to");

      // 8. Existing .env without TRUST_PROXY= does NOT append when --no-serve is set
      const envNoServeRes = spawnSync("bash", [scriptPath, "--update", "--no-serve", "--dry-run"], {
        cwd: tmpCwd,
        encoding: "utf8",
        env: {
          ...isolatedEnv,
          HCC_INSTALL_DIR: toBashPath(fakeInstall),
          HCC_DATA_DIR: toBashPath(emptyDataDir),
        },
      });
      expect(envNoServeRes.status).toBe(0);
      expect(envNoServeRes.stdout).not.toContain("append TRUST_PROXY=true");

      // 9. Existing .env with explicit TRUST_PROXY=false is NEVER overridden
      fs.writeFileSync(path.join(fakeInstall, ".env"), "HOSTNAME=127.0.0.1\nTRUST_PROXY=false\n");
      const envExplicitFalseRes = spawnSync("bash", [scriptPath, "--update", "--dry-run"], {
        cwd: tmpCwd,
        encoding: "utf8",
        env: {
          ...isolatedEnv,
          HCC_INSTALL_DIR: toBashPath(fakeInstall),
          HCC_DATA_DIR: toBashPath(emptyDataDir),
        },
      });
      expect(envExplicitFalseRes.status).toBe(0);
      expect(envExplicitFalseRes.stdout).not.toContain("append TRUST_PROXY=true");
    } finally {
      fs.rmSync(tmpBase, { recursive: true, force: true });
    }
  });

  it("adopts legacy installs on update while keeping purge strict and refusing unrelated custom dirs", () => {
    const scriptPath = path.join(ROOT, "install.sh");
    const sh = fs.readFileSync(scriptPath, "utf8");
    const ps1 = fs.readFileSync(path.join(ROOT, "install.ps1"), "utf8");

    const stateFiles = [
      "bots-state.json",
      "topology-layout.json",
      "network-aux.json",
      "speedtests.json",
      "terminal-2fa.json",
      "terminal.disabled",
      "terminal-audit.jsonl",
      "webpush-vapid.json",
      "webpush-subs.json",
    ];
    const strongConfigKeys = [
      "ollamaUrl",
      "forceDemoBots",
      "lanDevices",
      "deviceLabels",
      "workspaceChatUrl",
      "workspaceDocsUrl",
      "assistantLaunchUrl",
      "tailscaleTailnet",
    ];

    // Static assertions: install.sh keeps strict purge and uses broader adoption only on install/update
    const shPurgeFn = sh.slice(sh.indexOf("is_safe_data_purge_target()"), sh.indexOf("read_env_data_dir()"));
    expect(shPurgeFn).toContain("is_hcc_data_dir");
    expect(shPurgeFn).not.toContain("is_adoptable_hcc_data_dir");
    expect(sh).toContain("is_adoptable_hcc_data_dir");
    expect(sh).toContain('! is_adoptable_hcc_data_dir "$DATA_DIR"');
    expect(sh).toContain("EXISTING_INSTALL");
    expect(sh).toContain("read_env_data_dir");
    expect(sh).toContain("has_hcc_config_evidence");
    expect(sh).toContain("has_hcc_auth_evidence");
    expect(sh).toContain("is_forbidden_adoption_target");
    for (const file of stateFiles) {
      expect(sh).toContain(`"${file}"`);
    }
    expect(sh).toContain(".bak");
    for (const key of [...strongConfigKeys, "demoMode", "webhookUrl", "sessionSecret", "ingestToken"]) {
      expect(sh).toContain(key);
    }

    // Static assertions: install.ps1 has matching adoption logic and keeps strict purge
    const psPurgeFn = ps1.slice(ps1.indexOf("function Test-SafeDataPurgeTarget"), ps1.indexOf("function Get-EnvDataDir"));
    expect(psPurgeFn).toContain("Test-HccDataDir");
    expect(psPurgeFn).not.toContain("Test-AdoptableHccDataDir");
    expect(ps1).toContain("Test-AdoptableHccDataDir");
    expect(ps1).toContain("-not (Test-AdoptableHccDataDir $DataDir)");
    expect(ps1).toContain("$ExistingInstall");
    expect(ps1).toContain("Get-EnvDataDir");
    expect(ps1).toContain("Test-HccConfigEvidence");
    expect(ps1).toContain("Test-HccAuthEvidence");
    expect(ps1).toContain("Test-ForbiddenAdoptionTarget");
    expect(ps1).toContain("TrimStart([char]0xFEFF)");
    expect(ps1).toContain("export\\s+");
    expect(ps1).toContain("IsPathRooted");
    expect(ps1).toContain(".bak");
    for (const file of stateFiles) {
      expect(ps1).toContain(`"${file}"`);
    }
    for (const key of [...strongConfigKeys, "demoMode", "webhookUrl", "sessionSecret", "ingestToken"]) {
      expect(ps1).toContain(key);
    }

    if (!HAS_BASH) {
      console.warn(
        "[installers-test] Skipping legacy adoption bash sub-checks: bash is not installed on PATH.",
      );
      return;
    }

    const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), "hcc-legacy-adopt-"));
    const tmpHome = path.join(tmpBase, "home");
    const tmpCwd = path.join(tmpBase, "cwd");
    const stubDir = path.join(tmpBase, "stubs");
    fs.mkdirSync(tmpHome, { recursive: true });
    fs.mkdirSync(tmpCwd, { recursive: true });
    fs.mkdirSync(stubDir, { recursive: true });

    const writeStub = (name: string, body: string) => {
      const p = path.join(stubDir, name);
      fs.writeFileSync(p, `#!/usr/bin/env bash\n${body}\n`, { encoding: "utf8", mode: 0o755 });
      try {
        fs.chmodSync(p, 0o755);
      } catch {
        // Windows NTFS ignores POSIX mode bits; Git Bash executes scripts with shebang.
      }
    };

    writeStub("git", "exit 0");
    writeStub(
      "node",
      'if [[ "${1:-}" == "-p" ]]; then echo "20"; elif [[ "${1:-}" == "-e" ]]; then echo "0123456789abcdef0123456789abcdef"; fi\nexit 0',
    );
    writeStub(
      "npm",
      [
        'target=""',
        'prev=""',
        'for arg in "$@"; do',
        '  if [[ "$prev" == "--prefix" ]]; then target="$arg"; fi',
        '  prev="$arg"',
        "done",
        'if [[ -n "$target" ]]; then',
        '  for arg in "$@"; do',
        '    if [[ "$arg" == "build" ]]; then',
        '      mkdir -p "$target/.next/static" "$target/.next/standalone/.next" "$target/public"',
        "    fi",
        "  done",
        "fi",
        "exit 0",
      ].join("\n"),
    );
    writeStub(
      "systemctl",
      'if [[ "${1:-}" == "--user" && "${2:-}" == "show-environment" ]]; then exit 1; fi\nexit 0',
    );
    writeStub("tailscale", "exit 0");
    writeStub("launchctl", "exit 0");

    const toBashPath = (p: string) => (process.platform === "win32" ? p.replace(/\\/g, "/") : p);
    const makeEnv = (overrides: Record<string, string | undefined> = {}) => {
      const env: NodeJS.ProcessEnv = { ...process.env };
      const existingPath = env.PATH ?? env.Path ?? "";
      delete env.PATH;
      delete env.Path;
      delete env.HCC_DATA_DIR;
      delete env.HCC_INSTALL_DIR;
      env.HOME = toBashPath(tmpHome);
      env.XDG_RUNTIME_DIR = toBashPath(path.join(tmpHome, "no-xdg"));
      env.PATH = `${stubDir}${path.delimiter}${existingPath}`;
      for (const [k, v] of Object.entries(overrides)) {
        if (v === undefined) {
          delete env[k];
        } else {
          env[k] = v;
        }
      }
      return env;
    };

    const makeFakeInstall = (name: string) => {
      const dir = path.join(tmpBase, name);
      fs.mkdirSync(path.join(dir, ".git"), { recursive: true });
      return dir;
    };

    try {
      // 1. Before adoption, legacy custom dir with only app config.json survives --purge (purge stays strict)
      const purgeLegacyConfigDir = path.join(tmpBase, "purge-legacy-config");
      fs.mkdirSync(purgeLegacyConfigDir, { recursive: true });
      fs.writeFileSync(
        path.join(purgeLegacyConfigDir, "config.json"),
        '{"demoMode":true,"ollamaUrl":"auto"}\n',
      );
      const purgeRes = spawnSync("bash", [scriptPath, "--purge"], {
        cwd: tmpCwd,
        encoding: "utf8",
        env: makeEnv({ HCC_DATA_DIR: toBashPath(purgeLegacyConfigDir) }),
      });
      expect(purgeRes.status).toBe(0);
      expect(purgeRes.stdout).toContain("refusing to delete");
      expect(fs.existsSync(path.join(purgeLegacyConfigDir, "config.json"))).toBe(true);

      // 2. Updating a legacy custom dir containing ONLY config.json with app-specific keys succeeds & writes marker
      const installCfg = makeFakeInstall("install-cfg");
      const legacyConfigDir = path.join(tmpBase, "legacy-config-only");
      fs.mkdirSync(legacyConfigDir, { recursive: true });
      fs.writeFileSync(
        path.join(legacyConfigDir, "config.json"),
        '{"demoMode":true,"ollamaUrl":"auto"}\n',
      );
      const cfgUpdate = spawnSync("bash", [scriptPath, "--update", "--no-serve"], {
        cwd: tmpCwd,
        encoding: "utf8",
        env: makeEnv({
          HCC_INSTALL_DIR: toBashPath(installCfg),
          HCC_DATA_DIR: toBashPath(legacyConfigDir),
        }),
      });
      expect(cfgUpdate.status).toBe(0);
      expect(fs.existsSync(path.join(legacyConfigDir, ".hcc-managed-data"))).toBe(true);

      // 3. config.json with ONLY demoMode (no other app key) is refused
      const installDemoOnly = makeFakeInstall("install-demo-only");
      const demoOnlyDir = path.join(tmpBase, "demo-only");
      fs.mkdirSync(demoOnlyDir, { recursive: true });
      fs.writeFileSync(path.join(demoOnlyDir, "config.json"), '{"demoMode":true}\n');
      const demoOnlyRes = spawnSync("bash", [scriptPath, "--update", "--no-serve"], {
        cwd: tmpCwd,
        encoding: "utf8",
        env: makeEnv({
          HCC_INSTALL_DIR: toBashPath(installDemoOnly),
          HCC_DATA_DIR: toBashPath(demoOnlyDir),
        }),
      });
      expect(demoOnlyRes.status).not.toBe(0);
      expect(demoOnlyRes.stderr).toContain("Refusing to adopt pre-existing non-empty directory");
      expect(fs.existsSync(path.join(demoOnlyDir, ".hcc-managed-data"))).toBe(false);

      // 4. Updating a legacy custom dir containing ONLY demoMode + webhookUrl succeeds
      const installDemoWebhook = makeFakeInstall("install-demo-webhook");
      const demoWebhookDir = path.join(tmpBase, "demo-webhook");
      fs.mkdirSync(demoWebhookDir, { recursive: true });
      fs.writeFileSync(
        path.join(demoWebhookDir, "config.json"),
        '{"demoMode":true,"webhookUrl":"https://example.invalid/hook"}\n',
      );
      const demoWebhookRes = spawnSync("bash", [scriptPath, "--update", "--no-serve"], {
        cwd: tmpCwd,
        encoding: "utf8",
        env: makeEnv({
          HCC_INSTALL_DIR: toBashPath(installDemoWebhook),
          HCC_DATA_DIR: toBashPath(demoWebhookDir),
        }),
      });
      expect(demoWebhookRes.status).toBe(0);
      expect(fs.existsSync(path.join(demoWebhookDir, ".hcc-managed-data"))).toBe(true);

      // 5. Updating a legacy custom dir containing ONLY one app state file (bots-state.json) succeeds & writes marker
      const installBots = makeFakeInstall("install-bots");
      const botsOnlyDir = path.join(tmpBase, "bots-only");
      fs.mkdirSync(botsOnlyDir, { recursive: true });
      fs.writeFileSync(path.join(botsOnlyDir, "bots-state.json"), "{}\n");
      const botsUpdate = spawnSync("bash", [scriptPath, "--update", "--no-serve"], {
        cwd: tmpCwd,
        encoding: "utf8",
        env: makeEnv({
          HCC_INSTALL_DIR: toBashPath(installBots),
          HCC_DATA_DIR: toBashPath(botsOnlyDir),
        }),
      });
      expect(botsUpdate.status).toBe(0);
      expect(fs.existsSync(path.join(botsOnlyDir, ".hcc-managed-data"))).toBe(true);

      // 6. Updating a legacy custom dir containing ONLY a .bak state file succeeds & writes marker
      const installBak = makeFakeInstall("install-bak");
      const bakOnlyDir = path.join(tmpBase, "bak-only");
      fs.mkdirSync(bakOnlyDir, { recursive: true });
      fs.writeFileSync(path.join(bakOnlyDir, "bots-state.json.bak"), "{}\n");
      const bakUpdate = spawnSync("bash", [scriptPath, "--update", "--no-serve"], {
        cwd: tmpCwd,
        encoding: "utf8",
        env: makeEnv({
          HCC_INSTALL_DIR: toBashPath(installBak),
          HCC_DATA_DIR: toBashPath(bakOnlyDir),
        }),
      });
      expect(bakUpdate.status).toBe(0);
      expect(fs.existsSync(path.join(bakOnlyDir, ".hcc-managed-data"))).toBe(true);

      // 7. auth.json with sessionSecret and ingestToken (no passphraseHash) succeeds & writes marker
      const installAuth = makeFakeInstall("install-auth");
      const authAppDir = path.join(tmpBase, "auth-app");
      fs.mkdirSync(authAppDir, { recursive: true });
      fs.writeFileSync(
        path.join(authAppDir, "auth.json"),
        '{"version":1,"sessionSecret":"sec","ingestToken":"tok"}\n',
      );
      const authUpdate = spawnSync("bash", [scriptPath, "--update", "--no-serve"], {
        cwd: tmpCwd,
        encoding: "utf8",
        env: makeEnv({
          HCC_INSTALL_DIR: toBashPath(installAuth),
          HCC_DATA_DIR: toBashPath(authAppDir),
        }),
      });
      expect(authUpdate.status).toBe(0);
      expect(fs.existsSync(path.join(authAppDir, ".hcc-managed-data"))).toBe(true);

      // 8. Generic/incomplete auth.json is still refused
      const installAuthPartial = makeFakeInstall("install-auth-partial");
      const authPartialDir = path.join(tmpBase, "auth-partial");
      fs.mkdirSync(authPartialDir, { recursive: true });
      fs.writeFileSync(path.join(authPartialDir, "auth.json"), '{"sessionSecret":"only-one"}\n');
      const authPartialRes = spawnSync("bash", [scriptPath, "--update", "--no-serve"], {
        cwd: tmpCwd,
        encoding: "utf8",
        env: makeEnv({
          HCC_INSTALL_DIR: toBashPath(installAuthPartial),
          HCC_DATA_DIR: toBashPath(authPartialDir),
        }),
      });
      expect(authPartialRes.status).not.toBe(0);
      expect(authPartialRes.stderr).toContain("Refusing to adopt pre-existing non-empty directory");
      expect(fs.existsSync(path.join(authPartialDir, ".hcc-managed-data"))).toBe(false);

      // 9. Existing install updating its default data dir with only a generic file succeeds & writes marker
      const installDefault = makeFakeInstall("install-default");
      const defaultDataDir = path.join(installDefault, "data");
      fs.mkdirSync(defaultDataDir, { recursive: true });
      fs.writeFileSync(path.join(defaultDataDir, "notes.txt"), "generic\n");
      const defaultUpdate = spawnSync("bash", [scriptPath, "--update", "--no-serve"], {
        cwd: tmpCwd,
        encoding: "utf8",
        env: makeEnv({ HCC_INSTALL_DIR: toBashPath(installDefault) }),
      });
      expect(defaultUpdate.status).toBe(0);
      expect(fs.existsSync(path.join(defaultDataDir, ".hcc-managed-data"))).toBe(true);

      // 10. Existing .env naming a custom DATA_DIR (no HCC_DATA_DIR): parses BOM/comments/export/quotes/CR, uses last assignment, writes marker
      const installEnvCustom = makeFakeInstall("install-env-custom");
      const envCustomData = path.join(tmpBase, "env-custom-data");
      fs.mkdirSync(envCustomData, { recursive: true });
      fs.writeFileSync(path.join(envCustomData, "generic.txt"), "existing\n");
      const ignoredData = path.join(tmpBase, "ignored-env-data");
      fs.mkdirSync(ignoredData, { recursive: true });
      fs.writeFileSync(path.join(ignoredData, "generic.txt"), "ignored\n");
      fs.writeFileSync(
        path.join(installEnvCustom, ".env"),
        [
          `\uFEFF# DATA_DIR="${toBashPath(ignoredData)}"`,
          `DATA_DIR='${toBashPath(ignoredData)}'`,
          `  export DATA_DIR="${toBashPath(envCustomData)}"`,
          "PORT=3847",
        ].join("\r\n"),
      );
      const envCustomUpdate = spawnSync("bash", [scriptPath, "--update", "--no-serve"], {
        cwd: tmpCwd,
        encoding: "utf8",
        env: makeEnv({ HCC_INSTALL_DIR: toBashPath(installEnvCustom) }),
      });
      expect(envCustomUpdate.status).toBe(0);
      expect(fs.existsSync(path.join(envCustomData, ".hcc-managed-data"))).toBe(true);
      expect(fs.existsSync(path.join(ignoredData, ".hcc-managed-data"))).toBe(false);

      // 11. Existing .env naming relative DATA_DIR resolves against install dir
      const installEnvRel = makeFakeInstall("install-env-rel");
      const relCustomData = path.join(installEnvRel, "custom-rel-data");
      fs.mkdirSync(relCustomData, { recursive: true });
      fs.writeFileSync(path.join(relCustomData, "generic.txt"), "relative\n");
      fs.writeFileSync(path.join(installEnvRel, ".env"), "DATA_DIR=./custom-rel-data\n");
      const envRelUpdate = spawnSync("bash", [scriptPath, "--update", "--no-serve"], {
        cwd: tmpCwd,
        encoding: "utf8",
        env: makeEnv({ HCC_INSTALL_DIR: toBashPath(installEnvRel) }),
      });
      expect(envRelUpdate.status).toBe(0);
      expect(fs.existsSync(path.join(relCustomData, ".hcc-managed-data"))).toBe(true);

      // 12. Existing .env naming custom DATA_DIR + explicit HCC_DATA_DIR pointing to unrelated generic dir -> refused
      const unrelatedGenericDir = path.join(tmpBase, "unrelated-generic");
      fs.mkdirSync(unrelatedGenericDir, { recursive: true });
      fs.writeFileSync(path.join(unrelatedGenericDir, "config.json"), '{"unrelated":true}\n');
      const explicitOtherRes = spawnSync("bash", [scriptPath, "--update", "--no-serve"], {
        cwd: tmpCwd,
        encoding: "utf8",
        env: makeEnv({
          HCC_INSTALL_DIR: toBashPath(installEnvCustom),
          HCC_DATA_DIR: toBashPath(unrelatedGenericDir),
        }),
      });
      expect(explicitOtherRes.status).not.toBe(0);
      expect(explicitOtherRes.stderr).toContain("Refusing to adopt pre-existing non-empty directory");
      expect(fs.existsSync(path.join(unrelatedGenericDir, ".hcc-managed-data"))).toBe(false);

      // 13. Fresh install (not existing) with generic file in default data dir is refused
      const freshInstall = path.join(tmpBase, "fresh-install");
      fs.mkdirSync(path.join(freshInstall, "data"), { recursive: true });
      fs.writeFileSync(path.join(freshInstall, "data", "notes.txt"), "do not adopt\n");
      const freshRes = spawnSync("bash", [scriptPath, "--no-serve"], {
        cwd: tmpCwd,
        encoding: "utf8",
        env: makeEnv({ HCC_INSTALL_DIR: toBashPath(freshInstall) }),
      });
      expect(freshRes.status).not.toBe(0);
      expect(freshRes.stderr).toContain("Refusing to adopt pre-existing non-empty directory");
      expect(fs.existsSync(path.join(freshInstall, "data", ".hcc-managed-data"))).toBe(false);
    } finally {
      fs.rmSync(tmpBase, { recursive: true, force: true });
    }
  });

  it("flags personal emails, real tailnets, real CGNAT IPs, Slack URLs, and SSH keys", () => {
    const emailSample = ["Contact user", "@", "gmail", ".com for help"].join("");
    const tailnetSample = ["https://myhost.", "tail", "ab12cd", ".ts.net"].join("");
    const cgnatSample = ["peer ip ", "100", ".88.12.34"].join("");
    const slackSample = ["https://team123.", "slack", ".com/archives/", "C0", "ABC123456"].join("");
    const sshSample = ["AAAA", "C3NzaC1lZDI1NTE5AAAAIExamplePublicKeyData123456"].join("");

    expect(scanText(emailSample, "sample.md").length).toBeGreaterThan(0);
    expect(scanText(tailnetSample, "sample.md").length).toBeGreaterThan(0);
    expect(scanText(cgnatSample, "sample.md").length).toBeGreaterThan(0);
    expect(scanText(slackSample, "sample.md").length).toBeGreaterThan(0);
    expect(scanText(sshSample, "sample.md").length).toBeGreaterThan(0);

    // Clean fictional demo text passes with zero findings
    expect(
      scanText("Connected to aurora-lab.example.ts.net at 100.64.10.10 with bot Meridian.", "sample.md"),
    ).toHaveLength(0);
  });
});
