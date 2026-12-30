// SPDX-License-Identifier: MIT
"use client";

import { AlertTriangle, RefreshCw, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { BotsStateResponse, NetworkState } from "@/lib/types";
import { useCommandCenter } from "@/store/command-center";
import { AlertsView } from "./bots/AlertsView";
import { BotsOfficeView } from "./bots/BotsOfficeView";
import { MailboxView } from "./bots/MailboxView";
import { NeedsYouView } from "./bots/NeedsYouView";
import { RosterPanel } from "./bots/RosterPanel";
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
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [dismissedError, setDismissedError] = useState<string | null>(null);
  const domain = useCommandCenter((s) => s.domain);
  const networkView = useCommandCenter((s) => s.networkView);
  const botsView = useCommandCenter((s) => s.botsView);
  const networkState = useCommandCenter((s) => s.networkState);
  const networkLoading = useCommandCenter((s) => s.networkLoading);
  const networkError = useCommandCenter((s) => s.networkError);
  const applyNetworkState = useCommandCenter((s) => s.applyNetworkState);
  const setNetworkLoading = useCommandCenter((s) => s.setNetworkLoading);
  const setNetworkError = useCommandCenter((s) => s.setNetworkError);
  const applyBotsResponse = useCommandCenter((s) => s.applyBotsResponse);
  const setBotsLoading = useCommandCenter((s) => s.setBotsLoading);
  const setBotsError = useCommandCenter((s) => s.setBotsError);
  const setAssistantLaunchUrl = useCommandCenter((s) => s.setAssistantLaunchUrl);
  const setWorkspaceChatUrl = useCommandCenter((s) => s.setWorkspaceChatUrl);
  const setWorkspaceDocsUrl = useCommandCenter((s) => s.setWorkspaceDocsUrl);

  const loadData = useCallback(async () => {
    const errors: string[] = [];
    try {
      const [netOutcome, botOutcome, setupOutcome] = await Promise.allSettled([
        fetch("/api/network/state", { cache: "no-store" }),
        fetch("/api/bots/state", { cache: "no-store" }),
        fetch("/api/setup", { cache: "no-store" }),
      ]);

      const netRes = netOutcome.status === "fulfilled" ? netOutcome.value : null;
      const botRes = botOutcome.status === "fulfilled" ? botOutcome.value : null;
      const setupRes = setupOutcome.status === "fulfilled" ? setupOutcome.value : null;

      if (
        netRes?.status === 401 ||
        botRes?.status === 401 ||
        setupRes?.status === 401
      ) {
        window.location.reload();
        return;
      }

      if (!netRes) {
        const msg = "Network telemetry request failed";
        setNetworkError(msg);
        errors.push(msg);
      } else if (!netRes.ok) {
        const msg = `Network telemetry error (HTTP ${netRes.status})`;
        setNetworkError(msg);
        errors.push(msg);
      } else {
        try {
          applyNetworkState((await netRes.json()) as NetworkState);
        } catch {
          const msg = "Invalid network telemetry response";
          setNetworkError(msg);
          errors.push(msg);
        }
      }

      if (!botRes) {
        const msg = "Bot fleet request failed";
        setBotsError(msg);
        errors.push(msg);
      } else if (!botRes.ok) {
        const msg = `Bot fleet error (HTTP ${botRes.status})`;
        setBotsError(msg);
        errors.push(msg);
      } else {
        try {
          applyBotsResponse((await botRes.json()) as BotsStateResponse);
        } catch {
          const msg = "Invalid bot fleet response";
          setBotsError(msg);
          errors.push(msg);
        }
      }

      if (!setupRes) {
        errors.push("Setup configuration request failed");
      } else if (!setupRes.ok) {
        errors.push(`Setup configuration error (HTTP ${setupRes.status})`);
      } else {
        try {
          const payload = (await setupRes.json()) as SetupApiResponse;
          setSetupData(payload);
          setAssistantLaunchUrl(payload.config.assistantLaunchUrl || "");
          setWorkspaceChatUrl(payload.config.workspaceChatUrl || "");
          setWorkspaceDocsUrl(payload.config.workspaceDocsUrl || "");
        } catch {
          errors.push("Invalid setup configuration response");
        }
      }

      if (errors.length > 0) {
        setBannerError(errors.join(" · "));
      } else {
        setBannerError(null);
        setDismissedError(null);
      }
    } catch {
      const msg = "Failed to load command center telemetry";
      setNetworkError(msg);
      setBotsError(msg);
      setBannerError(msg);
    } finally {
      setNetworkLoading(false);
      setBotsLoading(false);
    }
  }, [
    applyNetworkState,
    applyBotsResponse,
    setAssistantLaunchUrl,
    setWorkspaceChatUrl,
    setWorkspaceDocsUrl,
    setNetworkError,
    setNetworkLoading,
    setBotsError,
    setBotsLoading,
  ]);

  const handleRetry = useCallback(() => {
    setDismissedError(null);
    setBannerError(null);
    setNetworkLoading(true);
    setBotsLoading(true);
    void loadData();
  }, [loadData, setNetworkLoading, setBotsLoading]);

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
    try {
      const res = await fetch("/api/auth/logout", { method: "POST" });
      if (!res.ok) {
        setDismissedError(null);
        setBannerError(`Sign out failed (HTTP ${res.status})`);
        return;
      }
      window.location.reload();
    } catch {
      setDismissedError(null);
      setBannerError("Could not reach server to sign out.");
    }
  }

  async function switchDemoMode() {
    try {
      const res = await fetch("/api/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ demoMode: true }),
      });
      if (!res.ok) {
        setDismissedError(null);
        setBannerError(`Failed to switch to Demo Mode (HTTP ${res.status})`);
        return;
      }
      await loadData();
    } catch {
      setDismissedError(null);
      setBannerError("Could not reach server to switch to Demo Mode.");
    }
  }

  const showBanner = Boolean(bannerError && bannerError !== dismissedError);

  return (
    <>
      <ThemeBoot />
      <PwaRegister />
      <CommandPalette />
      <TvWallboard />

      <div className="flex h-dvh w-full flex-col gap-3 overflow-hidden p-2.5 pb-16 sm:p-3 md:pb-3">
        <TopBar onLogout={() => void handleLogout()} />

        {showBanner ? (
          <div
            role="alert"
            data-testid="command-center-error-banner"
            className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-rose-400/40 bg-rose-500/15 px-3.5 py-2 text-xs text-rose-100"
          >
            <div className="flex min-w-0 items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-300" />
              <span className="truncate">{bannerError}</span>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={handleRetry}
                className="inline-flex items-center gap-1 rounded-full bg-rose-400/20 px-2.5 py-1 text-[11px] font-semibold text-rose-50 hover:bg-rose-400/30"
              >
                <RefreshCw className="h-3 w-3" />
                Retry
              </button>
              <button
                type="button"
                aria-label="Dismiss error"
                onClick={() => setDismissedError(bannerError)}
                className="rounded-full p-1 text-rose-200 hover:bg-white/10 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ) : null}

        <div className="flex min-h-0 flex-1 gap-3 overflow-hidden">
          <IconRail />

          <main className="min-h-0 min-w-0 flex-1 overflow-hidden">
            {domain === "network" ? (
              <PanelErrorBoundary label="Network">
                {networkView === "terminal" ? (
                  <TerminalView />
                ) : !networkState ? (
                  <div className="glass-panel flex h-full flex-col items-center justify-center gap-3 rounded-3xl px-4 text-center text-xs text-[var(--muted)]">
                    {networkLoading ? (
                      <span>Loading network telemetry…</span>
                    ) : (
                      <>
                        <AlertTriangle className="h-5 w-5 text-rose-300" />
                        <span className="text-rose-200">
                          {networkError || "Network telemetry is unavailable."}
                        </span>
                        <button
                          type="button"
                          onClick={handleRetry}
                          className="inline-flex items-center gap-1.5 rounded-full border border-rose-400/40 bg-rose-500/15 px-3.5 py-1.5 text-xs font-medium text-rose-100 hover:bg-rose-500/25"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          Retry
                        </button>
                      </>
                    )}
                  </div>
                ) : networkView === "topology" ? (
                  <NetworkTopologyView state={networkState} />
                ) : networkView === "devices" ? (
                  <DevicesView state={networkState} />
                ) : (
                  <OpsView state={networkState} onRefresh={() => void loadData()} />
                )}
              </PanelErrorBoundary>
            ) : domain === "bots" ? (
              <PanelErrorBoundary label="Bots">
                {botsView === "office" ? (
                  <BotsOfficeView onSwitchDemo={() => void switchDemoMode()} />
                ) : botsView === "roster" ? (
                  <RosterPanel />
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
