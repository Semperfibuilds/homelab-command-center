// SPDX-License-Identifier: MIT
"use client";

import { Info, Map as MapIcon, RotateCcw, Sparkles, X } from "lucide-react";
import { useState } from "react";
import type { QualityLevel } from "@/lib/types";
import { useCommandCenter } from "@/store/command-center";
import { OFFICE_ASSET_CREDITS } from "../scene/assets";

const PRESETS: { id: string; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "command", label: "Command" },
  { id: "engineering", label: "Engineering" },
  { id: "operations", label: "Operations" },
  { id: "analytics", label: "Analytics" },
  { id: "sentinel", label: "Security" },
  { id: "studio", label: "Studio" },
  { id: "conference", label: "Boardroom" },
  { id: "lounge", label: "Lounge" },
  { id: "coffee", label: "Coffee" },
];

export function SceneToolbar() {
  const [creditsOpen, setCreditsOpen] = useState(false);
  const cameraPreset = useCommandCenter((s) => s.cameraPreset);
  const setCameraPreset = useCommandCenter((s) => s.setCameraPreset);
  const resetCamera = useCommandCenter((s) => s.resetCamera);
  const quality = useCommandCenter((s) => s.quality);
  const setQuality = useCommandCenter((s) => s.setQuality);
  const officeSceneMode = useCommandCenter((s) => s.officeSceneMode);
  const setOfficeSceneMode = useCommandCenter((s) => s.setOfficeSceneMode);

  const is2D = officeSceneMode === "2d";

  return (
    <>
      <div className="pointer-events-none absolute inset-x-3 top-3 z-20 flex flex-wrap items-center justify-between gap-2">
        <div className="pointer-events-auto flex max-w-full items-center gap-1 overflow-x-auto rounded-full border border-white/15 bg-[#081020]/78 p-1 backdrop-blur-md">
          {PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setCameraPreset(p.id)}
              className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                cameraPreset === p.id
                  ? "bg-[var(--accent)] text-slate-950"
                  : "text-slate-200 hover:bg-white/10"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5 rounded-full border border-white/15 bg-[#081020]/78 p-1 text-[11px] backdrop-blur-md">
          <button
            type="button"
            onClick={() => setOfficeSceneMode(is2D ? "3d" : "2d")}
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-medium transition ${
              is2D ? "bg-[var(--accent)] text-slate-950" : "text-slate-200 hover:bg-white/10"
            }`}
          >
            <MapIcon className="h-3 w-3" />
            {is2D ? "3D Office" : "2D Plan"}
          </button>

          <label className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-slate-300">
            <Sparkles className="h-3 w-3 text-[var(--accent)]" />
            <select
              aria-label="3D Quality"
              value={quality}
              onChange={(e) => setQuality(e.target.value as QualityLevel)}
              className="bg-transparent text-[11px] font-medium text-slate-100 outline-none"
            >
              <option value="high" className="bg-slate-900">High</option>
              <option value="balanced" className="bg-slate-900">Balanced</option>
              <option value="low" className="bg-slate-900">Low</option>
            </select>
          </label>

          <button
            type="button"
            onClick={() => resetCamera()}
            title="Reset camera"
            className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-slate-200 hover:bg-white/10"
          >
            <RotateCcw className="h-3 w-3" />
            <span className="hidden sm:inline">Reset</span>
          </button>

          <button
            type="button"
            onClick={() => setCreditsOpen(true)}
            title="3D Asset Credits"
            className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-slate-200 hover:bg-white/10"
          >
            <Info className="h-3 w-3" />
            <span className="hidden sm:inline">Credits</span>
          </button>
        </div>
      </div>

      {creditsOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={() => setCreditsOpen(false)}
        >
          <div
            className="glass-panel max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-3xl p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div>
                <h2 className="font-display text-base font-semibold">3D Office Asset Credits</h2>
                <p className="text-xs text-[var(--muted)]">
                  All bundled 3D models, PBR materials, HDRI, and fonts are locally hosted under open licenses.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreditsOpen(false)}
                className="chip-surface rounded-full p-1.5"
                aria-label="Close credits"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-xs">
              {OFFICE_ASSET_CREDITS.map((item) => (
                <div key={item.category} className="chip-surface rounded-2xl p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold">{item.category}</span>
                    <a
                      href={item.licenseUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-medium text-[var(--accent)]"
                    >
                      {item.license}
                    </a>
                  </div>
                  <p className="mt-1 text-[var(--text-soft)]">Author: {item.author}</p>
                  <p className="mt-1 text-[var(--muted)]">Assets: {item.items}</p>
                  {item.changes ? (
                    <p className="mt-1 text-[11px] text-[var(--muted)]">Changes: {item.changes}</p>
                  ) : null}
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
