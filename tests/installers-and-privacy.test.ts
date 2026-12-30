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
