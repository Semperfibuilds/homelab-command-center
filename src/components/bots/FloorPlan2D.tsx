// SPDX-License-Identifier: MIT
"use client";

import { useMemo } from "react";
import { EMPTY_BOTS } from "@/lib/empty";
import { buildOfficeLayout, workstationByBotId } from "@/lib/office-layout";
import { useCommandCenter } from "@/store/command-center";
import { statusColor } from "../scene/textures";

export function FloorPlan2D({ fallbackReason }: { fallbackReason?: string }) {
  const bots = useCommandCenter((s) => s.botsState?.bots) ?? EMPTY_BOTS;
  const rawDivisions = useCommandCenter((s) => s.botsState?.divisions);
  const selectedBotId = useCommandCenter((s) => s.selectedBotId);
  const selectBot = useCommandCenter((s) => s.selectBot);

  const layout = useMemo(() => buildOfficeLayout(bots, rawDivisions ?? []), [bots, rawDivisions]);
  const stations = useMemo(() => workstationByBotId(layout), [layout]);

  const { minX, maxX, minZ, maxZ } = layout.bounds;
  const width = maxX - minX;
  const depth = maxZ - minZ;

  return (
    <div className="relative flex h-full w-full flex-col items-center justify-center bg-[#060d1f] p-4">
      {fallbackReason ? (
        <div className="mb-2 rounded-full border border-white/15 bg-black/50 px-3 py-1 text-[11px] text-slate-300">
          {fallbackReason}
        </div>
      ) : null}
      <svg
        viewBox={`${minX - 1} ${minZ - 1} ${width + 2} ${depth + 2}`}
        className="h-full max-h-[680px] w-full max-w-[1100px]"
        role="img"
        aria-label="2D Office Floor Plan"
      >
        <rect
          x={minX}
          y={minZ}
          width={width}
          height={depth}
          rx={0.5}
          fill="#0c1528"
          stroke="rgba(148,163,184,0.35)"
          strokeWidth={0.14}
        />

        {/* Shared zones */}
        {[
          { label: "Conference Room", zone: layout.conferenceRoom, color: "#94a3b8" },
          { label: "Lounge", zone: layout.lounge, color: "#d97706" },
          { label: "Coffee Bar", zone: layout.coffeeBar, color: "#c8a35f" },
        ].map(({ label, zone, color }) => (
          <g key={label}>
            <rect
              x={zone.origin[0] - zone.width / 2}
              y={zone.origin[2] - zone.depth / 2}
              width={zone.width}
              height={zone.depth}
              rx={0.25}
              fill="rgba(255,255,255,0.04)"
              stroke={color}
              strokeOpacity={0.45}
              strokeWidth={0.08}
            />
            <text
              x={zone.origin[0]}
              y={zone.origin[2]}
              textAnchor="middle"
              fill={color}
              fontSize={0.52}
              fontWeight={600}
            >
              {label}
            </text>
          </g>
        ))}

        {/* Division sectors */}
        {layout.sectors.map((sector) => (
          <g key={sector.id}>
            <rect
              x={sector.origin[0] - sector.width / 2}
              y={sector.origin[2] - sector.depth / 2}
              width={sector.width}
              height={sector.depth}
              rx={0.3}
              fill={`${sector.color}16`}
              stroke={sector.color}
              strokeOpacity={0.5}
              strokeWidth={0.09}
            />
            <text
              x={sector.origin[0]}
              y={sector.origin[2] - sector.depth / 2 + 0.65}
              textAnchor="middle"
              fill="#e2e8f0"
              fontSize={0.52}
              fontWeight={700}
            >
              {sector.name}
            </text>
          </g>
        ))}

        {/* Bots */}
        {bots.map((bot) => {
          const st = stations[bot.id];
          if (!st) return null;
          const isSelected = selectedBotId === bot.id;
          return (
            <g
              key={bot.id}
              onClick={() => selectBot(bot.id, true)}
              className="cursor-pointer"
            >
              <circle
                cx={st.chair[0]}
                cy={st.chair[2]}
                r={isSelected ? 0.52 : 0.36}
                fill={statusColor(bot.status)}
                stroke={isSelected ? "#ffffff" : "#0b1120"}
                strokeWidth={isSelected ? 0.14 : 0.08}
              />
              <text
                x={st.chair[0]}
                y={st.chair[2] + 0.82}
                textAnchor="middle"
                fill="#e2e8f0"
                fontSize={0.4}
                fontWeight={600}
              >
                {bot.name.slice(0, 14)}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
