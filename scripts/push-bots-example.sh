#!/usr/bin/env bash
# SPDX-License-Identifier: MIT
set -euo pipefail

# Example script to push a live Bot Fleet v1.0 JSON snapshot to Homelab Command Center.
# Usage:
#   BOT_INGEST_URL="http://127.0.0.1:3847/api/bots/ingest" \
#   BOT_INGEST_TOKEN="hcc_your_token" \
#   ./scripts/push-bots-example.sh

URL="${BOT_INGEST_URL:-http://127.0.0.1:3847/api/bots/ingest}"
TOKEN="${BOT_INGEST_TOKEN:-}"

if [[ -z "$TOKEN" ]]; then
  echo "Error: set BOT_INGEST_TOKEN before running this script." >&2
  exit 1
fi

NOW_UTC="$(date -u +"%Y-%m-%dT%H:%M:%SZ")"

curl -fsS -X POST "$URL" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d "{
    \"schemaVersion\": \"1.0\",
    \"generatedAt\": \"$NOW_UTC\",
    \"bots\": [
      {
        \"id\": \"example-coordinator\",
        \"name\": \"Meridian\",
        \"division\": \"command\",
        \"title\": \"Ops Coordinator\",
        \"status\": \"working\",
        \"completionPct\": 80,
        \"currentActivity\": \"Verifying scheduled backup checksums\",
        \"provider\": \"Cron\",
        \"tasks\": [
          { \"id\": \"t1\", \"title\": \"Rotate nightly backups\", \"status\": \"done\", \"completionPct\": 100 },
          { \"id\": \"t2\", \"title\": \"Verify restore drill\", \"status\": \"open\", \"completionPct\": 60 }
        ]
      },
      {
        \"id\": \"example-watcher\",
        \"name\": \"Aegis\",
        \"division\": \"sentinel\",
        \"title\": \"Security Monitor\",
        \"status\": \"waiting_on_human\",
        \"completionPct\": 65,
        \"currentActivity\": \"Awaiting approval for firewall rule change\",
        \"provider\": \"Local\",
        \"alertsForHuman\": [
          {
            \"id\": \"a1\",
            \"title\": \"Approve egress allowlist update\",
            \"summary\": \"Review new package mirror domain before applying rule.\",
            \"severity\": \"warning\"
          }
        ]
      }
    ],
    \"needsYou\": [
      {
        \"id\": \"need-1\",
        \"botId\": \"example-watcher\",
        \"botName\": \"Aegis\",
        \"division\": \"sentinel\",
        \"title\": \"Approve egress allowlist update\",
        \"summary\": \"Confirm whether the new mirror domain should be allowed.\",
        \"priority\": \"high\"
      }
    ]
  }"
echo
