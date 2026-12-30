// SPDX-License-Identifier: MIT
"use client";

import { Html } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import type { MutableRefObject } from "react";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { OfficeLayout } from "@/lib/office-layout";
import { useCommandCenter } from "@/store/command-center";

export interface ScreenLabelBox {
  id: string;
  x: number;
  y: number;
  halfW: number;
  halfH: number;
}

function compactSectorLabel(name: string): string {
  return name
    .replace(/\s+(Hub|Wing|Bay|Suite|Desk)$/i, "")
    .replace(/^Creative\s+/i, "")
    .trim();
}

export function ZoneLabels({
  layout,
  zoneBoxesRef,
}: {
  layout: OfficeLayout;
  zoneBoxesRef?: MutableRefObject<ScreenLabelBox[]>;
}) {
  const setCameraPreset = useCommandCenter((s) => s.setCameraPreset);
  const cameraPreset = useCommandCenter((s) => s.cameraPreset);
  const size = useThree((state) => state.size);
  const compact = size.width < 768 || size.width / Math.max(size.height, 1) < 0.85;

  const domRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const projVec = useMemo(() => new THREE.Vector3(), []);
  const accumRef = useRef(1);
  const lastCamSigRef = useRef("");

  const allLabels = useMemo(() => {
    const items: {
      id: string;
      presetId: string;
      testId: string;
      label: string;
      color: string;
      position: [number, number, number];
      isShared: boolean;
    }[] = layout.sectors.map((sector) => ({
      id: `sector-${sector.id}`,
      presetId: sector.id,
      testId: `sector-${sector.id}`,
      label: compact ? compactSectorLabel(sector.name) : sector.name,
      color: sector.color,
      position: [
        sector.origin[0],
        compact ? 2.65 : 2.75,
        sector.origin[2] - sector.depth * 0.34,
      ],
      isShared: false,
    }));

    items.push(
      {
        id: "zone-conference",
        presetId: "conference",
        testId: "zone-conference",
        label: compact ? "Boardroom" : "Conference Room",
        color: "#cbd5e1",
        position: [
          layout.conferenceRoom.origin[0],
          3.45,
          layout.conferenceRoom.origin[2] - layout.conferenceRoom.depth * 0.25,
        ],
        isShared: true,
      },
      {
        id: "zone-lounge",
        presetId: "lounge",
        testId: "zone-lounge",
        label: "Lounge",
        color: "#d97706",
        position: [
          layout.lounge.origin[0],
          2.35,
          layout.lounge.origin[2] - layout.lounge.depth * 0.32,
        ],
        isShared: true,
      },
      {
        id: "zone-coffee",
        presetId: "coffee",
        testId: "zone-coffee",
        label: "Coffee Bar",
        color: "#c8a35f",
        position: [
          layout.coffeeBar.origin[0],
          2.55,
          layout.coffeeBar.origin[2] - layout.coffeeBar.depth * 0.34,
        ],
        isShared: true,
      },
    );
    return items;
  }, [layout, compact]);

  useEffect(() => {
    lastCamSigRef.current = "";
    accumRef.current = 1;
  }, [allLabels, cameraPreset, size.width, size.height]);

  useFrame(({ camera, size: liveSize }, delta) => {
    if (cameraPreset !== "overview") {
      if (zoneBoxesRef) zoneBoxesRef.current = [];
      return;
    }

    if (domRefs.current.size === 0) return;

    camera.updateMatrixWorld();
    const camSig = `${camera.position.x.toFixed(2)},${camera.position.y.toFixed(2)},${camera.position.z.toFixed(2)},${camera.quaternion.x.toFixed(3)},${camera.quaternion.y.toFixed(3)},${camera.quaternion.z.toFixed(3)},${liveSize.width}x${liveSize.height},${domRefs.current.size}`;
    const cameraMoved = camSig !== lastCamSigRef.current;

    accumRef.current += delta;
    if (!cameraMoved && accumRef.current < 0.08) return;
    accumRef.current = 0;
    lastCamSigRef.current = camSig;

    const boxes: ScreenLabelBox[] = [];
    const narrowPhone = liveSize.width < 640;
    const padX = narrowPhone ? 6 : 8;
    const topSafe = narrowPhone ? 92 : 52;
    const bottomSafe = narrowPhone ? 20 : 28;

    for (const item of allLabels) {
      const el = domRefs.current.get(item.id);
      if (!el) continue;

      projVec.set(item.position[0], item.position[1], item.position[2]);
      projVec.project(camera);

      const inFront = projVec.z >= -1 && projVec.z <= 1;
      const rawX = (projVec.x * 0.5 + 0.5) * liveSize.width;
      const rawY = (-projVec.y * 0.5 + 0.5) * liveSize.height;
      const halfW = Math.max(22, (el.offsetWidth || (compact ? 60 : 96)) / 2);
      const halfH = Math.max(8, (el.offsetHeight || 18) / 2);

      const nearView =
        inFront &&
        rawX >= padX + halfW * 0.2 &&
        rawX <= liveSize.width - padX - halfW * 0.2 &&
        rawY >= topSafe - 8 &&
        rawY <= liveSize.height - bottomSafe + 8;

      if (!nearView) {
        el.style.opacity = "0";
        el.style.pointerEvents = "none";
        continue;
      }

      const clampedX = THREE.MathUtils.clamp(rawX, halfW + padX, liveSize.width - halfW - padX);
      const clampedY = THREE.MathUtils.clamp(
        rawY,
        topSafe + halfH,
        liveSize.height - bottomSafe - halfH,
      );
      const dx = clampedX - rawX;

      let finalY = clampedY;
      let collided = false;
      for (const prev of boxes) {
        if (
          Math.abs(clampedX - prev.x) < halfW + prev.halfW + 6 &&
          Math.abs(finalY - prev.y) < halfH + prev.halfH + 5
        ) {
          const candidateY = prev.y - (halfH + prev.halfH + 6);
          if (candidateY >= topSafe + halfH && Math.abs(candidateY - rawY) <= 28) {
            finalY = candidateY;
          } else {
            collided = true;
            break;
          }
        }
      }

      if (collided) {
        el.style.opacity = "0";
        el.style.pointerEvents = "none";
        continue;
      }

      const adjDy = finalY - rawY;

      el.style.opacity = "1";
      el.style.pointerEvents = "auto";
      el.style.transform = `translate3d(${dx.toFixed(1)}px, ${adjDy.toFixed(1)}px, 0)`;

      boxes.push({
        id: item.id,
        x: clampedX,
        y: finalY,
        halfW: halfW + 4,
        halfH: halfH + 3,
      });
    }

    if (zoneBoxesRef) {
      zoneBoxesRef.current = boxes;
    }
  });

  if (cameraPreset !== "overview") return null;

  return (
    <group>
      {allLabels.map((item) => (
        <Html
          key={item.id}
          position={item.position}
          center
          zIndexRange={item.isShared ? [5, 0] : [6, 0]}
          style={{ pointerEvents: "none" }}
        >
          <div
            ref={(el) => {
              if (el) {
                if (el.dataset.zoneInit !== "1") {
                  el.dataset.zoneInit = "1";
                  el.style.opacity = "0";
                  el.style.pointerEvents = "none";
                }
                domRefs.current.set(item.id, el);
              } else {
                domRefs.current.delete(item.id);
              }
            }}
          >
            <button
              type="button"
              data-testid={item.testId}
              onClick={() => setCameraPreset(item.presetId)}
              style={{
                fontSize: compact ? "7.5px" : "9px",
                lineHeight: 1.15,
                padding: compact ? "1.5px 5.5px" : "2px 8px",
                fontWeight: 600,
                letterSpacing: compact ? "0.07em" : "0.1em",
              }}
              className={`flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-full border uppercase shadow-md backdrop-blur-sm transition hover:border-white/50 hover:text-white ${
                item.isShared
                  ? "border-white/18 bg-[#121824]/72 text-slate-200/95"
                  : "border-white/22 bg-[#0b101b]/76 text-slate-100"
              }`}
            >
              <span
                className="h-1.5 w-1.5 shrink-0 rounded-full"
                style={{ backgroundColor: item.color }}
                aria-hidden="true"
              />
              {item.label}
            </button>
          </div>
        </Html>
      ))}
    </group>
  );
}
