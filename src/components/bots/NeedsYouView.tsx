// SPDX-License-Identifier: MIT
"use client";

import { AlertCircle, ArrowRight } from "lucide-react";
import { divisionColor, divisionName } from "@/lib/divisions";
import { useCommandCenter } from "@/store/command-center";

export function NeedsYouView() {
  const botsState = useCommandCenter((s) => s.botsState);
  const selectBot = useCommandCenter((s) => s.selectBot);
  const setBotsView = useCommandCenter((s) => s.setBotsView);

  const items = botsState?.needsYou ?? [];

  return (
    <div className="scrollbar-thin flex h-full flex-col gap-3 overflow-y-auto p-1">
      <div className="glass-panel flex items-center justify-between rounded-3xl p-4">
        <div className="flex items-center gap-2">
          <AlertCircle className="h-4 w-4 text-amber-400" />
          <div>
            <h2 className="font-display text-base font-semibold">Needs Your Input ({items.length})</h2>
            <p className="text-xs text-[var(--muted)]">
              Decisions, approvals, and blocked handoffs awaiting operator sign-off
            </p>
          </div>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="glass-panel rounded-3xl p-8 text-center text-xs text-[var(--muted)]">
          Nothing is waiting on you right now. All connected bots are operating autonomously.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {items.map((item) => (
            <div key={item.id} className="glass-panel flex flex-col justify-between rounded-3xl p-4">
              <div>
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span
                    className="rounded-full px-2.5 py-0.5 font-semibold text-slate-950"
                    style={{ backgroundColor: divisionColor(item.division) }}
                  >
                    {item.botName} · {divisionName(item.division)}
                  </span>
                  <span className="rounded-full border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 uppercase text-amber-200">
                    {item.priority}
                  </span>
                </div>
                <h3 className="mt-2 font-display text-sm font-semibold">{item.title}</h3>
                {item.summary ? (
                  <p className="mt-1 text-xs text-[var(--text-soft)]">{item.summary}</p>
                ) : null}
              </div>

              <div className="mt-3 flex items-center justify-between text-[11px] text-[var(--muted)]">
                <span>{item.basis || "waiting_on_human"}</span>
                <button
                  type="button"
                  onClick={() => {
                    selectBot(item.botId, true);
                    setBotsView("office");
                  }}
                  className="inline-flex items-center gap-1 rounded-full bg-[var(--accent)] px-3 py-1 font-semibold text-slate-950"
                >
                  Inspect Bot <ArrowRight className="h-3 w-3" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
