// SPDX-License-Identifier: MIT
"use client";

import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clipboard,
  ExternalLink,
  Mail,
  MessageSquare,
  X,
} from "lucide-react";
import { useState } from "react";
import { divisionColor, divisionName } from "@/lib/divisions";
import { statusLabel } from "@/lib/fleet";
import { formatRelativeTime } from "@/lib/time";
import { formatAssistantLaunchUrl, safeExternalHref } from "@/lib/url";
import { useCommandCenter } from "@/store/command-center";
import { statusColor } from "../scene/textures";

export function BotInspector() {
  const [copiedType, setCopiedType] = useState<"prompt" | "json" | null>(null);
  const botsState = useCommandCenter((s) => s.botsState);
  const selectedBotId = useCommandCenter((s) => s.selectedBotId);
  const selectBot = useCommandCenter((s) => s.selectBot);
  const assistantLaunchUrl = useCommandCenter((s) => s.assistantLaunchUrl);

  const bot = botsState?.bots.find((b) => b.id === selectedBotId) ?? null;
  if (!bot || !botsState) return null;

  const botMail = botsState.mailbox.filter(
    (m) =>
      m.fromBot.toLowerCase() === bot.name.toLowerCase() ||
      m.toBot.toLowerCase() === bot.name.toLowerCase() ||
      m.toBots.some((t) => t.toLowerCase() === bot.name.toLowerCase()),
  );

  function buildAssistantPrompt(): string {
    if (!bot) return "";
    if (bot.promptText?.trim()) return bot.promptText.trim();
    return [
      `Review status for bot "${bot.name}" (${divisionName(bot.division)} — ${bot.title}).`,
      `Current status: ${statusLabel(bot.status)}${bot.completionPct != null ? ` (${bot.completionPct}% complete)` : ""}.`,
      `Current activity: ${bot.currentActivity}`,
      `Purpose: ${bot.purpose}`,
      bot.alertsForHuman.length > 0
        ? `Items waiting on me: ${bot.alertsForHuman.map((a) => `${a.title}: ${a.summary}`).join("; ")}`
        : "No blockers flagged.",
      "",
      "Give me a concise action plan and tell me what decision or input you need from me next.",
    ].join("\n");
  }

  const promptText = buildAssistantPrompt();
  const launchHref = formatAssistantLaunchUrl(assistantLaunchUrl, bot.name, promptText);

  async function copyToClipboard(type: "prompt" | "json") {
    const text =
      type === "prompt"
        ? promptText
        : JSON.stringify(
            {
              bot,
              recentMailbox: botMail.slice(0, 5),
            },
            null,
            2,
          );
    try {
      await navigator.clipboard.writeText(text);
      setCopiedType(type);
      setTimeout(() => setCopiedType(null), 2000);
    } catch {
      // Clipboard blocked in non-secure contexts
    }
  }

  return (
    <aside
      data-testid="bot-inspector"
      className="glass-panel scrollbar-thin flex h-full w-full flex-col overflow-y-auto rounded-3xl p-4"
    >
      <div className="flex items-start justify-between gap-2 border-b border-white/10 pb-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ backgroundColor: statusColor(bot.status) }}
            />
            <h2 className="truncate font-display text-base font-semibold">{bot.name}</h2>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
            <span
              className="rounded-full px-2 py-0.5 font-medium text-slate-950"
              style={{ backgroundColor: bot.color || divisionColor(bot.division) }}
            >
              {divisionName(bot.division)}
            </span>
            <span className="chip-surface rounded-full px-2 py-0.5 text-[var(--text-soft)]">
              {statusLabel(bot.status)}
            </span>
            {bot.provider ? (
              <span className="chip-surface rounded-full px-2 py-0.5 text-[var(--muted)]">
                {bot.provider}
              </span>
            ) : null}
          </div>
        </div>
        <button
          type="button"
          onClick={() => selectBot(null)}
          aria-label="Close bot inspector"
          className="chip-surface rounded-full p-1.5 hover:border-[var(--accent)]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <p className="mt-3 text-xs font-medium">{bot.title}</p>
      {bot.purpose ? (
        <p className="mt-1 text-xs text-[var(--text-soft)]">{bot.purpose}</p>
      ) : null}

      <div className="chip-surface mt-3 rounded-2xl p-3">
        <div className="flex items-center justify-between text-xs">
          <span className="text-[var(--muted)]">Progress</span>
          <span className="font-mono font-semibold text-[var(--accent)]">
            {bot.completionPct != null ? `${bot.completionPct}%` : "No checklist"}
          </span>
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10">
          <div
            className="h-full rounded-full transition-all"
            style={{
              width: `${Math.max(4, bot.completionPct ?? 0)}%`,
              backgroundColor: bot.color || "var(--accent)",
            }}
          />
        </div>
        <div className="mt-2 flex items-center justify-between text-[11px] text-[var(--muted)]">
          <span>Done: {bot.taskCounts.done}</span>
          <span>Open: {bot.taskCounts.open}</span>
          <span>Total: {bot.taskCounts.total}</span>
          <span>Active {formatRelativeTime(bot.lastActiveAt)}</span>
        </div>
      </div>

      <div className="mt-3 space-y-2 text-xs">
        <div className="chip-surface rounded-2xl p-3">
          <div className="text-[10px] uppercase tracking-wider text-[var(--muted)]">
            Current Activity
          </div>
          <p className="mt-1 font-medium">{bot.currentActivity}</p>
        </div>
        {bot.reportsTo ? (
          <div className="chip-surface flex items-center justify-between rounded-2xl px-3 py-2">
            <span className="text-[10px] uppercase tracking-wider text-[var(--muted)]">
              Reports To
            </span>
            <span className="font-medium">{bot.reportsTo}</span>
          </div>
        ) : null}
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => void copyToClipboard("prompt")}
          className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-[var(--accent)] px-3 py-2 text-xs font-semibold text-slate-950 transition hover:opacity-90"
        >
          {copiedType === "prompt" ? <Check className="h-3.5 w-3.5 shrink-0" /> : <Clipboard className="h-3.5 w-3.5 shrink-0" />}
          {copiedType === "prompt" ? "Prompt Copied" : "Copy Check-In"}
        </button>
        <button
          type="button"
          onClick={() => void copyToClipboard("json")}
          className="chip-surface inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-medium hover:border-[var(--accent)]"
        >
          {copiedType === "json" ? <Check className="h-3.5 w-3.5 shrink-0" /> : <MessageSquare className="h-3.5 w-3.5 shrink-0" />}
          {copiedType === "json" ? "JSON Copied" : "Copy Context"}
        </button>
        {launchHref ? (
          <a
            href={launchHref}
            target="_blank"
            rel="noopener noreferrer"
            className="chip-surface col-span-2 inline-flex w-full items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium text-[var(--accent)] hover:border-[var(--accent)]"
          >
            <ExternalLink className="h-3.5 w-3.5 shrink-0" />
            Open in Configured Assistant
          </a>
        ) : null}
      </div>

      {bot.alertsForHuman.length > 0 ? (
        <div className="mt-4 rounded-2xl border border-amber-400/35 bg-amber-500/10 p-3">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-200">
            <AlertTriangle className="h-3.5 w-3.5" />
            Needs Your Decision ({bot.alertsForHuman.length})
          </div>
          <ul className="mt-1.5 space-y-1.5 text-xs text-amber-100/90">
            {bot.alertsForHuman.map((alert) => (
              <li key={alert.id}>
                <div className="font-semibold">{alert.title}</div>
                <div className="text-[11px] opacity-90">{alert.summary}</div>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {bot.tasks.length > 0 ? (
        <div className="mt-4">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">
            Checklist ({bot.tasks.length})
          </h3>
          <div className="mt-2 space-y-1.5">
            {bot.tasks.map((t) => (
              <div key={t.id} className="chip-surface flex items-start gap-2 rounded-xl p-2.5 text-xs">
                <CheckCircle2
                  className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                    t.status === "done"
                      ? "text-emerald-400"
                      : t.status === "blocked"
                        ? "text-amber-400"
                        : "text-[var(--accent)]"
                  }`}
                />
                <div className="min-w-0 flex-1">
                  <div className={t.status === "done" ? "line-through opacity-60" : ""}>
                    {t.title}
                  </div>
                  <div className="mt-0.5 text-[10px] uppercase text-[var(--muted)]">
                    {t.status.replaceAll("_", " ")} · {t.completionPct}%
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {bot.links.length > 0 ? (
        <div className="mt-4">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">
            Links
          </h3>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {bot.links.map((link) => {
              const safe = safeExternalHref(link.url);
              if (!safe) return null;
              return (
                <a
                  key={`${link.label}-${safe}`}
                  href={safe}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="chip-surface inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] hover:border-[var(--accent)]"
                >
                  <ExternalLink className="h-3 w-3 text-[var(--accent)]" />
                  {link.label}
                </a>
              );
            })}
          </div>
        </div>
      ) : null}

      {botMail.length > 0 ? (
        <div className="mt-4">
          <h3 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">
            <Mail className="h-3 w-3" />
            Recent Mailbox ({botMail.length})
          </h3>
          <div className="mt-2 space-y-1.5">
            {botMail.slice(0, 5).map((m) => (
              <div key={m.id} className="chip-surface rounded-xl p-2.5 text-xs">
                <div className="flex items-center justify-between text-[10px] text-[var(--muted)]">
                  <span>
                    {m.fromBot} → {m.toBot}
                  </span>
                  <span>{formatRelativeTime(m.timestamp)}</span>
                </div>
                <div className="mt-0.5 font-medium">{m.subject}</div>
                {m.preview ? (
                  <p className="mt-0.5 text-[11px] text-[var(--text-soft)]">{m.preview}</p>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </aside>
  );
}
