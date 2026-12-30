// SPDX-License-Identifier: MIT
"use client";

import { Search, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  type CommandItem,
  filterCommandItems,
  safeExternalHttpUrl,
} from "@/lib/command-palette";
import { THEME_IDS, THEMES } from "@/lib/themes";
import type { BotsViewId, DomainId, NetworkViewId, ThemeId } from "@/lib/types";
import { useCommandCenter } from "@/store/command-center";

type PaletteAction =
  | { type: "domain"; domain: DomainId }
  | { type: "network_view"; view: NetworkViewId }
  | { type: "bots_view"; view: BotsViewId }
  | { type: "device"; deviceId: string }
  | { type: "bot"; botId: string }
  | { type: "theme"; themeId: ThemeId }
  | { type: "tv_mode" }
  | { type: "external_url"; url: string };

interface PaletteCommand extends CommandItem {
  action: PaletteAction;
}

export function CommandPalette() {
  const open = useCommandCenter((s) => s.paletteOpen);
  const setOpen = useCommandCenter((s) => s.setPaletteOpen);
  const networkState = useCommandCenter((s) => s.networkState);
  const botsState = useCommandCenter((s) => s.botsState);
  const setDomain = useCommandCenter((s) => s.setDomain);
  const setNetworkView = useCommandCenter((s) => s.setNetworkView);
  const setBotsView = useCommandCenter((s) => s.setBotsView);
  const setTheme = useCommandCenter((s) => s.setTheme);
  const selectDevice = useCommandCenter((s) => s.selectDevice);
  const selectBot = useCommandCenter((s) => s.selectBot);
  const setTvMode = useCommandCenter((s) => s.setTvMode);
  const workspaceChatUrl = useCommandCenter((s) => s.workspaceChatUrl);
  const workspaceDocsUrl = useCommandCenter((s) => s.workspaceDocsUrl);

  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen(!useCommandCenter.getState().paletteOpen);
      } else if (e.key === "Escape" && useCommandCenter.getState().paletteOpen) {
        e.preventDefault();
        setOpen(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [setOpen]);

  useEffect(() => {
    if (open) {
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  function closePalette() {
    setQuery("");
    setActiveIndex(0);
    setOpen(false);
  }

  const items = useMemo<PaletteCommand[]>(() => {
    const list: PaletteCommand[] = [
      { id: "nav-net-map", group: "Views", label: "Network Topology (3D / 2D)", sub: "Tailnet graph and Neural Core", action: { type: "network_view", view: "topology" } },
      { id: "nav-net-dev", group: "Views", label: "Devices & Host Vitals", sub: "CPU/RAM sparklines, ping, Ollama", action: { type: "network_view", view: "devices" } },
      { id: "nav-net-ops", group: "Views", label: "Ops & Speed Tests", sub: "Quick/Fiber speed test, uptime, push", action: { type: "network_view", view: "ops" } },
      { id: "nav-net-term", group: "Views", label: "2FA Diagnostic Console", sub: "TOTP-protected allowlisted host commands", action: { type: "network_view", view: "terminal" } },
      { id: "nav-bots-office", group: "Views", label: "Bots 3D Office", sub: "Manhattan penthouse floor with walking bots", action: { type: "bots_view", view: "office" } },
      { id: "nav-bots-needs", group: "Views", label: "Needs Your Input", sub: "Decisions and blockers waiting on you", action: { type: "bots_view", view: "needs" } },
      { id: "nav-bots-mail", group: "Views", label: "Inter-Bot Mailbox", sub: "Handoffs and briefings between bots", action: { type: "bots_view", view: "mailbox" } },
      { id: "nav-bots-alerts", group: "Views", label: "Unified Alerts", sub: "Combined network and bot alerts", action: { type: "bots_view", view: "alerts" } },
      { id: "nav-setup", group: "Views", label: "Setup & Connections", sub: "Tailscale, Demo/Live mode, bot ingest token", action: { type: "domain", domain: "setup" } },
      { id: "nav-tv", group: "Views", label: "TV Wallboard Mode", sub: "Full-screen status board", action: { type: "tv_mode" } },
    ];

    for (const dev of networkState?.devices ?? []) {
      list.push({
        id: `dev-${dev.id}`,
        group: "Devices",
        label: dev.name,
        sub: `${dev.ip || "local"} · ${dev.os} · ${dev.connection}`,
        keywords: `${dev.hostname} ${dev.subtitle} ${dev.tags.join(" ")}`,
        action: { type: "device", deviceId: dev.id },
      });
    }

    for (const bot of botsState?.bots ?? []) {
      list.push({
        id: `bot-${bot.id}`,
        group: "Bots",
        label: bot.name,
        sub: `${bot.division} · ${bot.currentActivity || bot.title}`,
        keywords: `${bot.slug} ${bot.purpose} ${bot.status}`,
        action: { type: "bot", botId: bot.id },
      });
    }

    const chatUrl = safeExternalHttpUrl(workspaceChatUrl);
    if (chatUrl) {
      list.push({
        id: "link-workspace-chat",
        group: "Links",
        label: "Workspace Chat",
        sub: chatUrl,
        keywords: "chat slack discord workspace team",
        action: { type: "external_url", url: chatUrl },
      });
    }

    const docsUrl = safeExternalHttpUrl(workspaceDocsUrl);
    if (docsUrl) {
      list.push({
        id: "link-workspace-docs",
        group: "Links",
        label: "Workspace Docs & Runbooks",
        sub: docsUrl,
        keywords: "docs wiki runbook documentation workspace",
        action: { type: "external_url", url: docsUrl },
      });
    }

    for (const id of THEME_IDS) {
      list.push({
        id: `theme-${id}`,
        group: "Themes",
        label: `Theme: ${THEMES[id].label}`,
        sub: `Switch visual theme to ${THEMES[id].label}`,
        action: { type: "theme", themeId: id },
      });
    }

    return list;
  }, [networkState?.devices, botsState?.bots, workspaceChatUrl, workspaceDocsUrl]);

  const filtered = useMemo(() => filterCommandItems(items, query), [items, query]);

  function executeItem(item: PaletteCommand) {
    const { action } = item;
    switch (action.type) {
      case "domain":
        setDomain(action.domain);
        break;
      case "network_view":
        setNetworkView(action.view);
        break;
      case "bots_view":
        setBotsView(action.view);
        break;
      case "device":
        setNetworkView("topology");
        selectDevice(action.deviceId);
        break;
      case "bot":
        setBotsView("office");
        selectBot(action.botId, true);
        break;
      case "theme":
        setTheme(action.themeId);
        break;
      case "tv_mode":
        setTvMode(true);
        break;
      case "external_url": {
        const safe = safeExternalHttpUrl(action.url);
        if (safe) {
          window.open(safe, "_blank", "noopener,noreferrer");
        }
        break;
      }
      default: {
        const exhaustive: never = action;
        return exhaustive;
      }
    }
    closePalette();
  }

  if (!open) return null;

  return (
    <div
      data-testid="command-palette"
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/65 p-4 pt-20 backdrop-blur-sm"
      onClick={closePalette}
    >
      <div
        className="glass-panel w-full max-w-xl overflow-hidden rounded-3xl shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b border-white/10 px-4 py-3">
          <Search className="h-4 w-4 text-[var(--accent)]" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActiveIndex((i) => Math.min(filtered.length - 1, i + 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActiveIndex((i) => Math.max(0, i - 1));
              } else if (e.key === "Enter" && filtered[activeIndex]) {
                e.preventDefault();
                executeItem(filtered[activeIndex]);
              }
            }}
            placeholder="Jump to any device, bot, view, or theme…"
            className="w-full bg-transparent text-sm outline-none"
          />
          <button
            type="button"
            onClick={closePalette}
            aria-label="Close command palette"
            className="chip-surface rounded-full p-1"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="scrollbar-thin max-h-96 overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <p className="py-8 text-center text-xs text-[var(--muted)]">
              No matching commands, devices, or bots.
            </p>
          ) : (
            filtered.slice(0, 24).map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => executeItem(item)}
                className={`flex w-full items-center justify-between gap-3 rounded-2xl px-3 py-2 text-left text-xs transition ${
                  idx === activeIndex
                    ? "bg-[var(--accent)]/20 text-[var(--text)]"
                    : "text-[var(--text-soft)] hover:bg-white/5"
                }`}
              >
                <div className="min-w-0">
                  <div className="truncate font-medium">{item.label}</div>
                  {item.sub ? (
                    <div className="truncate text-[11px] text-[var(--muted)]">
                      {item.sub}
                    </div>
                  ) : null}
                </div>
                <span className="chip-surface shrink-0 rounded-full px-2 py-0.5 text-[10px]">
                  {item.group}
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
