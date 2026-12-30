import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function readRepoFile(relativePath: string): string {
  return fs.readFileSync(path.join(repoRoot, relativePath), "utf8");
}

function getComposeSection(content: string, sectionKey: string): string {
  const lines = content.split(/\r?\n/);
  const startIndex = lines.findIndex((line) => new RegExp(`^\\s*${sectionKey}:\\s*$`).test(line));
  if (startIndex === -1) {
    return "";
  }
  const baseIndent = lines[startIndex].match(/^\s*/)?.[0].length ?? 0;
  const sectionLines: string[] = [];
  for (let i = startIndex + 1; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.trim() === "") {
      continue;
    }
    const indent = line.match(/^\s*/)?.[0].length ?? 0;
    if (indent <= baseIndent) {
      break;
    }
    sectionLines.push(line);
  }
  return sectionLines.join("\n");
}

describe("Docker configuration security", () => {
  it("excludes secrets and local artifacts in .dockerignore", () => {
    const dockerignorePath = path.join(repoRoot, ".dockerignore");
    expect(fs.existsSync(dockerignorePath)).toBe(true);

    const lines = readRepoFile(".dockerignore")
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0 && !line.startsWith("#"));

    for (const requiredEntry of [
      ".env",
      ".env.*",
      "!.env.example",
      ".git",
      "data",
      "node_modules",
      ".next",
      "coverage",
      "*.log",
      "tests",
      "docs/screenshots",
    ]) {
      expect(lines).toContain(requiredEntry);
    }

    expect(lines.indexOf(".env.*")).toBeLessThan(lines.indexOf("!.env.example"));
  });

  it("strips .env files from .next/standalone during the Dockerfile builder stage", () => {
    const dockerfile = readRepoFile("Dockerfile");
    const runnerStageStart = dockerfile.search(/^FROM\s+.*\s+AS\s+runner\b/m);
    expect(runnerStageStart).toBeGreaterThan(-1);

    const builderStage = dockerfile.slice(0, runnerStageStart);
    const buildIndex = builderStage.indexOf("npm run build");
    const rmStandaloneEnvIndex = builderStage.indexOf(
      "rm -f /app/.next/standalone/.env /app/.next/standalone/.env.*",
    );

    expect(buildIndex).toBeGreaterThan(-1);
    expect(rmStandaloneEnvIndex).toBeGreaterThan(buildIndex);
  });

  it("loads .env via env_file and only pins container defaults in docker-compose.yml", () => {
    const compose = readRepoFile("docker-compose.yml");
    const envFileSection = getComposeSection(compose, "env_file");
    const environmentSection = getComposeSection(compose, "environment");

    expect(envFileSection).toMatch(/^\s*-\s*path:\s*\.env\s*$/m);
    expect(envFileSection).toMatch(/^\s*required:\s*false\s*$/m);

    expect(environmentSection).toMatch(/^\s*-\s*DATA_DIR=\/data\s*$/m);
    expect(environmentSection).toMatch(/^\s*-\s*HOSTNAME=0\.0\.0\.0\s*$/m);
    expect(environmentSection).toMatch(/^\s*-\s*PORT=3847\s*$/m);

    expect(environmentSection).not.toMatch(/\$\{[^}]*\}/);
    for (const envKey of [
      "COMMAND_CENTER_PASSPHRASE",
      "COMMAND_CENTER_SESSION_SECRET",
      "COMMAND_CENTER_INGEST_TOKEN",
      "TAILSCALE_API_KEY",
      "TAILSCALE_TAILNET",
      "TAILSCALE_OAUTH_CLIENT_ID",
      "TAILSCALE_OAUTH_CLIENT_SECRET",
      "TRUST_PROXY",
      "DEMO_MODE",
      "TERMINAL_ENABLED",
      "OLLAMA_URL",
    ]) {
      expect(environmentSection).not.toMatch(new RegExp(`\\b${envKey}=`));
    }
  });

  it("documents TRUST_PROXY=false in .env.example", () => {
    const envExample = readRepoFile(".env.example");
    expect(envExample).toMatch(/^TRUST_PROXY=false$/m);
  });
});
