// SPDX-License-Identifier: MIT
"use client";

import { Search } from "lucide-react";
import { useMemo } from "react";
import { divisionColor, divisionName } from "@/lib/divisions";
import { EMPTY_BOTS } from "@/lib/empty";
import { filterAndSortBots, statusLabel } from "@/lib/fleet";
import { useCommandCenter } from "@/store/command-center";
import { statusColor } from "../scene/textures";

export function RosterPanel() {
  const bots = useCommandCenter((s) => s.botsState?.bots) ?? EMPTY_BOTS;
  const divisions = useCommandCenter((s) => s.botsState?.divisions) ?? [];
  const selectedBotId = useCommandCenter((s) => s.selectedBotId);
  const selectBot = useCommandCenter((s) => s.selectBot);
  const search = useCommandCenter((s) => s.search);
  const setSearch = useCommandCenter((s) => s.setSearch);
  const divisionFilter = useCommandCenter((s) => s.divisionFilter);
  const setDivisionFilter = useCommandCenter((s) => s.setDivisionFilter);
  const statusFilter = useCommandCenter((s) => s.statusFilter);
  const setStatusFilter = useCommandCenter((s) => s.setStatusFilter);
  const rosterSort = useCommandCenter((s) => s.rosterSort);

  const filtered = useMemo(
    () =>
      filterAndSortBots(bots, {
        query: search,
        division: divisionFilter,
        status: statusFilter,
        sort: rosterSort,
      }),
    [bots, search, divisionFilter, statusFilter, rosterSort],
  );

  return (
    <aside className="glass-panel flex h-full w-full flex-col rounded-3xl p-3">
      <div className="flex items-center justify-between px-1 pb-2">
        <h2 className="font-display text-sm font-semibold">Bot Fleet ({filtered.length})</h2>
        <span className="text-[11px] text-[var(--muted)]">{bots.length} total</span>
      </div>

      <div className="chip-surface flex items-center gap-2 rounded-2xl px-3 py-1.5">
        <Search className="h-3.5 w-3.5 text-[var(--muted)]" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search bots, roles, tasks…"
          className="w-full bg-transparent text-xs outline-none"
        />
      </div>

      <div className="mt-2 flex flex-wrap gap-1">
        <button
          type="button"
          onClick={() => setDivisionFilter("all")}
          className={`rounded-full px-2.5 py-0.5 text-[11px] ${
            divisionFilter === "all"
              ? "bg-[var(--accent)] font-medium text-slate-950"
              : "chip-surface text-[var(--text-soft)]"
          }`}
        >
          All
        </button>
        {divisions.map((div) => (
          <button
            key={div.id}
            type="button"
            onClick={() => setDivisionFilter(div.id)}
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] ${
              divisionFilter === div.id
                ? "bg-[var(--accent)] font-medium text-slate-950"
                : "chip-surface text-[var(--text-soft)]"
            }`}
          >
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{ backgroundColor: div.color || divisionColor(div.id) }}
            />
            {div.name.split(" ")[0]}
          </button>
        ))}
      </div>

      <div className="mt-2 flex flex-wrap gap-1 pb-1 text-[10px]">
        {(["all", "working", "waiting_on_human", "communicating", "idle", "paused"] as const).map(
          (st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`shrink-0 rounded-full px-2 py-0.5 capitalize ${
                statusFilter === st
                  ? "bg-white/20 font-medium text-white"
                  : "text-[var(--muted)] hover:text-[var(--text)]"
              }`}
            >
              {st === "all" ? "Any status" : statusLabel(st)}
            </button>
          ),
        )}
      </div>

      <div className="scrollbar-thin mt-2 flex-1 space-y-1.5 overflow-y-auto pr-0.5">
        {filtered.map((bot) => {
          const isSelected = selectedBotId === bot.id;
          return (
            <button
              key={bot.id}
              type="button"
              data-testid={`roster-bot-${bot.slug}`}
              onClick={() => selectBot(bot.id, true)}
              className={`w-full rounded-2xl border p-2.5 text-left transition ${
                isSelected
                  ? "border-[var(--accent)] bg-[var(--accent)]/12"
                  : "border-transparent bg-white/[0.03] hover:border-white/15 hover:bg-white/[0.06]"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: statusColor(bot.status) }}
                  />
                  <span className="truncate text-xs font-semibold">{bot.name}</span>
                </div>
                <span className="shrink-0 text-[10px] text-[var(--muted)]">
                  {bot.completionPct != null ? `${bot.completionPct}%` : statusLabel(bot.status)}
                </span>
              </div>
              <div className="mt-0.5 truncate text-[11px] text-[var(--muted)]">
                {divisionName(bot.division)} · {bot.title}
              </div>
              <div className="mt-1 truncate text-[11px] text-[var(--text-soft)]">
                {bot.currentActivity}
              </div>
            </button>
          );
        })}
        {filtered.length === 0 ? (
          <p className="py-6 text-center text-xs text-[var(--muted)]">
            No bots match the current filter.
          </p>
        ) : null}
      </div>
    </aside>
  );
}
