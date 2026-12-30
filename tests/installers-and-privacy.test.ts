import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { scanText } from "../scripts/privacy-scan.mjs";

const ROOT = process.cwd();

describe("Cross-platform installers & privacy scanner", () => {
  it("validates install.sh syntax, dry-run execution, and safety constraints", () => {
    execFileSync("bash", ["-n", path.join(ROOT, "install.sh")]);
    execFileSync("bash", ["-n", path.join(ROOT, "scripts/push-bots-example.sh")]);

    const dryRunOut = execFileSync(
      "bash",
      [path.join(ROOT, "install.sh"), "--dry-run", "--demo", "--no-serve"],
      { encoding: "utf8" },
    );
    expect(dryRunOut).toContain("[dry-run]");
    expect(dryRunOut).toContain("DEMO_MODE=1");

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
