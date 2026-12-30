// SPDX-License-Identifier: MIT
"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { HomelabDevice, TopologyLayout, TopologyPosition } from "@/lib/types";

function edgeColor(dev: HomelabDevice): string {
  if (!dev.online) return "#64748b";
  if (dev.connection === "relay") return "#f59e0b";
  if (dev.connection === "lan") return "#8b6cff";
  return "#26e2d0";
}

function defaultPosFor(devices: HomelabDevice[]): Record<string, TopologyPosition> {
  const out: Record<string, TopologyPosition> = {};
  const nonSelf = devices.filter((d) => !d.isSelf);
  const selfDev = devices.find((d) => d.isSelf);
  if (selfDev) out[selfDev.id] = { x: 460, y: 260 };
  nonSelf.forEach((d, idx) => {
    const ang = (idx / Math.max(nonSelf.length, 1)) * Math.PI * 2 - Math.PI / 2;
    out[d.id] = {
      x: Math.round(460 + Math.cos(ang) * 280),
      y: Math.round(260 + Math.sin(ang) * 170),
    };
  });
  return out;
}

export function TopologyMap2D({
  devices,
  topology,
  selectedDeviceId,
  onSelectDevice,
}: {
  devices: HomelabDevice[];
  topology: TopologyLayout;
  selectedDeviceId: string | null;
  onSelectDevice: (id: string) => void;
}) {
  const [overrides, setOverrides] = useState<Record<string, TopologyPosition>>({});
  const [savedRevision, setSavedRevision] = useState<number>(topology.revision);
  const [saveStatus, setSaveStatus] = useState<"saved" | "saving" | "error" | "idle">("idle");
  const [saveError, setSaveError] = useState<string | null>(null);
  const revisionRef = useRef<number>(topology.revision);
  const draggingIdRef = useRef<string | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const lastSavedSigRef = useRef<string>(JSON.stringify(topology.positions));

  // Sync revision & baseline positions when polling delivers a newer layout from the server.
  // Never calls persistPositions, preserving zero idle autosaves.
  useEffect(() => {
    if (topology.revision > revisionRef.current) {
      revisionRef.current = topology.revision;
      if (!draggingIdRef.current) {
        lastSavedSigRef.current = JSON.stringify(topology.positions);
      }
    }
  }, [topology.revision, topology.positions]);

  const positions = useMemo<Record<string, TopologyPosition>>(
    () => ({
      ...defaultPosFor(devices),
      ...topology.positions,
      ...overrides,
    }),
    [devices, topology.positions, overrides],
  );

  const persistPositions = useCallback(
    async (nextPositions: Record<string, TopologyPosition>) => {
      const sig = JSON.stringify(nextPositions);
      if (sig === lastSavedSigRef.current) return;
      setSaveStatus("saving");
      setSaveError(null);
      try {
        let expectedRevision = revisionRef.current;
        for (let attempt = 0; attempt < 2; attempt += 1) {
          const res = await fetch("/api/network/topology", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              positions: nextPositions,
              expectedRevision,
            }),
          });
          if (res.ok) {
            const data = (await res.json()) as { layout?: TopologyLayout };
            if (data.layout) {
              revisionRef.current = data.layout.revision;
              setSavedRevision(data.layout.revision);
              lastSavedSigRef.current = JSON.stringify(data.layout.positions);
            }
            setSaveStatus("saved");
            setSaveError(null);
            return;
          }
          const data = (await res.json().catch(() => ({}))) as {
            error?: string;
            layout?: TopologyLayout;
          };
          if (res.status === 409 && attempt === 0) {
            if (data.layout && typeof data.layout.revision === "number") {
              revisionRef.current = data.layout.revision;
              setSavedRevision(data.layout.revision);
              expectedRevision = data.layout.revision;
              continue;
            }
          }
          setSaveStatus("error");
          setSaveError(
            typeof data.error === "string" && data.error.trim()
              ? data.error
              : res.status === 409
                ? "Layout conflict; reload to sync"
                : "Failed to save layout",
          );
          return;
        }
      } catch {
        setSaveStatus("error");
        setSaveError("Failed to save layout");
      }
    },
    [],
  );

  const handlePointerMove = (ev: React.PointerEvent<SVGSVGElement>) => {
    const id = draggingIdRef.current;
    const svg = svgRef.current;
    if (!id || !svg) return;
    const rect = svg.getBoundingClientRect();
    const x = Math.round(Math.max(60, Math.min(860, ((ev.clientX - rect.left) / rect.width) * 920)));
    const y = Math.round(Math.max(50, Math.min(480, ((ev.clientY - rect.top) / rect.height) * 520)));
    setOverrides((prev) => ({ ...prev, [id]: { x, y } }));
  };

  const handlePointerUp = () => {
    if (!draggingIdRef.current) return;
    draggingIdRef.current = null;
    void persistPositions(positions);
  };

  const resetLayout = () => {
    const fresh = defaultPosFor(devices);
    setOverrides(fresh);
    void persistPositions(fresh);
  };

  const selfDev = devices.find((d) => d.isSelf) ?? devices[0];
  const centerPos = (selfDev && positions[selfDev.id]) || { x: 460, y: 260 };

  return (
    <div className="relative flex h-full w-full flex-col" data-testid="network-map-2d">
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-2 text-xs">
        <div className="flex flex-wrap items-center gap-3 text-[var(--text-soft)]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#26e2d0]" /> Direct WireGuard
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#f59e0b]" /> DERP Relay
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#8b6cff]" /> LAN Ping
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-slate-500" /> Offline
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={
              saveStatus === "error"
                ? "text-[11px] text-rose-500"
                : "text-[11px] text-[var(--muted)]"
            }
            role={saveStatus === "error" ? "alert" : undefined}
            title={saveStatus === "error" && saveError ? saveError : undefined}
          >
            {saveStatus === "saving"
              ? "Saving layout…"
              : saveStatus === "saved"
                ? `Saved (v${Math.max(savedRevision, topology.revision)})`
                : saveStatus === "error"
                  ? saveError || "Failed to save layout"
                  : "Drag nodes to arrange"}
          </span>
          <button
            type="button"
            onClick={resetLayout}
            className="chip-surface rounded-full px-2.5 py-1 text-[11px] font-medium hover:border-[var(--accent)]"
          >
            Reset layout
          </button>
        </div>
      </div>

      <svg
        ref={svgRef}
        viewBox="0 0 920 520"
        className="h-full w-full select-none touch-none"
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
      >
        <defs>
          <pattern id="hcc-grid" width="40" height="40" patternUnits="userSpaceOnUse">
            <path
              d="M 40 0 L 0 0 0 40"
              fill="none"
              stroke="currentColor"
              strokeOpacity="0.08"
              strokeWidth="1"
            />
          </pattern>
        </defs>
        <rect width="920" height="520" fill="url(#hcc-grid)" />

        {/* Connection links */}
        {devices
          .filter((d) => d.id !== selfDev?.id)
          .map((dev) => {
            const pos = positions[dev.id] ?? { x: 460, y: 260 };
            return (
              <line
                key={`edge-${dev.id}`}
                x1={centerPos.x}
                y1={centerPos.y}
                x2={pos.x}
                y2={pos.y}
                stroke={edgeColor(dev)}
                strokeWidth={dev.id === selectedDeviceId ? 2.6 : 1.7}
                strokeDasharray={dev.connection === "relay" ? "6 4" : dev.online ? undefined : "3 5"}
                strokeOpacity={dev.online ? 0.72 : 0.35}
              />
            );
          })}

        {/* Device nodes */}
        {devices.map((dev) => {
          const pos = positions[dev.id] ?? { x: 460, y: 260 };
          const selected = dev.id === selectedDeviceId;
          const color = edgeColor(dev);
          return (
            <g
              key={dev.id}
              transform={`translate(${pos.x}, ${pos.y})`}
              className="cursor-grab active:cursor-grabbing"
              onPointerDown={(ev) => {
                ev.stopPropagation();
                draggingIdRef.current = dev.id;
              }}
              onClick={(ev) => {
                ev.stopPropagation();
                onSelectDevice(dev.id);
              }}
            >
              <rect
                x={-68}
                y={-28}
                width={136}
                height={56}
                rx={14}
                fill="var(--glass-strong)"
                stroke={selected ? "var(--accent)" : color}
                strokeWidth={selected ? 2.4 : 1.3}
              />
              <circle cx={-50} cy={-7} r={5} fill={color} />
              <text
                x={-38}
                y={-3}
                fill="var(--text)"
                fontSize={12}
                fontWeight={600}
              >
                {dev.name.slice(0, 16)}
              </text>
              <text
                x={-50}
                y={15}
                fill="var(--muted)"
                fontSize={10}
                fontFamily="monospace"
              >
                {dev.ip}
                {dev.latencyMs !== null ? ` · ${dev.latencyMs}ms` : ""}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
