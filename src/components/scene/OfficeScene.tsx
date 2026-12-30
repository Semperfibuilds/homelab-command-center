// SPDX-License-Identifier: MIT
"use client";

import { useGLTF } from "@react-three/drei";
import { useThree } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import { EMPTY_BOTS } from "@/lib/empty";
import { botPositionsFromLayout, buildOfficeLayout, workstationByBotId } from "@/lib/office-layout";
import { useCommandCenter } from "@/store/command-center";
import { OFFICE_ASSETS } from "./assets";
import { BotFleetLayer } from "./BotFleetLayer";
import { CameraRig } from "./CameraRig";
import { OfficeArchitecture } from "./OfficeArchitecture";
import { PostFX } from "./PostFX";
import { Workstation } from "./Workstation";
import { ZoneLabels, type ScreenLabelBox } from "./ZoneLabels";

useGLTF.preload(OFFICE_ASSETS.robot);
useGLTF.preload(OFFICE_ASSETS.deskWalnut);
useGLTF.preload(OFFICE_ASSETS.deskStanding);
useGLTF.preload(OFFICE_ASSETS.deskWhite);
useGLTF.preload(OFFICE_ASSETS.chairMesh);
useGLTF.preload(OFFICE_ASSETS.chairExecutive);
useGLTF.preload(OFFICE_ASSETS.conferenceTable);
useGLTF.preload(OFFICE_ASSETS.sofaCognac);

export function OfficeScene() {
  const bots = useCommandCenter((s) => s.botsState?.bots) ?? EMPTY_BOTS;
  const divisions = useCommandCenter((s) => s.botsState?.divisions);
  const quality = useCommandCenter((s) => s.quality);
  const size = useThree((state) => state.size);
  const phone = size.width < 768 || size.width / Math.max(size.height, 1) < 0.85;

  const layout = useMemo(
    () => buildOfficeLayout(bots, divisions ?? [], { portrait: phone }),
    [bots, divisions, phone],
  );
  const stations = useMemo(() => workstationByBotId(layout), [layout]);
  const fallbackPositions = useMemo(() => botPositionsFromLayout(layout), [layout]);
  const livePositionsRef = useRef<Record<string, [number, number, number]>>({});
  const zoneBoxesRef = useRef<ScreenLabelBox[]>([]);

  return (
    <>
      <CameraRig
        layout={layout}
        positions={fallbackPositions}
        livePositionsRef={livePositionsRef}
      />
      <OfficeArchitecture layout={layout} quality={quality} phone={phone} />
      <ZoneLabels layout={layout} zoneBoxesRef={zoneBoxesRef} />
      {bots.map((bot) => {
        const station = stations[bot.id];
        if (!station) return null;
        return (
          <Workstation
            key={bot.id}
            bot={bot}
            station={station}
            quality={quality}
          />
        );
      })}
      <BotFleetLayer
        bots={bots}
        layout={layout}
        stations={stations}
        quality={quality}
        phone={phone}
        livePositionsRef={livePositionsRef}
        zoneBoxesRef={zoneBoxesRef}
      />
      <PostFX quality={quality} />
    </>
  );
}
