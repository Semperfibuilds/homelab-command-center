// SPDX-License-Identifier: MIT
"use client";

import { Html, useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import type { MutableRefObject } from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import * as SkeletonUtils from "three/addons/utils/SkeletonUtils.js";
import {
  stepBotSimulation,
  syncBotSimulation,
  type BotAnimClip,
  type BotSimState,
} from "@/lib/bot-behavior";
import { divisionColor, shortBotName } from "@/lib/divisions";
import {
  buildOpaqueTagOccluders,
  evaluateBotTagVisibility,
} from "@/lib/nametag-visibility";
import type { OfficeLayout, WorkstationLayout } from "@/lib/office-layout";
import { buildNavGrid } from "@/lib/office-navigation";
import type { QualityLevel } from "@/lib/quality";
import type { Bot } from "@/lib/types";
import { useCommandCenter } from "@/store/command-center";
import { OFFICE_ASSETS } from "./assets";
import { statusColor } from "./textures";
import type { ScreenLabelBox } from "./ZoneLabels";

const DRAG_CLICK_THRESHOLD_PX = 6;
const SEATED_FORWARD_OFFSET_Z = 0.25;
const ROBOT_BASE_SCALE = 0.93;

const persistentSimMap = new Map<string, BotSimState>();

function isSeatedMode(mode: BotSimState["mode"]): boolean {
  return (
    mode === "desk_working" ||
    mode === "desk_talking" ||
    mode === "desk_resting" ||
    mode === "desk_still" ||
    mode === "poi_seated"
  );
}

function hashPhase(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i += 1) {
    h = (h * 31 + id.charCodeAt(i)) >>> 0;
  }
  return (h % 1000) / 1000;
}

function createContactShadowTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
  grad.addColorStop(0, "rgba(8, 10, 16, 0.56)");
  grad.addColorStop(0.55, "rgba(8, 10, 16, 0.24)");
  grad.addColorStop(1, "rgba(8, 10, 16, 0.0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

const NUDGE_OFFSETS: readonly [number, number][] = [
  [0, 0],
  [0, -7],
  [0, 6],
  [-10, -4],
  [10, -4],
  [0, -13],
  [-12, 4],
  [12, 4],
];

export function BotFleetLayer({
  bots,
  layout,
  stations,
  quality,
  phone,
  livePositionsRef,
  zoneBoxesRef,
}: {
  bots: Bot[];
  layout: OfficeLayout;
  stations: Record<string, WorkstationLayout>;
  quality: QualityLevel;
  phone: boolean;
  livePositionsRef: MutableRefObject<Record<string, [number, number, number]>>;
  zoneBoxesRef?: MutableRefObject<ScreenLabelBox[]>;
}) {
  const navGrid = useMemo(() => buildNavGrid(layout), [layout]);
  const opaqueOccluders = useMemo(() => buildOpaqueTagOccluders(layout), [layout]);
  const selectedBotId = useCommandCenter((s) => s.selectedBotId);
  const hoveredBotId = useCommandCenter((s) => s.hoveredBotId);
  const cameraPreset = useCommandCenter((s) => s.cameraPreset);

  useEffect(() => {
    syncBotSimulation(persistentSimMap, bots, stations, layout, navGrid);
    for (const bot of bots) {
      const sim = persistentSimMap.get(bot.id);
      if (sim) {
        livePositionsRef.current[bot.id] = [sim.x, 0, sim.z];
      }
    }
  }, [bots, stations, layout, navGrid, livePositionsRef]);

  const tagDomRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const cullAccum = useRef(1);
  const lastCamSigRef = useRef("");

  useEffect(() => {
    lastCamSigRef.current = "";
    cullAccum.current = 1;
  }, [bots, layout, phone, selectedBotId, hoveredBotId, cameraPreset]);

  useFrame(({ camera, size }, delta) => {
    stepBotSimulation(persistentSimMap, stations, layout, navGrid, delta);

    for (const [botId, sim] of persistentSimMap) {
      const entry = livePositionsRef.current[botId];
      if (entry) {
        entry[0] = sim.x;
        entry[1] = 0;
        entry[2] = sim.z;
      } else {
        livePositionsRef.current[botId] = [sim.x, 0, sim.z];
      }
    }

    if (tagDomRefs.current.size === 0) return;

    camera.updateMatrixWorld();
    const camSig = `${camera.position.x.toFixed(2)},${camera.position.y.toFixed(2)},${camera.position.z.toFixed(2)},${camera.quaternion.x.toFixed(3)},${camera.quaternion.y.toFixed(3)},${camera.quaternion.z.toFixed(3)},${cameraPreset},${size.width}x${size.height},${tagDomRefs.current.size}`;
    const cameraMoved = camSig !== lastCamSigRef.current;

    cullAccum.current += delta;
    if (!cameraMoved && cullAccum.current < 0.08) return;
    cullAccum.current = 0;
    lastCamSigRef.current = camSig;

    const presetTarget = layout.camera[cameraPreset]?.target ?? null;

    const candidates: {
      id: string;
      sx: number;
      sy: number;
      priority: number;
      visible: boolean;
    }[] = [];

    for (const bot of bots) {
      const sim = persistentSimMap.get(bot.id);
      if (!sim) continue;
      const station = stations[bot.id];
      const seated = isSeatedMode(sim.mode);
      const robotScale = station?.isLead ? ROBOT_BASE_SCALE + 0.015 : ROBOT_BASE_SCALE;

      const vis = evaluateBotTagVisibility({
        worldX: sim.x,
        worldZ: sim.z,
        seated,
        robotScale,
        camera,
        viewportWidth: size.width,
        viewportHeight: size.height,
        occluders: opaqueOccluders,
        cameraPreset,
        presetTarget,
        botDivision: bot.division,
      });

      let priority = Math.max(0, 90 - vis.distToCamera * 2.2);
      if (cameraPreset !== "overview" && vis.inFocusedArea) {
        priority += 260;
      }
      if (bot.id === selectedBotId) priority += 1200;
      else if (bot.id === hoveredBotId) priority += 1000;
      else if (bot.status === "waiting_on_human" || bot.hasItemsWaitingOnHuman) priority += 260;
      else if (bot.status === "working" || bot.status === "communicating") priority += 160;
      else if (sim.mode === "walking") priority += 130;

      candidates.push({
        id: bot.id,
        sx: vis.sx,
        sy: vis.sy,
        priority,
        visible: vis.visible,
      });
    }

    candidates.sort((a, b) => b.priority - a.priority);

    const placed: { x: number; y: number; halfW: number; halfH: number }[] = (
      zoneBoxesRef?.current ?? []
    ).map((z) => ({ x: z.x, y: z.y, halfW: z.halfW, halfH: z.halfH }));

    const narrowPhone = size.width < 640;
    const gapX = narrowPhone ? 3 : 4;
    const gapY = narrowPhone ? 2.5 : 3;
    const defaultHalfW = narrowPhone ? 32 : 42;
    const defaultHalfH = narrowPhone ? 9 : 10;
    const edgePadX = narrowPhone ? 6 : 10;
    const topSafeY = narrowPhone ? 92 : 52;
    const bottomSafeY = narrowPhone ? 18 : 26;
    const maxNudgeDist = narrowPhone ? 14 : 20;

    for (const item of candidates) {
      const el = tagDomRefs.current.get(item.id);
      if (!el) continue;

      if (!item.visible) {
        el.style.opacity = "0";
        el.style.pointerEvents = "none";
        continue;
      }

      const measuredW = el.offsetWidth;
      const measuredH = el.offsetHeight;
      const itemHalfW = (measuredW > 14 ? measuredW : defaultHalfW * 2) / 2;
      const itemHalfH = (measuredH > 8 ? measuredH : defaultHalfH * 2) / 2;
      const forceShow = item.id === selectedBotId || item.id === hoveredBotId;

      if (
        !forceShow &&
        (item.sx < edgePadX + itemHalfW * 0.25 ||
          item.sx > size.width - edgePadX - itemHalfW * 0.25 ||
          item.sy < topSafeY - 4 ||
          item.sy > size.height - bottomSafeY + 4)
      ) {
        el.style.opacity = "0";
        el.style.pointerEvents = "none";
        continue;
      }

      const minX = itemHalfW + edgePadX;
      const maxX = Math.max(minX, size.width - itemHalfW - edgePadX);
      const minY = topSafeY + itemHalfH;
      const maxY = Math.max(minY, size.height - bottomSafeY - itemHalfH);

      let chosen: { x: number; y: number } | null = null;

      if (forceShow) {
        chosen = {
          x: THREE.MathUtils.clamp(item.sx, minX, maxX),
          y: THREE.MathUtils.clamp(item.sy, minY, maxY),
        };
      } else {
        for (const [ox, oy] of NUDGE_OFFSETS) {
          const cx = THREE.MathUtils.clamp(item.sx + ox, minX, maxX);
          const cy = THREE.MathUtils.clamp(item.sy + oy, minY, maxY);
          if (Math.hypot(cx - item.sx, cy - item.sy) > maxNudgeDist) continue;
          let collides = false;
          for (const box of placed) {
            if (
              Math.abs(cx - box.x) < itemHalfW + box.halfW + gapX &&
              Math.abs(cy - box.y) < itemHalfH + box.halfH + gapY
            ) {
              collides = true;
              break;
            }
          }
          if (!collides) {
            chosen = { x: cx, y: cy };
            break;
          }
        }
      }

      if (chosen) {
        placed.push({ x: chosen.x, y: chosen.y, halfW: itemHalfW, halfH: itemHalfH });
        const dx = chosen.x - item.sx;
        const dy = chosen.y - item.sy;
        el.style.opacity = "1";
        el.style.pointerEvents = "auto";
        el.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;
      } else {
        el.style.opacity = "0";
        el.style.pointerEvents = "none";
      }
    }
  });

  const sharedMats = useMemo(() => {
    const contactShadowTex = createContactShadowTexture();
    return {
      whiteActive: new THREE.MeshStandardMaterial({
        name: "White_Shell",
        color: "#f2f3f6",
        roughness: 0.22,
        metalness: 0.08,
        envMapIntensity: 0.78,
      }),
      whitePaused: new THREE.MeshStandardMaterial({
        name: "White_Shell_Paused",
        color: "#8f98a8",
        roughness: 0.34,
        metalness: 0.08,
        envMapIntensity: 0.5,
      }),
      faceplate: new THREE.MeshStandardMaterial({
        name: "Glossy_Black_Faceplate",
        color: "#05070c",
        roughness: 0.04,
        metalness: 0.92,
        envMapIntensity: 1.55,
      }),
      joints: new THREE.MeshStandardMaterial({
        name: "Black_Joints",
        color: "#161a23",
        roughness: 0.42,
        metalness: 0.34,
        envMapIntensity: 0.6,
      }),
      metal: new THREE.MeshStandardMaterial({
        name: "Dark_Metal_Details",
        color: "#232a36",
        roughness: 0.26,
        metalness: 0.82,
        envMapIntensity: 0.9,
      }),
      contactShadow: new THREE.MeshBasicMaterial({
        map: contactShadowTex ?? undefined,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      }),
      contactShadowTex,
    };
  }, []);

  useEffect(() => {
    return () => {
      sharedMats.whiteActive.dispose();
      sharedMats.whitePaused.dispose();
      sharedMats.faceplate.dispose();
      sharedMats.joints.dispose();
      sharedMats.metal.dispose();
      sharedMats.contactShadow.dispose();
      sharedMats.contactShadowTex?.dispose();
    };
  }, [sharedMats]);

  return (
    <group>
      {bots.map((bot) => {
        const station = stations[bot.id];
        if (!station) return null;
        return (
          <OptimusBotInstance
            key={bot.id}
            bot={bot}
            station={station}
            quality={quality}
            phone={phone}
            tagDomRefs={tagDomRefs}
            sharedMats={sharedMats}
          />
        );
      })}
    </group>
  );
}

interface SharedOptimusMaterials {
  whiteActive: THREE.MeshStandardMaterial;
  whitePaused: THREE.MeshStandardMaterial;
  faceplate: THREE.MeshStandardMaterial;
  joints: THREE.MeshStandardMaterial;
  metal: THREE.MeshStandardMaterial;
  contactShadow: THREE.MeshBasicMaterial;
}

function OptimusBotInstance({
  bot,
  station,
  quality,
  phone,
  tagDomRefs,
  sharedMats,
}: {
  bot: Bot;
  station: WorkstationLayout;
  quality: QualityLevel;
  phone: boolean;
  tagDomRefs: MutableRefObject<Map<string, HTMLDivElement>>;
  sharedMats: SharedOptimusMaterials;
}) {
  const gltf = useGLTF(OFFICE_ASSETS.robot);
  const groupRef = useRef<THREE.Group>(null);
  const modelHolderRef = useRef<THREE.Group>(null);
  const tagAnchorRef = useRef<THREE.Group>(null);
  const collarRef = useRef<THREE.Mesh>(null);
  const beaconRef = useRef<THREE.Mesh>(null);
  const [hovered, setHovered] = useState(false);

  const selectedBotId = useCommandCenter((s) => s.selectedBotId);
  const selectBot = useCommandCenter((s) => s.selectBot);
  const setHoveredBotId = useCommandCenter((s) => s.setHoveredBotId);

  const selected = selectedBotId === bot.id;
  const isPaused = bot.status === "paused" || bot.status === "offline";
  const divAccent = bot.color || divisionColor(bot.division);
  const dotColor = statusColor(bot.status);
  const showAlertBeacon =
    bot.status === "waiting_on_human" ||
    bot.hasItemsWaitingOnHuman ||
    bot.alertsForHuman.length > 0;

  const robotScene = useMemo(() => {
    const cloned = SkeletonUtils.clone(gltf.scene);

    cloned.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      child.castShadow = quality !== "low";
      child.receiveShadow = true;
      child.frustumCulled = false;

      const source = child.material;
      const list = Array.isArray(source) ? source : [source];
      const next = list.map((mat) => {
        const name = mat.name || "";
        if (name === "White_Shell") return isPaused ? sharedMats.whitePaused : sharedMats.whiteActive;
        if (name === "Glossy_Black_Faceplate") return sharedMats.faceplate;
        if (name === "Black_Joints") return sharedMats.joints;
        return sharedMats.metal;
      });
      child.material = Array.isArray(source) ? next : next[0]!;
    });

    return cloned;
  }, [gltf.scene, isPaused, quality, sharedMats]);

  const mixerRef = useRef<THREE.AnimationMixer | null>(null);
  const actionsRef = useRef<Partial<Record<BotAnimClip, THREE.AnimationAction>>>({});
  const activeClipRef = useRef<BotAnimClip | null>(null);

  useEffect(() => {
    const mixer = new THREE.AnimationMixer(robotScene);
    mixerRef.current = mixer;
    const map: Partial<Record<BotAnimClip, THREE.AnimationAction>> = {};
    const phase = hashPhase(bot.id);

    for (const clip of gltf.animations) {
      const name = clip.name as BotAnimClip;
      const action = mixer.clipAction(clip);
      action.time = phase * clip.duration;
      map[name] = action;
    }
    actionsRef.current = map;

    const sim = persistentSimMap.get(bot.id);
    const initialClip: BotAnimClip = sim?.clip ?? "Sitting_Idle_Loop";
    const initialAction = map[initialClip] ?? map.Idle_Loop;
    if (initialAction) {
      initialAction.reset().play();
      activeClipRef.current = initialClip;
    }

    return () => {
      mixer.stopAllAction();
      mixer.uncacheRoot(robotScene);
      mixerRef.current = null;
      actionsRef.current = {};
      activeClipRef.current = null;
    };
  }, [robotScene, gltf.animations, bot.id]);

  const tagPointerDownRef = useRef<{ x: number; y: number } | null>(null);

  useFrame(({ clock }, delta) => {
    const sim = persistentSimMap.get(bot.id);
    const grp = groupRef.current;
    if (!sim || !grp) return;

    grp.position.set(sim.x, 0, sim.z);
    grp.rotation.y = sim.yaw;

    const seated = isSeatedMode(sim.mode);
    const lerpRate = Math.min(1, delta * 9);

    if (modelHolderRef.current) {
      const targetModelZ = seated ? SEATED_FORWARD_OFFSET_Z : 0;
      modelHolderRef.current.position.z = THREE.MathUtils.lerp(
        modelHolderRef.current.position.z,
        targetModelZ,
        lerpRate,
      );
    }

    if (tagAnchorRef.current) {
      const targetY = seated ? 1.56 : 1.94;
      tagAnchorRef.current.position.y = THREE.MathUtils.lerp(
        tagAnchorRef.current.position.y,
        targetY,
        lerpRate,
      );
    }
    if (collarRef.current) {
      const targetCollarY = seated ? 1.07 : 1.41;
      const targetCollarZ = seated ? 0.04 : 0.01;
      collarRef.current.position.y = THREE.MathUtils.lerp(
        collarRef.current.position.y,
        targetCollarY,
        lerpRate,
      );
      collarRef.current.position.z = THREE.MathUtils.lerp(
        collarRef.current.position.z,
        targetCollarZ,
        lerpRate,
      );
    }

    if (beaconRef.current) {
      const t = clock.getElapsedTime();
      const baseH = seated ? 1.46 : 1.86;
      beaconRef.current.position.y = baseH + Math.sin(t * 4.0) * 0.025;
      beaconRef.current.rotation.y = t * 2.0;
    }

    const mixer = mixerRef.current;
    if (mixer) {
      if (sim.clip !== activeClipRef.current) {
        const prev = activeClipRef.current ? actionsRef.current[activeClipRef.current] : undefined;
        const next = actionsRef.current[sim.clip] ?? actionsRef.current.Idle_Loop;
        if (next) {
          next.reset();
          if (sim.clip === "Walk_Loop") {
            next.timeScale = sim.walkSpeed / 1.05;
          } else {
            next.timeScale = 1.0;
          }
          next.fadeIn(0.28).play();
          if (prev && prev !== next) {
            prev.fadeOut(0.28);
          }
          activeClipRef.current = sim.clip;
        }
      }
      mixer.timeScale = sim.mode === "desk_still" ? 0.04 : 1.0;
      mixer.update(Math.min(delta, 0.1));
    }
  });

  const initialPos: [number, number, number] = [station.chair[0], 0, station.chair[2]];
  const robotScale = station.isLead ? ROBOT_BASE_SCALE + 0.015 : ROBOT_BASE_SCALE;

  return (
    <group
      ref={groupRef}
      position={initialPos}
      scale={robotScale}
      onPointerOver={(event) => {
        event.stopPropagation();
        setHovered(true);
        setHoveredBotId(bot.id);
        document.body.style.cursor = "pointer";
      }}
      onPointerOut={() => {
        setHovered(false);
        setHoveredBotId(null);
        document.body.style.cursor = "auto";
      }}
      onClick={(event) => {
        event.stopPropagation();
        if (event.delta > DRAG_CLICK_THRESHOLD_PX) return;
        selectBot(bot.id, true);
      }}
    >
      <group ref={modelHolderRef}>
        <primitive object={robotScene} />
      </group>

      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.009, 0]}
        material={sharedMats.contactShadow}
      >
        <planeGeometry args={[0.78, 0.78]} />
      </mesh>

      <mesh ref={collarRef} position={[0, 1.41, 0.01]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.088, 0.0085, 8, 24]} />
        <meshStandardMaterial
          color={divAccent}
          emissive={divAccent}
          emissiveIntensity={isPaused ? 0.12 : 0.68}
          roughness={0.3}
          metalness={0.4}
        />
      </mesh>

      {selected || hovered ? (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.025, 0]}>
          <ringGeometry args={[0.35, 0.42, 28]} />
          <meshBasicMaterial
            color={selected ? "#38bdf8" : divAccent}
            transparent
            opacity={selected ? 0.85 : 0.55}
            side={THREE.DoubleSide}
          />
        </mesh>
      ) : null}

      {showAlertBeacon ? (
        <mesh ref={beaconRef} position={[0, 1.86, 0]}>
          <octahedronGeometry args={[0.042, 0]} />
          <meshStandardMaterial
            color="#fbbf24"
            emissive="#f5a524"
            emissiveIntensity={1.3}
            roughness={0.2}
          />
        </mesh>
      ) : null}

      <group ref={tagAnchorRef} position={[0, 1.94, 0]}>
        <Html center zIndexRange={[8, 0]} style={{ pointerEvents: "none" }}>
          <div
            ref={(el) => {
              if (el) {
                if (el.dataset.tagInit !== "1") {
                  el.dataset.tagInit = "1";
                  el.style.opacity = "0";
                  el.style.pointerEvents = "none";
                }
                tagDomRefs.current.set(bot.id, el);
              } else {
                tagDomRefs.current.delete(bot.id);
              }
            }}
          >
            <button
              type="button"
              data-testid={`bot-tag-${bot.slug}`}
              data-bot-id={bot.id}
              onPointerDown={(e) => {
                tagPointerDownRef.current = { x: e.clientX, y: e.clientY };
              }}
              onClick={(e) => {
                e.stopPropagation();
                const down = tagPointerDownRef.current;
                tagPointerDownRef.current = null;
                if (down) {
                  const dist = Math.hypot(e.clientX - down.x, e.clientY - down.y);
                  if (dist > DRAG_CLICK_THRESHOLD_PX) return;
                }
                selectBot(bot.id, true);
              }}
              style={{
                borderColor: selected ? "#38bdf8" : `${divAccent}80`,
                fontSize: phone ? "8.5px" : "9.5px",
                lineHeight: 1.15,
                padding: phone ? "2px 5.5px" : "2px 6.5px",
              }}
              className={`flex touch-manipulation cursor-pointer items-center gap-1 whitespace-nowrap rounded-full border font-medium text-slate-100 shadow-sm backdrop-blur-sm transition hover:border-white/75 hover:bg-[#162033]/92 ${
                phone ? "max-w-[78px]" : "max-w-[98px]"
              } ${
                selected
                  ? "bg-[#0d1b2e]/95 ring-1 ring-sky-400/80"
                  : "bg-[#070d1a]/82"
              }`}
            >
              <span
                className={`${phone ? "h-1.5 w-1.5" : "h-1.5 w-1.5"} shrink-0 rounded-full`}
                style={{ backgroundColor: dotColor }}
                aria-hidden="true"
              />
              <span className="truncate">{shortBotName(bot.name)}</span>
            </button>
          </div>
        </Html>
      </group>
    </group>
  );
}
