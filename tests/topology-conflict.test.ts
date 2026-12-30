// SPDX-License-Identifier: MIT
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST as topologyPost } from "@/app/api/network/topology/route";
import {
  bootstrapPassphrase,
  createSessionToken,
  getAuthState,
  SESSION_COOKIE,
} from "@/lib/auth";
import { saveTopologyLayout } from "@/lib/network-store";
import type { TopologyLayout } from "@/lib/types";

let tmpDir = "";
let cookieHeader = "";

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "hcc-topology-conflict-"));
  process.env.DATA_DIR = tmpDir;
  delete process.env.COMMAND_CENTER_PASSPHRASE;
  delete process.env.DASHBOARD_PASSPHRASE;

  const boot = bootstrapPassphrase("test-passphrase-12345");
  expect(boot.ok).toBe(true);
  const auth = getAuthState();
  const token = createSessionToken(auth.sessionSecret, Date.now(), auth.sessionEpoch);
  cookieHeader = `${SESSION_COOKIE}=${token}`;
});

afterEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("POST /api/network/topology 409 conflict payload", () => {
  it("returns the latest layout on 409 so clients can auto-retry cleanly", async () => {
    const initial = saveTopologyLayout({ "node-a": { x: 200, y: 150 } });
    expect(initial.ok).toBe(true);
    if (!initial.ok) return;
    const currentRevision = initial.layout.revision;

    const staleRes = await topologyPost(
      new Request("http://127.0.0.1:3847/api/network/topology", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "http://127.0.0.1:3847",
          Cookie: cookieHeader,
        },
        body: JSON.stringify({
          positions: { "node-a": { x: 350, y: 260 } },
          expectedRevision: 0,
        }),
      }),
    );

    expect(staleRes.status).toBe(409);
    const conflictBody = (await staleRes.json()) as {
      error?: string;
      layout?: TopologyLayout;
    };
    expect(typeof conflictBody.error).toBe("string");
    expect(conflictBody.error?.length).toBeGreaterThan(0);
    expect(conflictBody.layout).toBeDefined();
    expect(conflictBody.layout?.revision).toBe(currentRevision);
    expect(conflictBody.layout?.positions).toEqual(initial.layout.positions);

    const retryRes = await topologyPost(
      new Request("http://127.0.0.1:3847/api/network/topology", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "http://127.0.0.1:3847",
          Cookie: cookieHeader,
        },
        body: JSON.stringify({
          positions: { "node-a": { x: 350, y: 260 } },
          expectedRevision: conflictBody.layout!.revision,
        }),
      }),
    );

    expect(retryRes.status).toBe(200);
    const retryBody = (await retryRes.json()) as {
      ok: boolean;
      changed: boolean;
      layout: TopologyLayout;
    };
    expect(retryBody.ok).toBe(true);
    expect(retryBody.changed).toBe(true);
    expect(retryBody.layout.revision).toBe(currentRevision + 1);
    expect(retryBody.layout.positions).toEqual({ "node-a": { x: 350, y: 260 } });
  });
});
