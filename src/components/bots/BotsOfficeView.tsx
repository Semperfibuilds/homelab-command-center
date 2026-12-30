// SPDX-License-Identifier: MIT
"use client";

import { Bot as BotIcon, PanelLeft, Plug, Sparkles } from "lucide-react";
import { useState } from "react";
import { useCommandCenter } from "@/store/command-center";
import { BotInspector } from "./BotInspector";
import { FloorPlan2D } from "./FloorPlan2D";
import { OfficeCanvasLoader } from "./OfficeCanvasLoader";
import { RosterPanel } from "./RosterPanel";
import { SceneToolbar } from "./SceneToolbar";

export function BotsOfficeView({ onSwitchDemo }: { onSwitchDemo: () => void }) {
  const [rosterOpen, setRosterOpen] = useState(true);
  const botsState = useCommandCenter((s) => s.botsState);
  const botsSource = useCommandCenter((s) => s.botsSource);
  const selectedBotId = useCommandCenter((s) => s.selectedBotId);
  const selectBot = useCommandCenter((s) => s.selectBot);
  const officeSceneMode = useCommandCenter((s) => s.officeSceneMode);
  const setDomain = useCommandCenter((s) => s.setDomain);

  const botCount = botsState?.bots.length ?? 0;

  if (botCount === 0 && botsSource === "live") {
    return (
      <div className="flex h-full items-center justify-center p-4">
        <div className="glass-panel max-w-lg rounded-3xl p-6 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent)]/15 text-[var(--accent)]">
            <BotIcon className="h-6 w-6" />
          </div>
          <h2 className="mt-4 font-display text-lg font-semibold">
            No bots connected yet
          </h2>
          <p className="mt-2 text-xs leading-relaxed text-[var(--text-soft)]">
            You are in Live mode and no bot telemetry has been pushed to{" "}
            <code className="font-mono text-[var(--accent)]">POST /api/bots/ingest</code>{" "}
            yet. Connect any AI assistant (Grok Bot, ChatGPT, Claude, Gemini, Ollama, or a cron webhook) in Setup, or explore the 30-bot Manhattan penthouse in Demo Mode.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => setDomain("setup")}
              className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-slate-950"
            >
              <Plug className="h-3.5 w-3.5" />
              Open Bot Setup
            </button>
            <button
              type="button"
              onClick={onSwitchDemo}
              className="chip-surface inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-medium hover:border-[var(--accent)]"
            >
              <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" />
              Preview Demo Fleet
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex h-full w-full gap-3 overflow-hidden">
      {rosterOpen ? (
        <div className="hidden h-full w-[280px] shrink-0 lg:block">
          <RosterPanel />
        </div>
      ) : null}

      <div className="glass-panel relative min-h-[380px] flex-1 overflow-hidden rounded-3xl">
        <SceneToolbar />

        <button
          type="button"
          onClick={() => setRosterOpen((v) => !v)}
          className="absolute bottom-3 left-3 z-20 hidden items-center gap-1.5 rounded-full border border-white/15 bg-[#081020]/78 px-3 py-1.5 text-[11px] text-slate-200 backdrop-blur-md hover:border-[var(--accent)] lg:inline-flex"
        >
          <PanelLeft className="h-3.5 w-3.5" />
          {rosterOpen ? "Hide Roster" : "Show Roster"}
        </button>

        {officeSceneMode === "2d" ? <FloorPlan2D /> : <OfficeCanvasLoader />}
      </div>

      {selectedBotId ? (
        <>
          <div
            className="fixed inset-0 z-30 bg-black/55 backdrop-blur-[2px] md:hidden"
            onClick={() => selectBot(null)}
          />
          <div className="fixed inset-x-3 bottom-16 top-16 z-40 md:static md:inset-auto md:z-auto md:h-full md:w-[340px] md:shrink-0">
            <BotInspector />
          </div>
        </>
      ) : null}
    </div>
  );
}
