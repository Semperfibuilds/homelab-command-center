// SPDX-License-Identifier: MIT
"use client";

import { useCallback, useEffect, useState } from "react";
import type { BotsStateResponse, NetworkState } from "@/lib/types";
import { useCommandCenter } from "@/store/command-center";
import { AlertsView } from "./bots/AlertsView";
import { BotsOfficeView } from "./bots/BotsOfficeView";
import { MailboxView } from "./bots/MailboxView";
import { NeedsYouView } from "./bots/NeedsYouView";
import { CommandPalette } from "./CommandPalette";
import { IconRail } from "./IconRail";
import { DevicesView } from "./network/DevicesView";
import { NetworkTopologyView } from "./network/NetworkTopologyView";
import { OpsView } from "./network/OpsView";
import { TerminalView } from "./network/TerminalView";
import { PanelErrorBoundary } from "./PanelErrorBoundary";
import { PwaRegister } from "./PwaRegister";
import { SetupView, type SetupApiResponse } from "./SetupView";
import { ThemeBoot } from "./ThemeBoot";
import { TopBar } from "./TopBar";
import { TvWallboard } from "./TvWallboard";

export function CommandCenter() {
  const [setupData, setSetupData] = useState<SetupApiResponse | null>(null);
  const domain = useCommandCenter((s) => s.domain);
  const networkView = useCommandCenter((s) => s.networkView);
  const botsView = useCommandCenter((s) => s.botsView);
  const networkState = useCommandCenter((s) => s.networkState);
  const applyNetworkState = useCommandCenter((s) => s.applyNetworkState);
  const applyBotsResponse = useCommandCenter((s) => s.applyBotsResponse);
  const setAssistantLaunchUrl = useCommandCenter((s) => s.setAssistantLaunchUrl);

  const loadData = useCallback(async () => {
    const [netRes, botRes, setupRes] = await Promise.all([
      fetch("/api/network/state", { cache: "no-store" }),
      fetch("/api/bots/state", { cache: "no-store" }),
      fetch("/api/setup", { cache: "no-store" }),
    ]);

    if (netRes.status === 401 || botRes.status === 401) {
      window.location.reload();
      return;
    }

    if (netRes.ok) {
      applyNetworkState((await netRes.json()) as NetworkState);
    }
    if (botRes.ok) {
      applyBotsResponse((await botRes.json()) as BotsStateResponse);
    }
    if (setupRes.ok) {
      const payload = (await setupRes.json()) as SetupApiResponse;
      setSetupData(payload);
      setAssistantLaunchUrl(payload.config.assistantLaunchUrl || "");
    }
  }, [applyNetworkState, applyBotsResponse, setAssistantLaunchUrl]);

  useEffect(() => {
    const initial = window.setTimeout(() => {
      void loadData();
    }, 0);
    const timer = window.setInterval(() => {
      void loadData();
    }, 15_000);
    return () => {
      window.clearTimeout(initial);
      window.clearInterval(timer);
    };
  }, [loadData]);

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.reload();
  }

  async function switchDemoMode() {
    await fetch("/api/setup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ demoMode: true }),
    });
    await loadData();
  }

  return (
    <>
      <ThemeBoot />
      <PwaRegister />
      <CommandPalette />
      <TvWallboard />

      <div className="flex h-dvh w-full flex-col gap-3 overflow-hidden p-2.5 pb-16 sm:p-3 md:pb-3">
        <TopBar onLogout={() => void handleLogout()} />

        <div className="flex min-h-0 flex-1 gap-3 overflow-hidden">
          <IconRail />

          <main className="min-h-0 min-w-0 flex-1 overflow-hidden">
            {domain === "network" ? (
              <PanelErrorBoundary label="Network">
                {!networkState ? (
                  <div className="glass-panel flex h-full items-center justify-center rounded-3xl text-xs text-[var(--muted)]">
                    Loading network telemetry…
                  </div>
                ) : networkView === "topology" ? (
                  <NetworkTopologyView state={networkState} />
                ) : networkView === "devices" ? (
                  <DevicesView state={networkState} />
                ) : networkView === "ops" ? (
                  <OpsView state={networkState} onRefresh={() => void loadData()} />
                ) : (
                  <TerminalView />
                )}
              </PanelErrorBoundary>
            ) : domain === "bots" ? (
              <PanelErrorBoundary label="Bots">
                {botsView === "office" ? (
                  <BotsOfficeView onSwitchDemo={() => void switchDemoMode()} />
                ) : botsView === "needs" ? (
                  <NeedsYouView />
                ) : botsView === "mailbox" ? (
                  <MailboxView />
                ) : (
                  <AlertsView onRefreshNetwork={() => void loadData()} />
                )}
              </PanelErrorBoundary>
            ) : (
              <PanelErrorBoundary label="Setup">
                <SetupView data={setupData} onReload={() => void loadData()} />
              </PanelErrorBoundary>
            )}
          </main>
        </div>
      </div>
    </>
  );
}
