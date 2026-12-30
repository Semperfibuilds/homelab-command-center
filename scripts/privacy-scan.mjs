#!/usr/bin/env node
// SPDX-License-Identifier: MIT
import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const SALT = "hcc-privacy-v1:";

// Salted SHA-256 prefixes (24 hex chars) of private owner names, emails, hostnames,
// IPs, Slack IDs, and real bot names/slugs from upstream private repos and reference screenshots.
// Stored as hashes so no private identifier ever appears in plaintext inside the public repository.
export const BLOCKED_TERM_HASHES = new Set([
  "0bbca9490632ed9ef57c9a35",
  "0ddb9b939ad9c3938b489e46",
  "0fb9aa4de869e5b7ab6c15ad",
  "119a38baa801ec347ea7faf6",
  "207cd0aa36ccd4be98194552",
  "20d95650324e94ff84ff729c",
  "21dd86efd41e413399b89ac9",
  "274257a07b391d17fdcde70f",
  "27a70ab015ac96b652a4e0cf",
  "2a434d50aaefa593d51dd652",
  "2b3f947a556755399bbb029d",
  "2b807f817cba9d097c0af18b",
  "2fb897409d9303b6b98c904d",
  "306207de28e5260fba39c00d",
  "31c107ab6cc92d22e2ab9318",
  "33a7fd0671a5d719dadc0bc9",
  "34b13a04dd532c0fe4ea79c7",
  "36211c703c64e935923e92f3",
  "36f2608f4429f143fad17592",
  "397408cb2cf21f153214163b",
  "3d34092d44942a8e12d59d10",
  "3fa04d730c5bf47393f1d804",
  "42c0aa05d09de2a5dfb18f61",
  "432570ac00960776523c3d79",
  "5a89947fca99bf14712fac00",
  "5c28f5dbfab4a7bbbbb08f79",
  "65427998ffe8b6b942ad50fc",
  "65dcb0d410c2171023998452",
  "6fa23e2aaec77390f186d650",
  "7671552ec4bfb4b39c401bb2",
  "76a69f620190d2469759d8a5",
  "7754f36dd0c78b019c4e8c26",
  "793036cd45ccd06dbdeea1c3",
  "7bc55c04c48123d155680492",
  "7f03d16acc1bf44a588044ce",
  "81beaecc295d570ca63ebe26",
  "828bc6ff81471b20d87b34ed",
  "84f1d3b6680d304a3f5b97d4",
  "84f64955c8b7f8472ac47d98",
  "89af5c8ae7b54b4a9535ca2f",
  "8b36fe0cf2ee0e45b1c7a8fe",
  "8f6d364125d6202473a28b45",
  "918402517df524871b4836d9",
  "93ee87aec0a1c2a3a9b365af",
  "97b94ce133e34b7a9766dc01",
  "98d928e46d6b9c42113623c3",
  "99151606454d8659eb33e228",
  "9ba85f7f3f62d8e315d6b628",
  "9ee1129d9c0501880722913f",
  "a277bbba9dfd3a0f0c378958",
  "a6e6b5df1f6fa2553c44ec2b",
  "a77dbeb613c4b0a526aa4330",
  "aa7e800ef4034365f34b57e5",
  "adf90baad912988dd56df94e",
  "b6c78b3fed20da1ba7e6bf21",
  "b764dd73194ef1a20ecb7de2",
  "b7b02e08ac2c819a960bb333",
  "bb94fb2243f2ac58e1d28e6b",
  "bc70b941f743f34b6622a0e5",
  "c11d0583aa51a18fb3f8952b",
  "c6ed6dbf28806740cdfa1465",
  "cefb436faac8dbaa2ae7074b",
  "cf07edde45af0aa9aa4f54f8",
  "d0355e280af9fa43561f6769",
  "d05b1a2a74819d3414da3743",
  "d2e3202cee8f8bb62580eb96",
  "d5b2eba2de2d34a18eb91536",
  "d9e1d735b1bf17056df6d420",
  "da5042cf7cf298032082fdbe",
  "dd70bd268a13495a30510d91",
  "e03e13dd471a33257855b0c3",
  "e48960f0955e5b51a36be4ca",
  "e4da19765f54ee2e13620af0",
  "e52f8a494fbab242bff905a0",
  "e78280846fd255d35fd299fa",
  "e95c79d5251b200549cd1a84",
  "ebaeda558ab4fa7cbb585e11",
  "edcc29ea7c25f59a1c41bcb4",
  "f8b80a6773f1e04021d67dd8",
  "f9781e2b1cb2e333a3fafa6c",
  "fd82739361d4fceea0941a00",
]);

