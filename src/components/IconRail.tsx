// SPDX-License-Identifier: MIT
"use client";

import {
  Activity,
  AlertCircle,
  Bell,
  Building2,
  Cpu,
  Mail,
  Network,
  Terminal,
} from "lucide-react";
import { buildUnifiedAlerts } from "@/lib/alerts";
import { useCommandCenter } from "@/store/command-center";

export function IconRail() {
  const domain = useCommandCenter((s) => s.domain);
  const networkView = useCommandCenter((s) => s.networkView);
  const setNetworkView = useCommandCenter((s) => s.setNetworkView);
  const botsView = useCommandCenter((s) => s.botsView);
  const setBotsView = useCommandCenter((s) => s.setBotsView);
  const botsState = useCommandCenter((s) => s.botsState);
  const networkState = useCommandCenter((s) => s.networkState);

  if (domain === "setup") return null;

  const unreadAlerts = buildUnifiedAlerts({ networkState, botsState }).length;
  const needsYouCount = botsState?.needsYou.length ?? 0;

  const networkItems = [
    { id: "topology" as const, label: "Map", icon: Network },
    { id: "devices" as const, label: "Devices", icon: Cpu },
    { id: "ops" as const, label: "Ops", icon: Activity },
    { id: "terminal" as const, label: "Console", icon: Terminal },
  ];

  const botItems = [
    { id: "office" as const, label: "Office", icon: Building2, badge: 0 },
    { id: "needs" as const, label: "Needs You", icon: AlertCircle, badge: needsYouCount },
    { id: "mailbox" as const, label: "Mailbox", icon: Mail, badge: 0 },
    { id: "alerts" as const, label: "Alerts", icon: Bell, badge: unreadAlerts },
  ];

  return (
    <>
      <nav
        aria-label="Section sub-navigation"
        className="glass-panel hidden w-[68px] shrink-0 flex-col items-center gap-2 rounded-3xl py-3 md:flex"
      >
        {domain === "network"
          ? networkItems.map((item) => {
              const Icon = item.icon;
              const active = networkView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setNetworkView(item.id)}
                  className={`flex w-12 flex-col items-center gap-1 rounded-2xl py-2 text-[10px] font-medium transition ${
                    active
                      ? "bg-[var(--accent)] text-slate-950"
                      : "text-[var(--text-soft)] hover:bg-white/10 hover:text-[var(--text)]"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{item.label}</span>
                </button>
              );
            })
          : botItems.map((item) => {
              const Icon = item.icon;
              const active = botsView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setBotsView(item.id)}
                  className={`relative flex w-12 flex-col items-center gap-1 rounded-2xl py-2 text-[10px] font-medium transition ${
                    active
                      ? "bg-[var(--accent)] text-slate-950"
                      : "text-[var(--text-soft)] hover:bg-white/10 hover:text-[var(--text)]"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span className="truncate">{item.label}</span>
                  {item.badge > 0 ? (
                    <span className="absolute right-1 top-1 rounded-full bg-amber-400 px-1 text-[9px] font-bold text-slate-950">
                      {item.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
      </nav>

      <nav
        aria-label="Mobile section sub-navigation"
        className="glass-panel fixed inset-x-3 bottom-2 z-30 flex items-center justify-around rounded-2xl px-2 py-1.5 md:hidden"
      >
        {domain === "network"
          ? networkItems.map((item) => {
              const Icon = item.icon;
              const active = networkView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setNetworkView(item.id)}
                  className={`flex flex-1 flex-col items-center gap-0.5 rounded-xl py-1 text-[10px] font-medium ${
                    active ? "bg-[var(--accent)] text-slate-950" : "text-[var(--text-soft)]"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{item.label}</span>
                </button>
              );
            })
          : botItems.map((item) => {
              const Icon = item.icon;
              const active = botsView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setBotsView(item.id)}
                  className={`relative flex flex-1 flex-col items-center gap-0.5 rounded-xl py-1 text-[10px] font-medium ${
                    active ? "bg-[var(--accent)] text-slate-950" : "text-[var(--text-soft)]"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{item.label}</span>
                  {item.badge > 0 ? (
                    <span className="absolute right-3 top-0.5 rounded-full bg-amber-400 px-1 text-[9px] font-bold text-slate-950">
                      {item.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
      </nav>
    </>
  );
}
