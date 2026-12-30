// SPDX-License-Identifier: MIT
"use client";

import { useEffect, useMemo } from "react";
import { shortBotName } from "@/lib/divisions";
import type { ChairStyle, DeskStyle, WorkstationLayout } from "@/lib/office-layout";
import type { QualityLevel } from "@/lib/quality";
import type { Bot } from "@/lib/types";
import { OFFICE_ASSETS } from "./assets";
import { GltfProp } from "./GltfProp";
import { createMonitorTexture, statusColor } from "./textures";

function deskConfig(style: DeskStyle): { url: string; topY: number; scale: [number, number, number] } {
  switch (style) {
    case "walnut":
      return { url: OFFICE_ASSETS.deskWalnut, topY: 0.762, scale: [0.96, 1, 0.96] };
    case "executive_l":
      return { url: OFFICE_ASSETS.deskExecutiveL, topY: 0.76, scale: [0.96, 1, 0.92] };
    case "standing":
      return { url: OFFICE_ASSETS.deskStanding, topY: 0.725, scale: [0.96, 1, 0.94] };
    case "white":
      return { url: OFFICE_ASSETS.deskWhite, topY: 0.762, scale: [1.04, 1, 1.02] };
    case "metal":
      return { url: OFFICE_ASSETS.deskMetal, topY: 0.785, scale: [0.88, 1, 0.9] };
    default: {
      const exhaustive: never = style;
      return exhaustive;
    }
  }
}

function chairConfig(style: ChairStyle): { url: string; scale: number } {
  switch (style) {
    case "executive":
      return { url: OFFICE_ASSETS.chairExecutive, scale: 0.98 };
    case "mesh":
      return { url: OFFICE_ASSETS.chairMesh, scale: 0.98 };
    case "white_task":
      return { url: OFFICE_ASSETS.chairWhiteTask, scale: 1.0 };
    default: {
      const exhaustive: never = style;
      return exhaustive;
    }
  }
}

