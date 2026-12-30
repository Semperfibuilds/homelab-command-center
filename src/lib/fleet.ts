// SPDX-License-Identifier: MIT
import type { Bot, RosterSort } from "./types";

const STATUS_WEIGHT: Record<string, number> = {
  waiting_on_human: 0,
  working: 1,
  communicating: 2,
  idle: 3,
  paused: 4,
};

export function statusLabel(status: string): string {
  switch (status) {
    case "working":
      return "Working";
    case "communicating":
      return "Collaborating";
    case "waiting_on_human":
      return "Needs You";
    case "idle":
      return "Idle";
    case "paused":
      return "Paused";
    default:
      return status.replaceAll("_", " ");
  }
}

export function filterAndSortBots(
  bots: Bot[],
  options: {
    query: string;
    division: string;
    status: string;
    sort: RosterSort;
  },
): Bot[] {
  const q = options.query.trim().toLowerCase();
  const filtered = bots.filter((bot) => {
    if (options.division !== "all" && bot.division !== options.division) return false;
    if (options.status !== "all" && bot.status !== options.status) return false;
    if (!q) return true;
    return (
      bot.name.toLowerCase().includes(q) ||
      bot.slug.toLowerCase().includes(q) ||
      bot.title.toLowerCase().includes(q) ||
      bot.purpose.toLowerCase().includes(q) ||
      bot.currentActivity.toLowerCase().includes(q) ||
      bot.tasks.some((t) => t.title.toLowerCase().includes(q))
    );
  });

  const sorted = [...filtered];
  sorted.sort((a, b) => {
    switch (options.sort) {
      case "name":
        return a.name.localeCompare(b.name);
      case "completion":
        return (b.completionPct ?? -1) - (a.completionPct ?? -1);
      case "open_tasks":
        return b.taskCounts.open - a.taskCounts.open;
      case "division":
        return a.division.localeCompare(b.division) || a.name.localeCompare(b.name);
      case "default":
        return (
          (STATUS_WEIGHT[a.status] ?? 5) - (STATUS_WEIGHT[b.status] ?? 5) ||
          a.name.localeCompare(b.name)
        );
      default: {
        const _exhaustive: never = options.sort;
        return _exhaustive;
      }
    }
  });

  return sorted;
}
