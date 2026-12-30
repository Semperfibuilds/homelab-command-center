import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST as ingestPost } from "@/app/api/bots/ingest/route";
import { getAuthState } from "@/lib/auth";
import {
  assertBotIngestPayload,
  BOT_STATUSES,
  HEX_COLOR_RE,
} from "@/lib/bot-schema";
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

  it("rejects duplicate bot IDs (explicit and slug-derived)", () => {
    expect(() =>
      assertBotIngestPayload({
        bots: [
          { id: "dup", name: "Alpha" },
          { id: "dup", name: "Beta" },
        ],
      }),
    ).toThrow(/dup/);

    expect(() =>
      assertBotIngestPayload({
        bots: [{ name: "Same Name" }, { name: "Same Name" }],
      }),
    ).toThrow(/same-name/);
  });

  it("validates hex colors and normalizes 3-digit hex to 6-digit #rrggbb", () => {
    const valid = assertBotIngestPayload({
      divisions: [{ id: "custom", name: "Custom Wing", color: "#0Af" }],
      bots: [
        { id: "b1", name: "One", division: "custom", color: "#fff" },
        { id: "b2", name: "Two", division: "custom", color: "#3B82F6" },
      ],
    });
    expect(valid.divisions[0]!.color).toBe("#00aaff");
    expect(valid.bots[0]!.color).toBe("#ffffff");
    expect(valid.bots[1]!.color).toBe("#3b82f6");

    for (const badColor of ["not-a-hex", "red", "#12345", "#gggggg", ""]) {
      expect(() =>
        assertBotIngestPayload({
          bots: [{ id: "b1", name: "One", color: badColor }],
        }),
      ).toThrow(/color/i);
    }

    expect(() =>
      assertBotIngestPayload({
        divisions: [{ id: "custom", name: "Custom Wing", color: "invalid" }],
        bots: [],
      }),
    ).toThrow(/color/i);
  });

  it("accepts schema-compliant needsYou/mailbox items omitting optional id and botId", async () => {
    const state = assertBotIngestPayload({
      bots: [{ id: "ops-1", name: "Ops One" }],
      needsYou: [
        { title: "Approve maintenance" },
        { title: "Approve maintenance" },
      ],
      mailbox: [{ fromBot: "ops-1", toBot: "lead", subject: "Daily digest" }],
    });
    expect(state.needsYou).toHaveLength(2);
    expect(state.needsYou[0]!.id).toBeTruthy();
    expect(state.needsYou[1]!.id).toBeTruthy();
    expect(state.needsYou[0]!.id).not.toBe(state.needsYou[1]!.id);
    expect(state.needsYou[0]!.botId).toBe("");
    expect(state.mailbox).toHaveLength(1);
    expect(state.mailbox[0]!.id).toBeTruthy();

    const { ingestToken } = getAuthState();
    const res = await ingestPost(
      new Request("http://127.0.0.1:3847/api/bots/ingest", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${ingestToken}`,
        },
        body: JSON.stringify({
          bots: [{ name: "Watcher" }],
          needsYou: [{ title: "Confirm rule change" }],
          mailbox: [{ fromBot: "Watcher", toBot: "Lead", subject: "Alert summary" }],
        }),
      }),
    );
    expect(res.status).toBe(200);
  });

  it("rejects invalid bot status values and keeps docs/bot-ingest-schema.json in sync", () => {
    expect(() =>
      assertBotIngestPayload({
        bots: [{ id: "b1", name: "One", status: "unknown_status" }],
      }),
    ).toThrow(/status/i);

    const schemaPath = path.join(process.cwd(), "docs", "bot-ingest-schema.json");
    const schema = JSON.parse(fs.readFileSync(schemaPath, "utf8")) as {
      properties: {
        divisions: {
          items: { properties: { color: { pattern?: string } } };
        };
        bots: {
          maxItems?: number;
          items: {
            properties: {
              status: { enum?: string[] };
              color: { pattern?: string };
            };
          };
        };
        needsYou: { items: { required?: string[] } };
        mailbox: { items: { required?: string[] } };
      };
    };

    expect(schema.properties.bots.maxItems).toBe(200);
    expect(schema.properties.bots.items.properties.status.enum).toEqual([...BOT_STATUSES]);

    const botColorPattern = schema.properties.bots.items.properties.color.pattern;
    const divColorPattern = schema.properties.divisions.items.properties.color.pattern;
    expect(botColorPattern).toBe(HEX_COLOR_RE.source);
    expect(divColorPattern).toBe(HEX_COLOR_RE.source);

    const compiled = new RegExp(botColorPattern!);
    expect(compiled.test("#fff")).toBe(true);
    expect(compiled.test("#3B82F6")).toBe(true);
    expect(compiled.test("not-a-hex")).toBe(false);
    expect(compiled.test("#12345")).toBe(false);

    expect(schema.properties.needsYou.items.required).toEqual(["title"]);
    expect(schema.properties.mailbox.items.required).toEqual([
      "fromBot",
      "toBot",
      "subject",
    ]);
  });
});