export function Workstation({
  bot,
  station,
  quality,
}: {
  bot: Bot;
  station: WorkstationLayout;
  quality: QualityLevel;
}) {
  const texture = useMemo(
    () =>
      createMonitorTexture({
        name: shortBotName(bot.name),
        status: bot.status,
        completionPct: bot.completionPct,
        accent: bot.color || "#38bdf8",
        lead: station.isLead,
      }),
    [bot.name, bot.status, bot.completionPct, bot.color, station.isLead],
  );

  useEffect(() => {
    return () => {
      texture?.dispose();
    };
  }, [texture]);

  const desk = deskConfig(station.deskStyle);
  const chair = chairConfig(station.chairStyle);
  const glow = statusColor(bot.status);
  const seed = station.clutterSeed;
  const hasLaptop = seed % 3 === 0;
  const hasCup = seed % 2 === 0;
  const hasNotebook = seed % 3 === 1;
  const hasSmallPlant = seed % 5 === 0;
  const hasPapers = seed % 4 === 2;
  const hasTrash = seed % 3 === 0;
  const showDetailClutter = quality !== "low";
  const topY = desk.topY;

  return (
    <group position={station.desk} rotation={[0, station.facing, 0]}>
      <GltfProp
        url={desk.url}
        position={[0, 0, 0]}
        scale={desk.scale}
        castShadow={quality !== "low"}
      />

      <Monitor
        x={station.isLead ? -0.32 : 0}
        topY={topY}
        angle={station.isLead ? 0.14 : 0}
        texture={texture}
        lead={station.isLead}
        paused={bot.status === "paused"}
      />
      {station.isLead ? (
        <Monitor
          x={0.32}
          topY={topY}
          angle={-0.14}
          texture={texture}
          lead
          paused={bot.status === "paused"}
        />
      ) : null}

      {showDetailClutter ? (
        <>
          <GltfProp
            url={OFFICE_ASSETS.keyboard}
            position={[-0.04, topY, 0.12]}
            scale={0.86}
            castShadow={false}
          />
          <GltfProp
            url={OFFICE_ASSETS.mouse}
            position={[0.27, topY, 0.13]}
            scale={0.85}
            castShadow={false}
          />
        </>
      ) : (
        <mesh position={[-0.04, topY + 0.008, 0.12]}>
          <boxGeometry args={[0.38, 0.014, 0.13]} />
          <meshStandardMaterial color="#1d222c" roughness={0.45} metalness={0.3} />
        </mesh>
      )}

      <mesh position={[0, topY + 0.004, 0.25]}>
        <boxGeometry args={[0.22, 0.006, 0.018]} />
        <meshStandardMaterial
          color={glow}
          emissive={glow}
          emissiveIntensity={bot.status === "paused" ? 0.12 : 0.72}
        />
      </mesh>

      {showDetailClutter && hasLaptop && !station.isLead ? (
        <GltfProp
          url={OFFICE_ASSETS.laptop}
          position={[-0.44, topY, 0.04]}
          rotation={[0, 0.42, 0]}
          scale={0.33}
          castShadow={false}
        />
      ) : null}

      {showDetailClutter && hasCup ? (
        <GltfProp
          url={OFFICE_ASSETS.coffeeCup}
          position={[0.46, topY, 0.08]}
          scale={0.14}
          castShadow={false}
        />
      ) : null}

      {showDetailClutter && hasNotebook ? (
        <GltfProp
          url={OFFICE_ASSETS.notebook}
          position={[-0.42, topY, 0.12]}
          rotation={[0, -0.22, 0]}
          scale={0.95}
          castShadow={false}
        />
      ) : null}

      {showDetailClutter && hasPapers ? (
        <GltfProp
          url={OFFICE_ASSETS.papers}
          position={[0.44, topY, -0.06]}
          rotation={[0, 0.18, 0]}
          scale={0.9}
          castShadow={false}
        />
      ) : null}

      {showDetailClutter && hasSmallPlant ? (
        <GltfProp
          url={OFFICE_ASSETS.plantSmall}
          position={[-0.5, topY, -0.14]}
          scale={0.9}
          castShadow={false}
        />
      ) : null}

      {station.isLead ? (
        <GltfProp
          url={OFFICE_ASSETS.lamp}
          position={[-0.58, topY, -0.14]}
          scale={0.76}
          castShadow={false}
        />
      ) : null}

      {showDetailClutter && hasTrash ? (
        <GltfProp
          url={OFFICE_ASSETS.trashBin}
          position={[0.62, 0, -0.08]}
          scale={0.72}
          castShadow={false}
        />
      ) : null}

      <GltfProp
        url={chair.url}
        position={[0, 0, 0.58]}
        rotation={[0, Math.PI, 0]}
        scale={chair.scale}
        castShadow={quality !== "low"}
      />
    </group>
  );
}

function Monitor({
  x,
  topY,
  angle = 0,
  texture,
  lead,
  paused,
}: {
  x: number;
  topY: number;
  angle?: number;
  texture: ReturnType<typeof createMonitorTexture>;
  lead: boolean;
  paused: boolean;
}) {
  const w = lead ? 0.62 : 0.72;
  return (
    <group position={[x, topY, -0.18]} rotation={[0, angle, 0]}>
      <mesh position={[0, 0.007, 0]} castShadow>
        <boxGeometry args={[0.18, 0.014, 0.14]} />
        <meshStandardMaterial color="#252d3b" metalness={0.7} roughness={0.28} />
      </mesh>
      <mesh position={[0, 0.14, -0.025]} castShadow>
        <boxGeometry args={[0.048, 0.27, 0.038]} />
        <meshStandardMaterial color="#333e50" metalness={0.72} roughness={0.26} />
      </mesh>
      <mesh position={[0, 0.36, 0]} castShadow>
        <boxGeometry args={[w, 0.41, 0.022]} />
        <meshStandardMaterial color="#0d1320" metalness={0.58} roughness={0.24} />
      </mesh>
      <mesh position={[0, 0.36, 0.013]}>
        <planeGeometry args={[w - 0.032, 0.36]} />
        <meshStandardMaterial
          map={texture ?? undefined}
          emissive="#ffffff"
          emissiveMap={texture ?? undefined}
          emissiveIntensity={paused ? 0.18 : 0.88}
          roughness={0.2}
        />
      </mesh>
    </group>
  );
}
