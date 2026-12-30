import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST as ingestPost } from "@/app/api/bots/ingest/route";
import { getAuthState } from "@/lib/auth";
import { assertBotIngestPayload } from "@/lib/bot-schema";
import { getBotsStateResponse, saveLiveBotsState } from "@/lib/bots-store";
import { updateRuntimeConfig } from "@/lib/config-store";

let tmpDir = "";

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "hcc-ingest-test-"));
  process.env.DATA_DIR = tmpDir;
  delete process.env.BOT_INGEST_TOKEN;
});

afterEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("Bot ingest v1.0 schema and POST /api/bots/ingest", () => {
  it("normalizes a minimal valid payload and derives divisions & summary", () => {
    const state = assertBotIngestPayload({
      schemaVersion: "1.0",
      generatedAt: "2026-12-30T00:00:00Z",
      bots: [
        {
          id: "bot-alpha",
          name: "Meridian",
          division: "command",
          title: "Ops Lead",
          status: "working",
          completionPct: 85,
          currentActivity: "Auditing nightly jobs",
        },
        {
          id: "bot-beta",
          name: "Aegis",
          division: "sentinel",
          title: "Security Bot",
          status: "waiting_on_human",
          completionPct: 40,
          currentActivity: "Waiting for approval",
          alertsForHuman: [{ id: "a1", title: "Review allowlist", summary: "Confirm new host" }],
        },
      ],
    });

    expect(state.schemaVersion).toBe("1.0");
    expect(state.bots).toHaveLength(2);
    expect(state.divisions.length).toBe(2);
    expect(state.fleetSummary.totalBots).toBe(2);
    expect(state.fleetSummary.workingBots).toBe(1);
    expect(state.fleetSummary.waitingOnHumanBots).toBe(1);
  });

  it("supports an empty 0-bot fleet and schema-minimal payloads omitting optional fields", () => {
    const empty = assertBotIngestPayload({ bots: [] });
    expect(empty.schemaVersion).toBe("1.0");
    expect(empty.bots).toHaveLength(0);
    expect(empty.fleetSummary.totalBots).toBe(0);

    const minimal = assertBotIngestPayload({
      bots: [{ name: "Starling Ops" }],
    });
    expect(minimal.bots).toHaveLength(1);
    expect(minimal.bots[0]!.id).toBe("starling-ops");
    expect(minimal.bots[0]!.name).toBe("Starling Ops");

    // Demo Mode restores the demo fleet even after live data was ingested
    saveLiveBotsState(minimal);
    updateRuntimeConfig({ demoMode: true });
    expect(getBotsStateResponse().source).toBe("demo");
    updateRuntimeConfig({ demoMode: false });
    expect(getBotsStateResponse().source).toBe("live");
    expect(getBotsStateResponse().state.bots).toHaveLength(1);
  });

  it("rejects malformed payloads and enforces Bearer auth on /api/bots/ingest", async () => {
    expect(() => assertBotIngestPayload(null)).toThrow();
    expect(() => assertBotIngestPayload({ schemaVersion: "2.0", bots: [] })).toThrow();
    expect(() => assertBotIngestPayload({ schemaVersion: "1.0", generatedAt: "2026-12-30T00:00:00Z" })).toThrow();

    const unauth = await ingestPost(
      new Request("http://127.0.0.1:3847/api/bots/ingest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          schemaVersion: "1.0",
          generatedAt: "2026-12-30T00:00:00Z",
          bots: [],
        }),
      }),
    );
    expect(unauth.status).toBe(401);

    const { ingestToken } = getAuthState();
    const ok = await ingestPost(
      new Request("http://127.0.0.1:3847/api/bots/ingest", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${ingestToken}`,
        },
        body: JSON.stringify({
          schemaVersion: "1.0",
          generatedAt: "2026-12-30T00:00:00Z",
          bots: [
            {
              id: "bot-1",
              name: "Kestrel",
              division: "engineering",
              status: "working",
              currentActivity: "Running tests",
            },
          ],
        }),
      }),
    );
    expect(ok.status).toBe(200);
    const body = (await ok.json()) as { ok: boolean; botCount: number };
    expect(body.ok).toBe(true);
    expect(body.botCount).toBe(1);
  });
});
