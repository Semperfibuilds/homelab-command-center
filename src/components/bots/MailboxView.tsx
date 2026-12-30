// SPDX-License-Identifier: MIT
"use client";

import { Mail } from "lucide-react";
import { formatRelativeTime } from "@/lib/time";
import { useCommandCenter } from "@/store/command-center";

export function MailboxView() {
  const botsState = useCommandCenter((s) => s.botsState);
  const selectBot = useCommandCenter((s) => s.selectBot);
  const setBotsView = useCommandCenter((s) => s.setBotsView);
  const items = botsState?.mailbox ?? [];
  const bots = botsState?.bots ?? [];

  function jumpToBotByName(name: string) {
    const match = bots.find((b) => b.name.toLowerCase() === name.toLowerCase());
    if (match) {
      selectBot(match.id, true);
      setBotsView("office");
    }
  }

  return (
    <div className="scrollbar-thin flex h-full flex-col gap-3 overflow-y-auto p-1">
      <div className="glass-panel flex items-center justify-between rounded-3xl p-4">
        <div className="flex items-center gap-2">
          <Mail className="h-4 w-4 text-[var(--accent)]" />
          <div>
            <h2 className="font-display text-base font-semibold">Inter-Bot Mailbox ({items.length})</h2>
            <p className="text-xs text-[var(--muted)]">
              Asynchronous handoffs, briefings, and escalation messages between bots
            </p>
          </div>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="glass-panel rounded-3xl p-8 text-center text-xs text-[var(--muted)]">
          No mailbox handoffs recorded yet. Include a <code className="font-mono">mailbox</code> array in your bot ingest payload to populate this stream.
        </div>
      ) : (
        <div className="space-y-2.5">
          {items.map((msg) => (
            <div key={msg.id} className="glass-panel rounded-3xl p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => jumpToBotByName(msg.fromBot)}
                    className="font-semibold text-[var(--accent)] hover:underline"
                  >
                    {msg.fromBot}
                  </button>
                  <span className="text-[var(--muted)]">→</span>
                  <button
                    type="button"
                    onClick={() => jumpToBotByName(msg.toBot)}
                    className="font-semibold hover:underline"
                  >
                    {msg.toBot}
                  </button>
                </div>
                <div className="flex items-center gap-2 text-[11px]">
                  <span className="chip-surface rounded-full px-2 py-0.5 uppercase">
                    {msg.status}
                  </span>
                  <span className="text-[var(--muted)]">
                    {formatRelativeTime(msg.timestamp)}
                  </span>
                </div>
              </div>
              <div className="mt-1.5 text-sm font-medium">{msg.subject}</div>
              {msg.preview ? (
                <p className="mt-1 text-xs text-[var(--text-soft)]">{msg.preview}</p>
              ) : null}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
