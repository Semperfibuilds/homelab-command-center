// SPDX-License-Identifier: MIT
"use client";

import {
  BookOpen,
  Bot,
  LogOut,
  MessageSquare,
  Monitor,
  Network,
  Palette,
  Search,
  Settings,
  Sparkles,
} from "lucide-react";
import { safeExternalHttpUrl } from "@/lib/command-palette";
import { THEME_IDS, THEMES } from "@/lib/themes";
import type { ThemeId } from "@/lib/types";
import { useCommandCenter } from "@/store/command-center";

export function TopBar({ onLogout }: { onLogout: () => void }) {
  const domain = useCommandCenter((s) => s.domain);
  const setDomain = useCommandCenter((s) => s.setDomain);
  const theme = useCommandCenter((s) => s.theme);
  const setTheme = useCommandCenter((s) => s.setTheme);
  const setPaletteOpen = useCommandCenter((s) => s.setPaletteOpen);
  const setTvMode = useCommandCenter((s) => s.setTvMode);
  const networkState = useCommandCenter((s) => s.networkState);
  const botsState = useCommandCenter((s) => s.botsState);
  const botsSource = useCommandCenter((s) => s.botsSource);
  const workspaceChatUrl = useCommandCenter((s) => s.workspaceChatUrl);
  const workspaceDocsUrl = useCommandCenter((s) => s.workspaceDocsUrl);

  const isDemo = networkState?.source === "demo" || botsSource === "demo";
  const chatHref = safeExternalHttpUrl(workspaceChatUrl);
  const docsHref = safeExternalHttpUrl(workspaceDocsUrl);
  const onlineDevices = networkState?.devices.filter((d) => d.online).length ?? 0;
  const totalDevices = networkState?.devices.length ?? 0;
  const workingBots = botsState?.fleetSummary.workingBots ?? 0;
  const totalBots = botsState?.fleetSummary.totalBots ?? 0;
  const needsYouCount = botsState?.needsYou.length ?? 0;

  return (
    <header className="glass-panel z-30 flex items-center justify-between gap-2 rounded-3xl px-3 py-2 sm:px-4">
      <div className="flex min-w-0 items-center gap-2 sm:gap-3">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--accent)] font-display text-xs font-bold text-slate-950 shadow-sm">
            HC
          </div>
          <div className="hidden xl:block">
            <div className="font-display text-sm font-semibold leading-tight">
              Homelab Command Center
            </div>
            <div className="text-[10px] text-[var(--muted)]">
              {networkState?.tailscale.tailnet || "Private Self-Hosted Deck"}
            </div>
          </div>
        </div>

        <nav
          aria-label="Primary sections"
          className="chip-surface inline-flex shrink-0 rounded-full p-0.5 text-xs"
        >
          <button
            type="button"
            data-testid="nav-network"
            onClick={() => setDomain("network")}
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-medium transition sm:gap-1.5 sm:px-3 ${
              domain === "network"
                ? "bg-[var(--accent)] text-slate-950"
                : "text-[var(--text-soft)] hover:text-[var(--text)]"
            }`}
          >
            <Network className="h-3.5 w-3.5 shrink-0" />
            Network
          </button>
          <button
            type="button"
            data-testid="nav-bots"
            onClick={() => setDomain("bots")}
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-medium transition sm:gap-1.5 sm:px-3 ${
              domain === "bots"
                ? "bg-[var(--accent)] text-slate-950"
                : "text-[var(--text-soft)] hover:text-[var(--text)]"
            }`}
          >
            <Bot className="h-3.5 w-3.5 shrink-0" />
            Bots
            {needsYouCount > 0 ? (
              <span className="rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold leading-none text-slate-950">
                {needsYouCount}
              </span>
            ) : null}
          </button>
          <button
            type="button"
            data-testid="nav-setup"
            onClick={() => setDomain("setup")}
            aria-label="Setup"
            className={`inline-flex items-center gap-1 rounded-full px-2 py-1 font-medium transition sm:gap-1.5 sm:px-3 ${
              domain === "setup"
                ? "bg-[var(--accent)] text-slate-950"
                : "text-[var(--text-soft)] hover:text-[var(--text)]"
            }`}
          >
            <Settings className="h-3.5 w-3.5 shrink-0" />
            <span className="hidden sm:inline">Setup</span>
          </button>
        </nav>
      </div>

      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
        {isDemo ? (
          <button
            type="button"
            onClick={() => setDomain("setup")}
            title="Running in Demo Mode — click to switch to Live Mode in Setup"
            className="hidden items-center gap-1 rounded-full border border-amber-400/40 bg-amber-400/15 px-2.5 py-1 text-[11px] font-semibold text-amber-200 sm:inline-flex"
          >
            <Sparkles className="h-3 w-3" />
            <span>Demo Mode</span>
          </button>
        ) : null}

        <div className="hidden items-center gap-1.5 text-[11px] lg:flex">
          <span className="chip-surface rounded-full px-2.5 py-1 font-mono">
            {onlineDevices}/{totalDevices} nodes
          </span>
          <span className="chip-surface rounded-full px-2.5 py-1 font-mono">
            {workingBots}/{totalBots} bots
          </span>
        </div>

        <button
          type="button"
          data-testid="open-command-palette"
          onClick={() => setPaletteOpen(true)}
          title="Command Palette (Ctrl/Cmd + K)"
          className="chip-surface inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs hover:border-[var(--accent)]"
        >
          <Search className="h-3.5 w-3.5 text-[var(--accent)]" />
          <span className="hidden text-[var(--muted)] md:inline">Search…</span>
          <kbd className="hidden rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] md:inline">
            ⌘K
          </kbd>
        </button>

        {chatHref ? (
          <a
            href={chatHref}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="topbar-chat-link"
            title="Workspace Chat"
            aria-label="Workspace Chat"
            className="chip-surface hidden rounded-full p-1.5 hover:border-[var(--accent)] md:inline-flex"
          >
            <MessageSquare className="h-3.5 w-3.5" />
          </a>
        ) : null}

        {docsHref ? (
          <a
            href={docsHref}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="topbar-docs-link"
            title="Workspace Docs & Runbooks"
            aria-label="Workspace Docs & Runbooks"
            className="chip-surface hidden rounded-full p-1.5 hover:border-[var(--accent)] md:inline-flex"
          >
            <BookOpen className="h-3.5 w-3.5" />
          </a>
        ) : null}

        <label
          title="Theme"
          className="chip-surface hidden items-center gap-1 rounded-full px-2.5 py-1.5 text-xs sm:inline-flex"
        >
          <Palette className="h-3.5 w-3.5 text-[var(--accent)]" />
          <select
            aria-label="Theme selector"
            data-testid="theme-select"
            value={theme}
            onChange={(e) => setTheme(e.target.value as ThemeId)}
            className="bg-transparent text-xs outline-none"
          >
            {THEME_IDS.map((id) => (
              <option key={id} value={id} className="bg-slate-900 text-slate-100">
                {THEMES[id].label}
              </option>
            ))}
          </select>
        </label>

        <button
          type="button"
          onClick={() => setTvMode(true)}
          title="TV Wallboard Mode"
          className="chip-surface hidden rounded-full p-1.5 hover:border-[var(--accent)] sm:inline-flex"
          aria-label="TV Wallboard Mode"
        >
          <Monitor className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={onLogout}
          title="Sign out"
          aria-label="Sign out"
          className="chip-surface rounded-full p-1.5 hover:border-rose-400/50"
        >
          <LogOut className="h-3.5 w-3.5" />
        </button>
      </div>
    </header>
  );
}
