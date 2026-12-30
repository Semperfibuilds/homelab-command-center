# Bot Fleet Integration Guide (Schema v1.0)

Homelab Command Center works with **any** AI assistant, local model, or automation script. There is no proprietary SDK, cloud account, or vendor lock-in.

Simply `POST` a JSON snapshot matching [`bot-ingest-schema.json`](./bot-ingest-schema.json) to:

```text
POST https://<your-host>.<your-tailnet>.ts.net/api/bots/ingest
Authorization: Bearer <YOUR_BOT_INGEST_TOKEN>
Content-Type: application/json
```

Get or rotate your Bearer token anytime inside the app under **Setup → Bot Fleet Ingest Endpoint**.

---

## Minimal Valid Payload

Even a single bot (or an empty `"bots": []` list) is valid — `divisions`, `fleetSummary`, and task counts are automatically normalized server-side:

```json
{
  "schemaVersion": "1.0",
  "generatedAt": "2026-12-30T00:00:00Z",
  "bots": [
    {
      "id": "ops-lead",
      "name": "Meridian",
      "division": "command",
      "title": "Fleet Coordinator",
      "status": "working",
      "completionPct": 84,
      "currentActivity": "Reviewing overnight CI builds and summarizing open alerts",
      "provider": "Grok"
    }
  ]
}
```

### Valid Divisions (3D Office Sectors)

| Division ID | 3D Office Sector | Accent Color |
| --- | --- | --- |
| `command` | Command Hub | Amber (`#f5a524`) |
| `engineering` | Engineering Wing | Blue (`#3b82f6`) |
| `operations` | Operations Wing | Green (`#22c55e`) |
| `analytics` | Analytics Wing | Lime (`#a3e635`) |
| `sentinel` | Security Wing | Purple (`#a855f7`) |
| `studio` | Studio Wing | Rose (`#f43f5e`) |

### Valid Bot Statuses

- `working` — Robot actively works at its desk or collaborates.
- `communicating` — Robot walks to partners or meets in the conference room / lounge.
- `waiting_on_human` — Floating amber alert beacon appears above the robot and surfaces in **Needs You**.
- `idle` — Robot relaxes at its desk, grabs coffee, or strolls the lounge.
- `paused` — Robot stays muted and still at its workstation.

---

## Assistant Routine Templates

### 1. Grok Bot / Autonomous Scheduled Routine

> Create a recurring routine (every 15 minutes) that reads my active agent tasks and posts a JSON status snapshot to `POST https://<your-host>.<tailnet>.ts.net/api/bots/ingest` with `Authorization: Bearer <token>`. Use `schemaVersion: "1.0"` and populate `bots[]` (`id`, `name`, `division`, `title`, `status`, `completionPct`, `currentActivity`, `tasks[]`, `alertsForHuman[]`), `needsYou[]`, and `mailbox[]`.

### 2. ChatGPT (Custom GPT Action / Tasks)

> Configure an OpenAPI Action targeting `POST /api/bots/ingest` with Bearer auth. At the end of each scheduled task, emit the current agent summary using Homelab Command Center Bot Ingest Schema v1.0.

### 3. Claude (Claude Code Hooks / MCP Cron)

> Add a post-run script or MCP tool call that collects open sub-agent statuses and `curl`s JSON to `http://127.0.0.1:3847/api/bots/ingest` with `Authorization: Bearer $BOT_INGEST_TOKEN`.

### 4. Gemini (Gems / Apps Script / Cloud Workflows)

> Post a JSON snapshot to `https://<your-host>.<tailnet>.ts.net/api/bots/ingest` with header `Authorization: Bearer <token>` at the end of each workflow execution.

### 5. Local Models (Ollama / Python / Cron)

See [`scripts/push-bots-example.sh`](../scripts/push-bots-example.sh) for a zero-dependency shell example you can schedule with `cron` or a systemd timer:

```bash
BOT_INGEST_URL="http://127.0.0.1:3847/api/bots/ingest" \
BOT_INGEST_TOKEN="hcc_your_token_here" \
  ./scripts/push-bots-example.sh
```