export function hashTerm(term) {
  return crypto
    .createHash("sha256")
    .update(SALT + term.toLowerCase())
    .digest("hex")
    .slice(0, 24);
}

const REGEX_RULES = [
  {
    name: "real-tailscale-domain",
    pattern: /\btail[0-9a-f]{5,}\.ts\.net\b/gi,
  },
  {
    name: "tailscale-ipv6",
    pattern: /\bfd7a:115c:a1e0::[0-9a-f:]+\b/gi,
  },
  {
    name: "real-tailscale-cgnat-ip",
    pattern: /\b100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d{1,3}\.\d{1,3}\b/g,
    allowMatch: (match, relPath) =>
      match.startsWith("100.64.10.") ||
      (relPath === "src/lib/ssrf.ts" && match === "100.64.0.0") ||
      (relPath.startsWith("tests/") && match.startsWith("100.64.0.")),
  },
  {
    name: "personal-email",
    pattern: /\b[a-zA-Z0-9._%+-]+@(?:gmail|yahoo|outlook|hotmail|icloud|protonmail)\.com\b/gi,
  },
  {
    name: "ssh-public-key",
    pattern: /\bAAAAC3NzaC1lZDI1NTE5[A-Za-z0-9+/=]{16,}\b/g,
  },
  {
    name: "slack-workspace-url",
    pattern: /\b[a-z0-9-]+\.slack\.com\b/gi,
  },
  {
    name: "slack-channel-id",
    pattern: /\bC0[A-Z0-9]{8,}\b/g,
  },
  {
    name: "tailscale-secret-key",
    pattern: /\btskey-(?:auth|api|client)-[A-Za-z0-9_-]{8,}\b/g,
  },
  {
    name: "github-pat",
    pattern: /\bgh[pousr]_[A-Za-z0-9]{20,}\b/g,
  },
  {
    name: "private-lan-ip",
    pattern: /\b192\.168\.\d{1,3}\.\d{1,3}\b/g,
    allowMatch: (_match, relPath) =>
      relPath === "src/lib/ssrf.ts" || relPath.startsWith("tests/"),
  },
];

const SKIP_DIRS = new Set([
  ".git",
  ".next",
  "node_modules",
  "data",
  "coverage",
  "dist",
]);

const SKIP_EXTS = new Set([
  ".glb",
  ".hdr",
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  ".ico",
  ".ttf",
  ".woff",
  ".woff2",
  ".mp4",
  ".pdf",
  ".zip",
  ".lock",
]);

export function scanText(text, relPath) {
  const findings = [];

  // 1. Regex rules
  for (const rule of REGEX_RULES) {
    const matches = text.match(rule.pattern);
    if (!matches) continue;
    for (const match of matches) {
      if (rule.allowMatch && rule.allowMatch(match, relPath)) continue;
      findings.push({
        file: relPath,
        rule: rule.name,
        detail: `Matched ${rule.name} (${match.slice(0, 12)}…)`,
      });
    }
  }

  // 2. Hashed token & n-gram checks (1..6 tokens, including hyphenated/camelCase pieces)
  const rawTokens = text
    .split(/[^A-Za-z0-9@._+&-]+/)
    .map((t) => t.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9+]+$/g, ""))
    .filter(Boolean);

  for (let i = 0; i < rawTokens.length; i += 1) {
    const single = rawTokens[i].toLowerCase();
    if (BLOCKED_TERM_HASHES.has(hashTerm(single))) {
      findings.push({
        file: relPath,
        rule: "blocked-identifier",
        detail: `Matched blocked private term hash at token #${i}`,
      });
    }
    // Check camelCase / underscore sub-parts too
    const subParts = rawTokens[i]
      .replace(/([a-z])([A-Z])/g, "$1 $2")
      .split(/[_\s]+/)
      .filter(Boolean);
    if (subParts.length > 1) {
      for (const sp of subParts) {
        if (BLOCKED_TERM_HASHES.has(hashTerm(sp.toLowerCase()))) {
          findings.push({
            file: relPath,
            rule: "blocked-sub-identifier",
            detail: `Matched blocked private sub-term hash at token #${i}`,
          });
        }
      }
    }

    // Multi-word phrases (up to 6 words)
    let phrase = single;
    for (let n = 1; n < 6 && i + n < rawTokens.length; n += 1) {
      phrase = `${phrase} ${rawTokens[i + n].toLowerCase()}`;
      if (BLOCKED_TERM_HASHES.has(hashTerm(phrase))) {
        findings.push({
          file: relPath,
          rule: "blocked-phrase",
          detail: `Matched blocked private phrase hash (${n + 1} tokens) at token #${i}`,
        });
      }
    }
  }

  return findings;
}

function walkFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, out);
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (SKIP_EXTS.has(ext)) continue;
      if (entry.name === "package-lock.json" || entry.name === "tsconfig.tsbuildinfo") continue;
      out.push(full);
    }
  }
  return out;
}

export function scanGitCommits(root = ROOT) {
  const findings = [];
  const warnings = [];
  const hasDotGit = fs.existsSync(path.join(root, ".git"));

  const runGit = (args) =>
    spawnSync("git", args, {
      cwd: root,
      encoding: "utf8",
    });

  const probe = runGit(["rev-parse", "--is-inside-work-tree"]);
  if (probe.error) {
    if (probe.error.code === "ENOENT") {
      warnings.push("git is not available on PATH; git history NOT scanned.");
      return { findings, warnings, scanned: false, range: null };
    }
    const detail = probe.error.message || "Failed to execute git";
    warnings.push(`git history NOT scanned (${detail}).`);
    findings.push({
      file: "git",
      rule: "git-scan-error",
      detail: `git history NOT scanned: ${detail}`,
    });
    return { findings, warnings, scanned: false, range: null };
  }

  if (probe.status !== 0) {
    const errText = `${probe.stderr || ""}\n${probe.stdout || ""}`.trim();
    if (!hasDotGit) {
      warnings.push("Not a git worktree; git history NOT scanned.");
      return { findings, warnings, scanned: false, range: null };
    }
    const detail = errText || `git rev-parse exited with status ${probe.status}`;
    warnings.push(`git history NOT scanned (${detail}).`);
    findings.push({
      file: "git",
      rule: "git-scan-error",
      detail: `git history NOT scanned: ${detail}`,
    });
    return { findings, warnings, scanned: false, range: null };
  }

  // Try strict branch range main..HEAD first; fall back cleanly only when 'main' ref is absent.
  const branchRes = runGit(["log", "main..HEAD", "--format=%H|%ae|%ce|%an|%s"]);
  if (branchRes.error) {
    const detail = branchRes.error.message || "Failed to run git log";
    warnings.push(`git history NOT scanned (${detail}).`);
    findings.push({
      file: "git",
      rule: "git-scan-error",
      detail: `git history NOT scanned: ${detail}`,
    });
    return { findings, warnings, scanned: false, range: null };
  }

  if (branchRes.status === 0) {
    const branchCommits = (branchRes.stdout || "").split("\n").filter(Boolean);
    for (const line of branchCommits) {
      const [sha, ae, ce, an, subject] = line.split("|");
      if (ae && !ae.endsWith("@users.noreply.github.com")) {
        findings.push({
          file: `git:${sha.slice(0, 7)}`,
          rule: "commit-author-email",
          detail: "Branch commit author email must be a GitHub noreply address",
        });
      }
      if (ce && !ce.endsWith("@users.noreply.github.com")) {
        findings.push({
          file: `git:${sha.slice(0, 7)}`,
          rule: "commit-committer-email",
          detail: "Branch commit committer email must be a GitHub noreply address",
        });
      }
      findings.push(...scanText(`${an} ${subject}`, `git:${sha.slice(0, 7)}`));
    }

    const baseRes = runGit(["log", "main", "-n", "5", "--format=%H|%ae"]);
    if (baseRes.error || baseRes.status !== 0) {
      const detail =
        baseRes.error?.message ||
        (baseRes.stderr || "").trim() ||
        `git log main exited with status ${baseRes.status}`;
      warnings.push(`Could not inspect recent commits on main (${detail}).`);
      findings.push({
        file: "git:main",
        rule: "git-scan-error",
        detail: `Failed to inspect main history: ${detail}`,
      });
      return { findings, warnings, scanned: true, range: "main..HEAD" };
    }

    const baseCommits = (baseRes.stdout || "").split("\n").filter(Boolean);
    for (const line of baseCommits) {
      const [sha, ae] = line.split("|");
      if (ae && !ae.endsWith("@users.noreply.github.com")) {
        warnings.push(
          `Pre-existing base commit ${sha.slice(0, 7)} on main has non-noreply author metadata (outside PR diff).`,
        );
      }
    }
    return { findings, warnings, scanned: true, range: "main..HEAD + main -n 5" };
  }

  const branchErr = `${branchRes.stderr || ""}\n${branchRes.stdout || ""}`.trim();
  const isGenuineRepoError = /dubious ownership|permission denied|corrupt|not a git repository/i.test(
    branchErr,
  );
  const mainRefCheck = runGit(["show-ref", "--verify", "--quiet", "refs/heads/main"]);
  const mainMissing =
    !isGenuineRepoError &&
    ((!mainRefCheck.error && mainRefCheck.status === 1) ||
      /unknown revision|ambiguous argument 'main\.\.HEAD'|bad revision/i.test(branchErr));

  if (!mainMissing) {
    const detail = branchErr || `git log main..HEAD exited with status ${branchRes.status}`;
    warnings.push(`git history NOT scanned (${detail}).`);
    findings.push({
      file: "git",
      rule: "git-scan-error",
      detail: `git history NOT scanned: ${detail}`,
    });
    return { findings, warnings, scanned: false, range: null };
  }

  const fallbackRes = runGit(["log", "-n", "20", "--format=%H|%ae|%ce|%an|%s"]);
  if (fallbackRes.error || fallbackRes.status !== 0) {
    const fallbackErr =
      fallbackRes.error?.message ||
      `${fallbackRes.stderr || ""}\n${fallbackRes.stdout || ""}`.trim() ||
      `git log -n 20 exited with status ${fallbackRes.status}`;
    if (/does not have any commits yet/i.test(fallbackErr)) {
      warnings.push("Repository has no commits yet; git history NOT scanned.");
      return { findings, warnings, scanned: false, range: null };
    }
    warnings.push(`git history NOT scanned (${fallbackErr}).`);
    findings.push({
      file: "git",
      rule: "git-scan-error",
      detail: `git history NOT scanned: ${fallbackErr}`,
    });
    return { findings, warnings, scanned: false, range: null };
  }

  warnings.push("Ref 'main' not found; scanned fallback range HEAD (last 20 commits).");
  const fallbackCommits = (fallbackRes.stdout || "").split("\n").filter(Boolean);
  for (const line of fallbackCommits) {
    const [sha, ae, ce, an, subject] = line.split("|");
    if (ae && !ae.endsWith("@users.noreply.github.com")) {
      warnings.push(
        `Commit ${sha.slice(0, 7)} in fallback HEAD scan has non-noreply author email metadata.`,
      );
    }
    if (ce && !ce.endsWith("@users.noreply.github.com")) {
      warnings.push(
        `Commit ${sha.slice(0, 7)} in fallback HEAD scan has non-noreply committer email metadata.`,
      );
    }
    findings.push(...scanText(`${an} ${subject}`, `git:${sha.slice(0, 7)}`));
  }

  return { findings, warnings, scanned: true, range: "HEAD -n 20 (fallback)" };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const files = walkFiles(ROOT);
  const allFindings = [];

  for (const full of files) {
    const rel = path.relative(ROOT, full).replace(/\\/g, "/");
    if (rel === "scripts/privacy-scan.mjs") continue;
    let content;
    try {
      content = fs.readFileSync(full, "utf8");
    } catch {
      continue;
    }
    allFindings.push(...scanText(content, rel));
  }

  const gitCheck = scanGitCommits();
  allFindings.push(...gitCheck.findings);

  for (const warn of gitCheck.warnings) {
    console.warn(`[privacy-scan] WARNING: ${warn}`);
  }

  const rangeSummary = gitCheck.scanned
    ? `git range: ${gitCheck.range}`
    : "git history NOT scanned";

  if (allFindings.length > 0) {
    console.error(`[privacy-scan] FAILED with ${allFindings.length} finding(s) (${rangeSummary}):`);
    for (const f of allFindings.slice(0, 40)) {
      console.error(`  - ${f.file} [${f.rule}]: ${f.detail}`);
    }
    process.exit(1);
  }

  console.log(
    `[privacy-scan] PASSED (${files.length} files scanned, ${rangeSummary}, 0 leaks found).`,
  );
}
