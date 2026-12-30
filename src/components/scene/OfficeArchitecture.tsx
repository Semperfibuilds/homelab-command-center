// SPDX-License-Identifier: MIT
"use client";

import { Environment, useTexture } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import {
  OFFICE_CEILING_HEIGHT,
  OFFICE_SILL_HEIGHT,
  OFFICE_SOFFIT_HEIGHT,
  SKYLINE_PANORAMA,
  WALL_HIDE_MARGIN,
  computeWallVisibility,
  selectSkylinePanoramaSrc,
  skylineSphereRotationY,
  type ConferenceRoomLayout,
  type OfficeLayout,
  type SectorLayout,
} from "@/lib/office-layout";
import type { QualityLevel } from "@/lib/quality";
import { qualityShadowMapSize } from "@/lib/quality";
import { OFFICE_ASSETS } from "./assets";
import { GltfProp } from "./GltfProp";

const WALL_H = OFFICE_CEILING_HEIGHT;
const SKY_ZENITH_HEX = "#060d1f";
const SKY_SPHERE_RADIUS = 280;
const FLOOR_NORMAL_SCALE = new THREE.Vector2(0.45, 0.45);

export function OfficeArchitecture({
  layout,
  quality,
  phone,
}: {
  layout: OfficeLayout;
  quality: QualityLevel;
  phone: boolean;
}) {
  const { minX, maxX, minZ, maxZ } = layout.bounds;
  const width = maxX - minX;
  const depth = maxZ - minZ;
  const cx = (minX + maxX) / 2;
  const cz = (minZ + maxZ) / 2;
  const shadowSize = qualityShadowMapSize(quality);

  const maps = useTexture(
    {
      wood: OFFICE_ASSETS.woodHerringbone.color,
      woodNormal: OFFICE_ASSETS.woodHerringbone.normal,
      woodArm: OFFICE_ASSETS.woodHerringbone.arm,
      walnut: OFFICE_ASSETS.woodWalnut.color,
      terrazzo: OFFICE_ASSETS.terrazzo.color,
      terrazzoNormal: OFFICE_ASSETS.terrazzo.normal,
      terrazzoRough: OFFICE_ASSETS.terrazzo.roughness,
      marble: OFFICE_ASSETS.marbleWhite.color,
      fabric: OFFICE_ASSETS.fabricNeutral.color,
      carpet: OFFICE_ASSETS.carpet.color,
      carpetNormal: OFFICE_ASSETS.carpet.normal,
      carpetRough: OFFICE_ASSETS.carpet.roughness,
      stone: OFFICE_ASSETS.stone.color,
      metal: OFFICE_ASSETS.metal.color,
    },
    (loaded) => {
      const m = loaded as Record<string, THREE.Texture>;
      if (m.wood) configureMap(m.wood, 18, 18, true);
      if (m.woodNormal) configureMap(m.woodNormal, 18, 18, false);
      if (m.woodArm) configureMap(m.woodArm, 18, 18, false);
      if (m.walnut) configureMap(m.walnut, 2, 2, true);
      if (m.terrazzo) configureMap(m.terrazzo, 4, 3, true);
      if (m.terrazzoNormal) configureMap(m.terrazzoNormal, 4, 3, false);
      if (m.terrazzoRough) configureMap(m.terrazzoRough, 4, 3, false);
      if (m.marble) configureMap(m.marble, 2, 1, true);
      if (m.fabric) configureMap(m.fabric, 3, 2, true);
      if (m.carpet) configureMap(m.carpet, 4, 4, true);
      if (m.carpetNormal) configureMap(m.carpetNormal, 4, 4, false);
      if (m.carpetRough) configureMap(m.carpetRough, 4, 4, false);
      if (m.stone) configureMap(m.stone, 3, 2, true);
      if (m.metal) configureMap(m.metal, 2, 2, true);
    },
  );

  return (
    <group>
      <color attach="background" args={[SKY_ZENITH_HEX]} />

      <ambientLight intensity={quality === "low" ? 0.34 : 0.19} color="#e6dfd8" />
      <hemisphereLight
        args={["#92b4de", "#473b30", quality === "low" ? 0.68 : 0.48]}
      />
      <directionalLight
        position={[cx - 14, 15, cz + 12]}
        intensity={quality === "low" ? 1.55 : 1.92}
        color="#ffe5c6"
        castShadow={quality !== "low"}
        shadow-mapSize-width={shadowSize}
        shadow-mapSize-height={shadowSize}
        shadow-camera-left={layout.deskBounds.minX - 3.5}
        shadow-camera-right={layout.deskBounds.maxX + 3.5}
        shadow-camera-top={layout.deskBounds.maxZ + 3.5}
        shadow-camera-bottom={layout.deskBounds.minZ - 3.5}
        shadow-camera-near={2}
        shadow-camera-far={54}
        shadow-bias={-0.0002}
        shadow-normalBias={0.025}
        shadow-radius={3}
      />
      <directionalLight
        position={[cx + 15, 11, cz - 14]}
        intensity={0.62}
        color="#8eb4eb"
      />
      {quality !== "low" ? (
        <Environment files={OFFICE_ASSETS.hdri} environmentIntensity={0.28} />
      ) : null}

      <SkylineVista phone={phone} />

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[cx, 0, cz]} receiveShadow>
        <planeGeometry args={[width, depth]} />
        <meshStandardMaterial
          map={maps.wood}
          normalMap={maps.woodNormal}
          normalScale={FLOOR_NORMAL_SCALE}
          aoMap={maps.woodArm}
          aoMapIntensity={0.55}
          color="#9b9288"
          roughness={0.86}
          metalness={0}
          envMapIntensity={0.1}
        />
      </mesh>

      <mesh position={[cx, -0.32, cz]}>
        <boxGeometry args={[width + 0.5, 0.58, depth + 0.5]} />
        <meshStandardMaterial color="#151922" roughness={0.88} />
      </mesh>

      <AllGlassShell layout={layout} stone={maps.stone} metal={maps.metal} />
      <CeilingStructure layout={layout} quality={quality} />

      {layout.sectors.map((sector) => (
        <SectorZone
          key={sector.id}
          sector={sector}
          carpet={maps.carpet}
          carpetNormal={maps.carpetNormal}
          carpetRough={maps.carpetRough}
          fabric={maps.fabric}
          quality={quality}
        />
      ))}

      <GlassConferenceRoom
        room={layout.conferenceRoom}
        walnut={maps.walnut}
        quality={quality}
      />

      <LoungeZone lounge={layout.lounge} quality={quality} />

      <CoffeeBarZone
        coffeeBar={layout.coffeeBar}
        terrazzo={maps.terrazzo}
        terrazzoNormal={maps.terrazzoNormal}
        terrazzoRough={maps.terrazzoRough}
        walnut={maps.walnut}
        marble={maps.marble}
        quality={quality}
      />

      <PerimeterVignettes layout={layout} quality={quality} />
    </group>
  );
}

function configureMap(
  texture: THREE.Texture,
  repeatX: number,
  repeatY: number,
  srgb: boolean,
) {
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeatX, repeatY);
  texture.anisotropy = 8;
  texture.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  texture.needsUpdate = true;
}

function createConferenceSlideTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 288;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.fillStyle = "#0b1220";
  ctx.fillRect(0, 0, 512, 288);
  ctx.fillStyle = "#f5a524";
  ctx.fillRect(24, 24, 6, 44);
  ctx.fillStyle = "#f8fafc";
  ctx.font = "600 22px system-ui, sans-serif";
  ctx.fillText("AUTONOMOUS BOT FLEET · LIVE OPS", 42, 48);
  ctx.fillStyle = "#94a3b8";
  ctx.font = "500 13px system-ui, sans-serif";
  ctx.fillText("LIVE TELEMETRY & DIVISION ROADMAP", 42, 68);

  const bars = [
    { label: "COMMAND", pct: 0.88, color: "#f5a524" },
    { label: "ENGINEERING", pct: 0.82, color: "#3b82f6" },
    { label: "OPERATIONS", pct: 0.79, color: "#22c55e" },
    { label: "ANALYTICS", pct: 0.91, color: "#a3e635" },
    { label: "SENTINEL", pct: 0.85, color: "#a855f7" },
    { label: "STUDIO", pct: 0.74, color: "#f43f5e" },
  ];
  bars.forEach((bar, i) => {
    const y = 102 + i * 28;
    ctx.fillStyle = "#cbd5e1";
    ctx.font = "600 11px system-ui, sans-serif";
    ctx.fillText(bar.label, 28, y + 12);
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(130, y, 320, 14);
    ctx.fillStyle = bar.color;
    ctx.fillRect(130, y, Math.round(320 * bar.pct), 14);
    ctx.fillStyle = "#e2e8f0";
    ctx.fillText(`${Math.round(bar.pct * 100)}%`, 460, y + 12);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function GlassConferenceRoom({
  room,
  walnut,
  quality,
}: {
  room: ConferenceRoomLayout;
  walnut: THREE.Texture;
  quality: QualityLevel;
}) {
  const [ox, , oz] = room.origin;
  const w = room.width;
  const d = room.depth;
  const wallH = 3.15;
  const doorW = room.door.width;
  const southHalfSeg = (w - doorW) / 2;

  const slideTexture = useMemo(() => createConferenceSlideTexture(), []);
  useEffect(() => {
    return () => {
      slideTexture?.dispose();
    };
  }, [slideTexture]);

  const glassMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: "#b7d4f2",
        transparent: true,
        opacity: 0.11,
        roughness: 0.18,
        metalness: 0.12,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    [],
  );

  const frameMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: "#22262f",
        metalness: 0.72,
        roughness: 0.32,
      }),
    [],
  );

  const walnutMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        map: walnut,
        color: "#76573c",
        roughness: 0.64,
      }),
    [walnut],
  );

  useEffect(() => {
    return () => {
      glassMat.dispose();
      frameMat.dispose();
      walnutMat.dispose();
    };
  }, [glassMat, frameMat, walnutMat]);

  const chairOffsets: { pos: [number, number, number]; rotY: number }[] = [
    { pos: [-0.95, 0, -1.02], rotY: 0 },
    { pos: [0.0, 0, -1.02], rotY: 0 },
    { pos: [0.95, 0, -1.02], rotY: 0 },
    { pos: [-0.95, 0, 1.02], rotY: Math.PI },
    { pos: [0.0, 0, 1.02], rotY: Math.PI },
    { pos: [0.95, 0, 1.02], rotY: Math.PI },
    { pos: [-2.05, 0, 0], rotY: Math.PI / 2 },
    { pos: [2.05, 0, 0], rotY: -Math.PI / 2 },
  ];

  const slatCount = 13;

  return (
    <group position={[ox, 0, oz]}>
      <GltfProp
        url={OFFICE_ASSETS.rugInterlocking}
        position={[0, 0.006, 0]}
        scale={[w / 3.3, 1, d / 2.8]}
        castShadow={false}
      />

      <GltfProp
        url={OFFICE_ASSETS.conferenceTable}
        position={[0, 0, 0]}
        scale={[1.65, 1.0, 1.12]}
        castShadow={quality !== "low"}
      />

      <GltfProp
        url={OFFICE_ASSETS.flowersWhite}
        position={[0, 0.795, 0]}
        scale={0.82}
        castShadow={false}
      />
      {quality !== "low" ? (
        <>
          <GltfProp
            url={OFFICE_ASSETS.notebook}
            position={[-0.9, 0.796, 0.32]}
            rotation={[0, 0.12, 0]}
            scale={0.95}
            castShadow={false}
          />
          <GltfProp
            url={OFFICE_ASSETS.coffeeCup}
            position={[0.82, 0.796, -0.3]}
            scale={0.14}
            castShadow={false}
          />
        </>
      ) : null}

      {chairOffsets.map((c, idx) => (
        <GltfProp
          key={idx}
          url={OFFICE_ASSETS.chairConference}
          position={c.pos}
          rotation={[0, c.rotY, 0]}
          scale={1.0}
          castShadow={quality !== "low"}
        />
      ))}

      <group position={[-w / 2 + 0.1, 0, 0]}>
        <mesh position={[0, 1.5, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.04, 2.35, 2.24]} />
          <meshStandardMaterial color="#1f232b" roughness={0.88} />
        </mesh>
        {Array.from({ length: slatCount }, (_, i) => {
          const sz = -1.04 + (i / (slatCount - 1)) * 2.08;
          return (
            <mesh key={i} position={[0.032, 1.5, sz]} material={walnutMat} castShadow>
              <boxGeometry args={[0.035, 2.3, 0.085]} />
            </mesh>
          );
        })}
        <mesh position={[0.16, 0.68, 0]} material={walnutMat} castShadow receiveShadow>
          <boxGeometry args={[0.28, 0.08, 1.78]} />
        </mesh>
        <mesh position={[0.18, 0.63, 0]} material={frameMat}>
          <boxGeometry args={[0.22, 0.02, 1.7]} />
        </mesh>
      </group>

      <GltfProp
        url={OFFICE_ASSETS.monitorTv}
        position={[-w / 2 + 0.22, 1.15, 0]}
        rotation={[0, 0, 0]}
        scale={1.22}
        castShadow={false}
      />
      <mesh position={[-w / 2 + 0.29, 1.61, 0]} rotation={[0, Math.PI / 2, 0]}>
        <planeGeometry args={[1.45, 0.82]} />
        <meshStandardMaterial
          map={slideTexture ?? undefined}
          emissive="#ffffff"
          emissiveMap={slideTexture ?? undefined}
          emissiveIntensity={0.82}
          roughness={0.22}
        />
      </mesh>

      <GltfProp
        url={OFFICE_ASSETS.sideboardWood}
        position={[w / 2 - 0.42, 0, -1.45]}
        rotation={[0, -Math.PI / 2, 0]}
        scale={0.9}
        castShadow={quality !== "low"}
      />
      {quality !== "low" ? (
        <GltfProp
          url={OFFICE_ASSETS.plantSmall}
          position={[w / 2 - 0.42, 0.78, -1.25]}
          scale={0.95}
          castShadow={false}
        />
      ) : null}
      <GltfProp
        url={OFFICE_ASSETS.whiteboard}
        position={[w / 2 - 0.16, 1.05, 1.05]}
        rotation={[0, -Math.PI / 2, 0]}
        scale={1.55}
        castShadow={false}
      />

      <GltfProp
        url={OFFICE_ASSETS.plantTallReal}
        position={[-w / 2 + 0.55, 0, -d / 2 + 0.55]}
        scale={0.95}
        castShadow={quality !== "low"}
      />

      <mesh position={[0, wallH - 0.36, 0]}>
        <boxGeometry args={[2.6, 0.075, 0.13]} />
        <meshStandardMaterial color="#b89352" metalness={0.78} roughness={0.26} />
      </mesh>
      <mesh position={[0, wallH - 0.405, 0]}>
        <boxGeometry args={[2.5, 0.022, 0.095]} />
        <meshStandardMaterial color="#fff4df" emissive="#ffd99c" emissiveIntensity={1.35} />
      </mesh>
      {[-0.95, 0.95].map((rx, idx) => (
        <mesh key={idx} position={[rx, wallH - 0.18, 0]} material={frameMat}>
          <cylinderGeometry args={[0.008, 0.008, 0.36, 8]} />
        </mesh>
      ))}

      {quality !== "low" ? (
        <pointLight
          position={[0, 2.55, 0]}
          color="#ffe0b2"
          intensity={5.8}
          distance={9.5}
          decay={2}
        />
      ) : null}

      <GlassPartitionSegment
        position={[0, 0, -d / 2]}
        length={w}
        height={wallH}
        rotY={0}
        glassMat={glassMat}
        frameMat={frameMat}
      />
      <GlassPartitionSegment
        position={[-w / 2, 0, 0]}
        length={d}
        height={wallH}
        rotY={Math.PI / 2}
        glassMat={glassMat}
        frameMat={frameMat}
      />
      <GlassPartitionSegment
        position={[w / 2, 0, 0]}
        length={d}
        height={wallH}
        rotY={Math.PI / 2}
        glassMat={glassMat}
        frameMat={frameMat}
      />
      <GlassPartitionSegment
        position={[-w / 2 + southHalfSeg / 2, 0, d / 2]}
        length={southHalfSeg}
        height={wallH}
        rotY={0}
        glassMat={glassMat}
        frameMat={frameMat}
      />
      <GlassPartitionSegment
        position={[w / 2 - southHalfSeg / 2, 0, d / 2]}
        length={southHalfSeg}
        height={wallH}
        rotY={0}
        glassMat={glassMat}
        frameMat={frameMat}
      />
      <mesh position={[0, wallH - 0.04, d / 2]} material={frameMat}>
        <boxGeometry args={[doorW, 0.08, 0.08]} />
      </mesh>
      <mesh position={[0, 2.38, d / 2]} material={frameMat}>
        <boxGeometry args={[doorW, 0.05, 0.07]} />
      </mesh>
      <mesh position={[0, 2.76, d / 2]} material={glassMat}>
        <planeGeometry args={[doorW - 0.04, 0.72]} />
      </mesh>
    </group>
  );
}

function GlassPartitionSegment({
  position,
  length,
  height,
  rotY,
  glassMat,
  frameMat,
}: {
  position: [number, number, number];
  length: number;
  height: number;
  rotY: number;
  glassMat: THREE.MeshStandardMaterial;
  frameMat: THREE.MeshStandardMaterial;
}) {
  const panels = Math.max(1, Math.round(length / 1.8));
  return (
    <group position={position} rotation={[0, rotY, 0]}>
      <mesh position={[0, height / 2, 0]} material={glassMat}>
        <planeGeometry args={[length, height - 0.1]} />
      </mesh>
      <mesh position={[0, 0.04, 0]} material={frameMat}>
        <boxGeometry args={[length, 0.08, 0.07]} />
      </mesh>
      <mesh position={[0, height - 0.04, 0]} material={frameMat}>
        <boxGeometry args={[length, 0.08, 0.08]} />
      </mesh>
      {Array.from({ length: panels + 1 }, (_, i) => {
        const x = -length / 2 + (i / panels) * length;
        return (
          <mesh key={i} position={[x, height / 2, 0]} material={frameMat}>
            <boxGeometry args={[0.055, height, 0.07]} />
          </mesh>
        );
      })}
    </group>
  );
}

function LoungeZone({
  lounge,
  quality,
}: {
  lounge: OfficeLayout["lounge"];
  quality: QualityLevel;
}) {
  const [ox, , oz] = lounge.origin;
  return (
    <group position={[ox, 0, oz]}>
      <GltfProp
        url={OFFICE_ASSETS.rugInterlocking}
        position={[0, 0.006, 0.2]}
        scale={[lounge.width / 3.2, 1, lounge.depth / 2.6]}
        castShadow={false}
      />

      <GltfProp
        url={OFFICE_ASSETS.sofaCognac}
        position={[0, 0, 1.78]}
        rotation={[0, Math.PI, 0]}
        scale={0.98}
        castShadow={quality !== "low"}
      />
      {quality !== "low" ? (
        <GltfProp
          url={OFFICE_ASSETS.pillowVelvet}
          position={[-0.7, 0.44, 1.75]}
          rotation={[0.2, 0.35, 0.1]}
          scale={0.92}
          castShadow={false}
        />
      ) : null}

      <GltfProp
        url={OFFICE_ASSETS.sofaCharcoal}
        position={[-2.05, 0, 0.0]}
        rotation={[0, Math.PI / 2, 0]}
        scale={0.98}
        castShadow={quality !== "low"}
      />

      <GltfProp
        url={OFFICE_ASSETS.chairLeatherLounge}
        position={[1.9, 0, -1.25]}
        rotation={[0, -Math.PI * 0.72, 0]}
        scale={0.98}
        castShadow={quality !== "low"}
      />

      <GltfProp
        url={OFFICE_ASSETS.ottoman}
        position={[1.85, 0, 1.35]}
        rotation={[0, -0.4, 0]}
        scale={0.88}
        castShadow={quality !== "low"}
      />

      <GltfProp
        url={OFFICE_ASSETS.coffeeTableRound}
        position={[0, 0, 0]}
        scale={0.94}
        castShadow={quality !== "low"}
      />
      {quality !== "low" ? (
        <>
          <GltfProp
            url={OFFICE_ASSETS.books}
            position={[-0.2, 0.462, 0.1]}
            rotation={[Math.PI / 2, 0, 0.35]}
            scale={0.34}
            castShadow={false}
          />
          <GltfProp
            url={OFFICE_ASSETS.coffeeCup}
            position={[0.22, 0.462, -0.14]}
            scale={0.14}
            castShadow={false}
          />
          <GltfProp
            url={OFFICE_ASSETS.flowersWhite}
            position={[0.04, 0.462, -0.02]}
            scale={0.76}
            castShadow={false}
          />
        </>
      ) : null}

      <GltfProp
        url={OFFICE_ASSETS.marbleSideTable}
        position={[-1.5, 0, 1.78]}
        scale={0.98}
        castShadow={quality !== "low"}
      />
      {quality !== "low" ? (
        <GltfProp
          url={OFFICE_ASSETS.plantSmall}
          position={[-1.5, 0.42, 1.78]}
          scale={0.92}
          castShadow={false}
        />
      ) : null}

      <GltfProp
        url={OFFICE_ASSETS.floorLampBrass}
        position={[-2.35, 0, 1.88]}
        rotation={[0, 0.85, 0]}
        scale={0.98}
        castShadow={quality !== "low"}
      />
      {quality !== "low" ? (
        <pointLight
          position={[-1.4, 2.1, 1.1]}
          color="#ffdca6"
          intensity={4.2}
          distance={9.5}
          decay={2}
        />
      ) : null}

      <GltfProp
        url={OFFICE_ASSETS.plantTallReal}
        position={[-2.65, 0, -1.75]}
        scale={1.1}
        castShadow={quality !== "low"}
      />
      <GltfProp
        url={OFFICE_ASSETS.plantDracena}
        position={[2.75, 0, 1.65]}
        scale={1.35}
        castShadow={quality !== "low"}
      />
    </group>
  );
}

function CoffeeBarZone({
  coffeeBar,
  terrazzo,
  terrazzoNormal,
  terrazzoRough,
  walnut,
  marble,
  quality,
}: {
  coffeeBar: OfficeLayout["coffeeBar"];
  terrazzo: THREE.Texture;
  terrazzoNormal: THREE.Texture;
  terrazzoRough: THREE.Texture;
  walnut: THREE.Texture;
  marble: THREE.Texture;
  quality: QualityLevel;
}) {
  const [ox, , oz] = coffeeBar.origin;
  const backWallZ = -coffeeBar.depth / 2 + 0.56;
  const backWallW = Math.min(3.92, coffeeBar.width - 0.68);
  const fridgeCenterX = backWallW / 2 - 0.52;
  const prepW = backWallW - 1.08;
  const prepCenterX = -backWallW / 2 + prepW / 2 + 0.04;
  const islandX = -0.15;
  const islandZ = coffeeBar.depth / 2 - 1.52;
  const islandW = Math.min(2.44, coffeeBar.width * 0.48);

  const mats = useMemo(() => {
    const walnutCab = new THREE.MeshStandardMaterial({
      map: walnut,
      color: "#76563b",
      roughness: 0.62,
    });
    const walnutDark = new THREE.MeshStandardMaterial({
      map: walnut,
      color: "#4a3524",
      roughness: 0.68,
    });
    const marbleTop = new THREE.MeshStandardMaterial({
      map: marble,
      color: "#eeece6",
      roughness: 0.32,
      metalness: 0.04,
    });
    const bronze = new THREE.MeshStandardMaterial({
      color: "#221f1c",
      metalness: 0.68,
      roughness: 0.38,
    });
    const brass = new THREE.MeshStandardMaterial({
      color: "#c8a35f",
      metalness: 0.82,
      roughness: 0.26,
    });
    const backsplash = new THREE.MeshStandardMaterial({
      map: terrazzo,
      color: "#dcd6cc",
      roughness: 0.52,
      metalness: 0.04,
    });
    const warmLed = new THREE.MeshStandardMaterial({
      color: "#fff4de",
      emissive: "#ffd598",
      emissiveIntensity: 1.55,
    });
    return { walnutCab, walnutDark, marbleTop, bronze, brass, backsplash, warmLed };
  }, [walnut, marble, terrazzo]);

  useEffect(() => {
    return () => {
      mats.walnutCab.dispose();
      mats.walnutDark.dispose();
      mats.marbleTop.dispose();
      mats.bronze.dispose();
      mats.brass.dispose();
      mats.backsplash.dispose();
      mats.warmLed.dispose();
    };
  }, [mats]);

  const frontSlatCount = 21;

  return (
    <group position={[ox, 0, oz]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.011, 0]} receiveShadow>
        <planeGeometry args={[coffeeBar.width, coffeeBar.depth]} />
        <meshStandardMaterial
          map={terrazzo}
          normalMap={terrazzoNormal}
          roughnessMap={terrazzoRough}
          color="#ccc7be"
          roughness={0.72}
          metalness={0.02}
        />
      </mesh>

      <group position={[0, 0, backWallZ]}>
        <mesh position={[0, 1.17, -0.38]} castShadow receiveShadow material={mats.walnutDark}>
          <boxGeometry args={[backWallW, 2.34, 0.1]} />
        </mesh>
        <mesh position={[0, 2.33, -0.06]} castShadow material={mats.bronze}>
          <boxGeometry args={[backWallW + 0.08, 0.075, 0.74]} />
        </mesh>

        <group position={[fridgeCenterX, 0, -0.04]}>
          <mesh position={[-0.49, 1.15, 0]} castShadow receiveShadow material={mats.walnutCab}>
            <boxGeometry args={[0.055, 2.3, 0.76]} />
          </mesh>
          <mesh position={[0.49, 1.15, 0]} castShadow receiveShadow material={mats.walnutCab}>
            <boxGeometry args={[0.055, 2.3, 0.76]} />
          </mesh>
          <mesh position={[0, 2.02, 0]} castShadow receiveShadow material={mats.walnutCab}>
            <boxGeometry args={[0.94, 0.54, 0.74]} />
          </mesh>
          {[-0.22, 0.22].map((dx, idx) => (
            <group key={idx} position={[dx, 2.02, 0.37]}>
              <mesh material={mats.walnutDark}>
                <boxGeometry args={[0.41, 0.46, 0.02]} />
              </mesh>
              <mesh position={[idx === 0 ? 0.14 : -0.14, -0.13, 0.02]} material={mats.brass}>
                <boxGeometry args={[0.015, 0.08, 0.015]} />
              </mesh>
            </group>
          ))}
          <GltfProp
            url={OFFICE_ASSETS.refrigerator}
            position={[0, 0, -0.02]}
            rotation={[0, 0, 0]}
            scale={0.86}
            castShadow={quality !== "low"}
          />
        </group>

        <group position={[prepCenterX, 0, -0.04]}>
          <mesh position={[0, 0.045, -0.04]} material={mats.bronze}>
            <boxGeometry args={[prepW - 0.04, 0.09, 0.58]} />
          </mesh>
          <mesh position={[0, 0.49, -0.02]} castShadow receiveShadow material={mats.walnutCab}>
            <boxGeometry args={[prepW, 0.8, 0.64]} />
          </mesh>
          {[-0.375, -0.125, 0.125, 0.375].map((frac, idx) => (
            <group key={idx} position={[frac * (prepW - 0.08), 0.49, 0.31]}>
              <mesh material={mats.walnutDark}>
                <boxGeometry args={[prepW / 4 - 0.06, 0.72, 0.022]} />
              </mesh>
              <mesh position={[0, 0.16, 0.016]} material={mats.brass}>
                <boxGeometry args={[0.13, 0.014, 0.014]} />
              </mesh>
            </group>
          ))}
          <mesh position={[0, 0.915, 0.02]} castShadow receiveShadow material={mats.marbleTop}>
            <boxGeometry args={[prepW + 0.04, 0.048, 0.72]} />
          </mesh>
          <mesh position={[0, 0.888, 0.374]} material={mats.brass}>
            <boxGeometry args={[prepW + 0.02, 0.012, 0.012]} />
          </mesh>

          <mesh position={[0, 1.46, -0.31]} receiveShadow material={mats.backsplash}>
            <boxGeometry args={[prepW, 1.04, 0.04]} />
          </mesh>

          {[1.56, 1.96].map((sy, idx) => (
            <group key={idx} position={[0, sy, -0.16]}>
              <mesh castShadow receiveShadow material={mats.walnutCab}>
                <boxGeometry args={[prepW - 0.12, 0.04, 0.28]} />
              </mesh>
              {idx === 0 ? (
                <mesh position={[0, -0.024, 0.06]} material={mats.warmLed}>
                  <boxGeometry args={[prepW - 0.22, 0.012, 0.025]} />
                </mesh>
              ) : null}
              {[-0.36, 0.0, 0.36].map((bf, bIdx) => (
                <mesh key={bIdx} position={[bf * (prepW - 0.2), -0.06, -0.02]} material={mats.bronze}>
                  <boxGeometry args={[0.02, 0.08, 0.2]} />
                </mesh>
              ))}
            </group>
          ))}

          <GltfProp
            url={OFFICE_ASSETS.coffeeMachineAlt}
            position={[-prepW * 0.27, 0.939, 0.02]}
            rotation={[0, 0, 0]}
            scale={0.82}
            castShadow={false}
          />
          <GltfProp
            url={OFFICE_ASSETS.kettle}
            position={[0.04, 0.939, -0.02]}
            scale={0.95}
            castShadow={false}
          />
          <GltfProp
            url={OFFICE_ASSETS.fruitBowl}
            position={[prepW * 0.28, 0.939, 0.02]}
            scale={0.92}
            castShadow={false}
          />
          {quality !== "low" ? (
            <>
              <GltfProp url={OFFICE_ASSETS.coffeeCup} position={[-prepW * 0.28, 1.58, -0.12]} scale={0.14} castShadow={false} />
              <GltfProp url={OFFICE_ASSETS.coffeeCup} position={[-prepW * 0.18, 1.58, -0.12]} scale={0.14} castShadow={false} />
              <GltfProp url={OFFICE_ASSETS.plantSmall} position={[prepW * 0.28, 1.58, -0.12]} scale={0.82} castShadow={false} />
              <GltfProp url={OFFICE_ASSETS.books} position={[-0.08, 1.98, -0.14]} rotation={[Math.PI / 2, 0, 0.1]} scale={0.28} castShadow={false} />
            </>
          ) : null}
        </group>
      </group>

      <group position={[islandX, 0, islandZ]}>
        <mesh position={[0, 0.045, -0.06]} material={mats.bronze}>
          <boxGeometry args={[islandW - 0.12, 0.09, 0.46]} />
        </mesh>

        <mesh position={[0, 0.495, -0.06]} castShadow receiveShadow material={mats.walnutDark}>
          <boxGeometry args={[islandW - 0.06, 0.81, 0.52]} />
        </mesh>

        {Array.from({ length: frontSlatCount }, (_, i) => {
          const sx = -(islandW - 0.14) / 2 + (i / (frontSlatCount - 1)) * (islandW - 0.14);
          return (
            <mesh key={`fslat-${i}`} position={[sx, 0.495, 0.215]} material={mats.walnutCab} castShadow>
              <boxGeometry args={[0.055, 0.79, 0.03]} />
            </mesh>
          );
        })}

        {[-1, 1].map((side) => (
          <group key={`end-${side}`} position={[side * ((islandW - 0.06) / 2 + 0.015), 0.495, -0.06]}>
            <mesh material={mats.walnutCab} castShadow>
              <boxGeometry args={[0.035, 0.81, 0.54]} />
            </mesh>
          </group>
        ))}

        <mesh position={[0, 0.885, -0.02]} material={mats.brass}>
          <boxGeometry args={[islandW + 0.04, 0.018, 0.64]} />
        </mesh>

        <mesh position={[0, 0.925, 0.04]} castShadow receiveShadow material={mats.marbleTop}>
          <boxGeometry args={[islandW + 0.16, 0.056, 0.82]} />
        </mesh>

        {quality !== "low" ? (
          <>
            <GltfProp url={OFFICE_ASSETS.coffeeCup} position={[-0.64, 0.953, 0.02]} scale={0.14} castShadow={false} />
            <GltfProp url={OFFICE_ASSETS.coffeeCup} position={[0.48, 0.953, 0.08]} scale={0.14} castShadow={false} />
            <GltfProp url={OFFICE_ASSETS.flowersWhite} position={[-0.08, 0.953, 0.02]} scale={0.72} castShadow={false} />
          </>
        ) : null}

        {[-0.68, 0.0, 0.68].map((sx, idx) => (
          <GltfProp
            key={idx}
            url={OFFICE_ASSETS.stoolGrey}
            position={[sx, 0, 0.54]}
            rotation={[0, Math.PI, 0]}
            scale={0.93}
            castShadow={quality !== "low"}
          />
        ))}

        {[-0.62, 0.62].map((px, idx) => (
          <group key={`cpend-${idx}`} position={[px, 2.38, 0.02]}>
            <mesh position={[0, (WALL_H - 2.38) / 2, 0]} material={mats.bronze}>
              <cylinderGeometry args={[0.008, 0.008, WALL_H - 2.38, 6]} />
            </mesh>
            <mesh position={[0, 0.11, 0]} material={mats.brass}>
              <cylinderGeometry args={[0.032, 0.045, 0.08, 12]} />
            </mesh>
            <mesh position={[0, 0, 0]}>
              <sphereGeometry args={[0.105, 16, 12]} />
              <meshStandardMaterial
                color="#fff6e6"
                emissive="#ffda9e"
                emissiveIntensity={1.35}
                roughness={0.2}
              />
            </mesh>
          </group>
        ))}

        {quality !== "low" ? (
          <pointLight
            position={[0, 2.15, -0.35]}
            color="#ffdfb0"
            intensity={5.8}
            distance={9.5}
            decay={2}
          />
        ) : null}
      </group>

      <GltfProp
        url={OFFICE_ASSETS.trashBin}
        position={[-backWallW / 2 - 0.18, 0, backWallZ + 0.04]}
        scale={0.82}
        castShadow={false}
      />
      <GltfProp
        url={OFFICE_ASSETS.plantTallWhite}
        position={[coffeeBar.width / 2 - 0.42, 0, islandZ + 0.25]}
        scale={1.3}
        castShadow={quality !== "low"}
      />
    </group>
  );
}

function SectorZone({
  sector,
  carpet,
  carpetNormal,
  carpetRough,
  fabric,
  quality,
}: {
  sector: SectorLayout;
  carpet: THREE.Texture;
  carpetNormal: THREE.Texture;
  carpetRough: THREE.Texture;
  fabric: THREE.Texture;
  quality: QualityLevel;
}) {
  const [x, , z] = sector.origin;
  const insetW = sector.width - 0.36;
  const insetD = sector.depth - 0.36;

  return (
    <group position={[x, 0, z]}>
      {sector.rugStyle === "interlocking" ? (
        <GltfProp
          url={OFFICE_ASSETS.rugInterlocking}
          position={[0, 0.006, 0]}
          scale={[insetW / 2.85, 1, insetD / 2.25]}
          castShadow={false}
        />
      ) : sector.rugStyle === "jute" ? (
        <GltfProp
          url={OFFICE_ASSETS.rugJute}
          position={[0, 0.006, 0]}
          scale={[insetW / 2.1, 1, insetD / 1.54]}
          castShadow={false}
        />
      ) : sector.rugStyle === "moss" ? (
        <GltfProp
          url={OFFICE_ASSETS.rugMoss}
          position={[0, 0.006, 0]}
          scale={[insetW / 2.1, 1, insetD / 1.52]}
          castShadow={false}
        />
      ) : (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.009, 0]} receiveShadow>
          <planeGeometry args={[insetW, insetD]} />
          <meshStandardMaterial
            map={carpet}
            normalMap={carpetNormal}
            roughnessMap={carpetRough}
            color="#5c5956"
            roughness={0.94}
          />
        </mesh>
      )}

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.015, insetD / 2 - 0.03]}>
        <planeGeometry args={[insetW * 0.45, 0.04]} />
        <meshStandardMaterial
          color={sector.color}
          emissive={sector.color}
          emissiveIntensity={0.32}
          roughness={0.45}
        />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.015, -insetD / 2 + 0.03]}>
        <planeGeometry args={[insetW * 0.45, 0.04]} />
        <meshStandardMaterial
          color={sector.color}
          emissive={sector.color}
          emissiveIntensity={0.32}
          roughness={0.45}
        />
      </mesh>

      {sector.arrangement === "executive_hub" ? (
        <>
          <GltfProp
            url={OFFICE_ASSETS.bookshelf}
            position={[-insetW / 2 + 0.35, 0, -insetD / 2 + 0.48]}
            rotation={[0, Math.PI / 2, 0]}
            scale={0.95}
            castShadow={quality !== "low"}
          />
          <GltfProp
            url={OFFICE_ASSETS.floorLampBrass}
            position={[insetW / 2 - 0.52, 0, -insetD / 2 + 0.52]}
            rotation={[0, -2.2, 0]}
            scale={0.95}
            castShadow={quality !== "low"}
          />
          <GltfProp
            url={OFFICE_ASSETS.plantTallReal}
            position={[insetW / 2 - 0.45, 0, insetD / 2 - 0.45]}
            scale={1.02}
            castShadow={quality !== "low"}
          />
        </>
      ) : null}

      {sector.arrangement === "studio_pods" ? (
        <>
          <LowAcousticDivider
            position={[-1.4, 0, -1.25]}
            length={1.85}
            fabric={fabric}
          />
          <GltfProp
            url={OFFICE_ASSETS.whiteboard}
            position={[-insetW / 2 + 0.25, 0.98, 0.1]}
            rotation={[0, Math.PI / 2, 0]}
            scale={1.55}
            castShadow={false}
          />
          <GltfProp
            url={OFFICE_ASSETS.bookshelf}
            position={[insetW / 2 - 0.35, 0, -insetD / 2 + 0.5]}
            rotation={[0, -Math.PI / 2, 0]}
            scale={0.95}
            castShadow={quality !== "low"}
          />
          <GltfProp
            url={OFFICE_ASSETS.plantDracena}
            position={[-insetW / 2 + 0.48, 0, insetD / 2 - 0.48]}
            scale={1.35}
            castShadow={quality !== "low"}
          />
          <GltfProp
            url={OFFICE_ASSETS.calathea}
            position={[insetW / 2 - 0.48, 0, insetD / 2 - 0.48]}
            scale={0.95}
            castShadow={quality !== "low"}
          />
        </>
      ) : null}

      {sector.arrangement === "ops_cluster" ? (
        <>
          <GltfProp
            url={OFFICE_ASSETS.sideboardWood}
            position={[insetW / 2 - 0.42, 0, -1.15]}
            rotation={[0, -Math.PI / 2, 0]}
            scale={0.88}
            castShadow={quality !== "low"}
          />
          <GltfProp
            url={OFFICE_ASSETS.printer}
            position={[insetW / 2 - 0.42, 0.728, -1.15]}
            rotation={[0, -Math.PI / 2, 0]}
            scale={0.95}
            castShadow={false}
          />
          <GltfProp
            url={OFFICE_ASSETS.filingCabinet}
            position={[insetW / 2 - 0.38, 0, 1.35]}
            rotation={[0, -Math.PI / 2, 0]}
            scale={0.92}
            castShadow={quality !== "low"}
          />
          <GltfProp
            url={OFFICE_ASSETS.plantTallWhite}
            position={[-insetW / 2 + 0.48, 0, -insetD / 2 + 0.48]}
            scale={1.25}
            castShadow={quality !== "low"}
          />
        </>
      ) : null}

      {sector.arrangement === "walnut_nook" ? (
        <>
          <GltfProp
            url={OFFICE_ASSETS.bookshelf}
            position={[-insetW / 2 + 0.35, 0, 0.1]}
            rotation={[0, Math.PI / 2, 0]}
            scale={0.92}
            castShadow={quality !== "low"}
          />
          <GltfProp
            url={OFFICE_ASSETS.floorLampBrass}
            position={[insetW / 2 - 0.48, 0, insetD / 2 - 0.48]}
            rotation={[0, -1.2, 0]}
            scale={0.92}
            castShadow={quality !== "low"}
          />
          <GltfProp
            url={OFFICE_ASSETS.plantTallReal}
            position={[insetW / 2 - 0.42, 0, -insetD / 2 + 0.42]}
            scale={0.98}
            castShadow={quality !== "low"}
          />
        </>
      ) : null}

      {sector.arrangement === "soc_pod" ? (
        <>
          <GltfProp
            url={OFFICE_ASSETS.partition}
            position={[-insetW / 2 + 0.22, 0, -0.95]}
            rotation={[0, Math.PI / 2, 0]}
            scale={1.38}
            castShadow={quality !== "low"}
          />
          <GltfProp
            url={OFFICE_ASSETS.partition}
            position={[-insetW / 2 + 0.22, 0, 0.95]}
            rotation={[0, Math.PI / 2, 0]}
            scale={1.38}
            castShadow={quality !== "low"}
          />
          <GltfProp
            url={OFFICE_ASSETS.whiteboard}
            position={[insetW / 2 - 0.22, 0.98, 0]}
            rotation={[0, -Math.PI / 2, 0]}
            scale={1.48}
            castShadow={false}
          />
          <GltfProp
            url={OFFICE_ASSETS.plantDracena}
            position={[insetW / 2 - 0.45, 0, insetD / 2 - 0.45]}
            scale={1.3}
            castShadow={quality !== "low"}
          />
        </>
      ) : null}

      {sector.arrangement === "loft_studio" ? (
        <>
          <GltfProp
            url={OFFICE_ASSETS.bookshelf}
            position={[insetW / 2 - 0.35, 0, -0.2]}
            rotation={[0, -Math.PI / 2, 0]}
            scale={0.92}
            castShadow={quality !== "low"}
          />
          <GltfProp
            url={OFFICE_ASSETS.floorLampBrass}
            position={[-insetW / 2 + 0.5, 0, insetD / 2 - 0.5]}
            rotation={[0, 0.7, 0]}
            scale={0.92}
            castShadow={quality !== "low"}
          />
          <GltfProp
            url={OFFICE_ASSETS.plantTallWhite}
            position={[insetW / 2 - 0.48, 0, insetD / 2 - 0.48]}
            scale={1.25}
            castShadow={quality !== "low"}
          />
        </>
      ) : null}
    </group>
  );
}

function LowAcousticDivider({
  position,
  length,
  fabric,
}: {
  position: [number, number, number];
  length: number;
  fabric: THREE.Texture;
}) {
  const footOffsets = [-length / 2 + 0.22, length / 2 - 0.22];
  return (
    <group position={position}>
      <mesh position={[0, 0.65, 0]} castShadow receiveShadow>
        <boxGeometry args={[length - 0.04, 1.02, 0.048]} />
        <meshStandardMaterial map={fabric} color="#58616e" roughness={0.9} />
      </mesh>
      <mesh position={[0, 1.18, 0]} castShadow>
        <boxGeometry args={[length + 0.02, 0.036, 0.062]} />
        <meshStandardMaterial color="#876646" roughness={0.58} />
      </mesh>
      <mesh position={[0, 0.13, 0]}>
        <boxGeometry args={[length, 0.03, 0.056]} />
        <meshStandardMaterial color="#252a34" metalness={0.62} roughness={0.34} />
      </mesh>
      {[-length / 2, length / 2].map((ex, idx) => (
        <mesh key={idx} position={[ex, 0.65, 0]}>
          <cylinderGeometry args={[0.026, 0.026, 1.06, 10]} />
          <meshStandardMaterial color="#252a34" metalness={0.62} roughness={0.34} />
        </mesh>
      ))}
      {footOffsets.map((fx, idx) => (
        <group key={idx} position={[fx, 0, 0]}>
          <mesh position={[0, 0.065, 0]}>
            <cylinderGeometry args={[0.014, 0.014, 0.13, 8]} />
            <meshStandardMaterial color="#252a34" metalness={0.65} roughness={0.34} />
          </mesh>
          <mesh position={[0, 0.012, 0]}>
            <boxGeometry args={[0.06, 0.022, 0.34]} />
            <meshStandardMaterial color="#252a34" metalness={0.65} roughness={0.34} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function PerimeterVignettes({
  layout,
  quality,
}: {
  layout: OfficeLayout;
  quality: QualityLevel;
}) {
  const { minX, maxX, minZ, maxZ } = layout.bounds;
  const cx = (minX + maxX) / 2;
  const cz = (minZ + maxZ) / 2;

  return (
    <group>
      <group position={[minX + 3.2, 0, maxZ - 2.3]}>
        <GltfProp
          url={OFFICE_ASSETS.rugJute}
          position={[0, 0.006, 0]}
          scale={[1.45, 1, 1.35]}
          castShadow={false}
        />
        <GltfProp
          url={OFFICE_ASSETS.chairLeatherLounge}
          position={[-0.65, 0, 0.25]}
          rotation={[0, 0.65, 0]}
          scale={0.96}
          castShadow={quality !== "low"}
        />
        <GltfProp
          url={OFFICE_ASSETS.marbleSideTable}
          position={[0.35, 0, 0.45]}
          scale={0.95}
          castShadow={quality !== "low"}
        />
        {quality !== "low" ? (
          <>
            <GltfProp
              url={OFFICE_ASSETS.books}
              position={[0.35, 0.415, 0.45]}
              rotation={[Math.PI / 2, 0, 0.2]}
              scale={0.3}
              castShadow={false}
            />
            <GltfProp
              url={OFFICE_ASSETS.floorLampBrass}
              position={[-1.35, 0, -0.45]}
              rotation={[0, 0.9, 0]}
              scale={0.95}
              castShadow
            />
          </>
        ) : null}
        <GltfProp
          url={OFFICE_ASSETS.plantTallReal}
          position={[1.3, 0, 0.65]}
          scale={1.15}
          castShadow={quality !== "low"}
        />
      </group>

      <group position={[maxX - 3.2, 0, maxZ - 2.1]}>
        <GltfProp
          url={OFFICE_ASSETS.sideboardWood}
          position={[0, 0, 0.35]}
          rotation={[0, Math.PI, 0]}
          scale={0.95}
          castShadow={quality !== "low"}
        />
        {quality !== "low" ? (
          <>
            <GltfProp
              url={OFFICE_ASSETS.flowersWhite}
              position={[-0.35, 0.785, 0.35]}
              scale={0.78}
              castShadow={false}
            />
            <GltfProp
              url={OFFICE_ASSETS.books}
              position={[0.32, 0.785, 0.35]}
              rotation={[Math.PI / 2, 0, -0.15]}
              scale={0.32}
              castShadow={false}
            />
          </>
        ) : null}
        <GltfProp
          url={OFFICE_ASSETS.plantDracena}
          position={[-1.2, 0, 0.45]}
          scale={1.38}
          castShadow={quality !== "low"}
        />
      </group>

      <GltfProp url={OFFICE_ASSETS.plantTallReal} position={[cx - 5.4, 0, minZ + 1.15]} scale={1.12} castShadow={quality !== "low"} />
      <GltfProp url={OFFICE_ASSETS.plantDracena} position={[cx + 5.4, 0, minZ + 1.15]} scale={1.45} castShadow={quality !== "low"} />
      <GltfProp url={OFFICE_ASSETS.plantTallWhite} position={[minX + 1.15, 0, cz - 3.8]} scale={1.35} castShadow={quality !== "low"} />
      <GltfProp url={OFFICE_ASSETS.plantTallReal} position={[maxX - 1.15, 0, cz - 3.8]} scale={1.12} castShadow={quality !== "low"} />
      <GltfProp url={OFFICE_ASSETS.calathea} position={[minX + 1.2, 0, cz + 3.4]} scale={1.0} castShadow={quality !== "low"} />
      <GltfProp url={OFFICE_ASSETS.plantDracena} position={[maxX - 1.2, 0, cz + 3.4]} scale={1.4} castShadow={quality !== "low"} />
      <GltfProp url={OFFICE_ASSETS.calathea} position={[cx - 2.2, 0, maxZ - 1.25]} scale={1.05} castShadow={quality !== "low"} />
      <GltfProp url={OFFICE_ASSETS.plantTallWhite} position={[cx + 2.4, 0, maxZ - 1.25]} scale={1.25} castShadow={quality !== "low"} />
    </group>
  );
}

function SkylineVista({ phone }: { phone: boolean }) {
  const gl = useThree((state) => state.gl);
  const sphereRef = useRef<THREE.Mesh>(null);
  const src = selectSkylinePanoramaSrc({
    phone,
    maxTextureSize: gl.capabilities.maxTextureSize,
  });

  const texture = useTexture(src, (loaded) => {
    loaded.colorSpace = THREE.SRGBColorSpace;
    loaded.wrapS = THREE.RepeatWrapping;
    loaded.wrapT = THREE.ClampToEdgeWrapping;
    loaded.anisotropy = Math.min(4, gl.capabilities.getMaxAnisotropy());
    loaded.minFilter = THREE.LinearMipmapLinearFilter;
    loaded.magFilter = THREE.LinearFilter;
    loaded.needsUpdate = true;
  });

  const rotationY = useMemo(() => skylineSphereRotationY(SKYLINE_PANORAMA.heroU), []);

  useFrame(({ camera }) => {
    if (sphereRef.current) {
      sphereRef.current.position.copy(camera.position);
    }
  });

  return (
    <mesh
      ref={sphereRef}
      scale={[-1, 1, 1]}
      rotation={[0, rotationY, 0]}
      renderOrder={-10}
      frustumCulled={false}
    >
      <sphereGeometry args={[SKY_SPHERE_RADIUS, 96, 48]} />
      <meshBasicMaterial
        map={texture}
        side={THREE.BackSide}
        toneMapped={false}
        fog={false}
        depthWrite={false}
      />
    </mesh>
  );
}

function AllGlassShell({
  layout,
  stone,
  metal,
}: {
  layout: OfficeLayout;
  stone: THREE.Texture;
  metal: THREE.Texture;
}) {
  const { minX, maxX, minZ, maxZ } = layout.bounds;
  const width = maxX - minX;
  const depth = maxZ - minZ;
  const cx = (minX + maxX) / 2;
  const cz = (minZ + maxZ) / 2;

  const northRef = useRef<THREE.Group>(null);
  const southRef = useRef<THREE.Group>(null);
  const westRef = useRef<THREE.Group>(null);
  const eastRef = useRef<THREE.Group>(null);
  const nwRef = useRef<THREE.Group>(null);
  const neRef = useRef<THREE.Group>(null);
  const swRef = useRef<THREE.Group>(null);
  const seRef = useRef<THREE.Group>(null);

  const materials = useMemo(() => {
    const mullion = new THREE.MeshStandardMaterial({
      map: metal,
      color: "#222732",
      metalness: 0.72,
      roughness: 0.34,
    });
    const glass = new THREE.MeshStandardMaterial({
      color: "#9ec0e8",
      transparent: true,
      opacity: 0.035,
      roughness: 0.92,
      metalness: 0,
      envMapIntensity: 0.05,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const soffit = new THREE.MeshStandardMaterial({
      color: "#252a35",
      roughness: 0.74,
    });
    const cove = new THREE.MeshStandardMaterial({
      color: "#fff3de",
      emissive: "#ffd59c",
      emissiveIntensity: 1.25,
    });
    const columnStone = new THREE.MeshStandardMaterial({
      map: stone,
      color: "#6b645c",
      roughness: 0.62,
      metalness: 0.08,
    });
    const columnTrim = new THREE.MeshStandardMaterial({
      color: "#1b1f29",
      metalness: 0.74,
      roughness: 0.28,
    });
    return { mullion, glass, soffit, cove, columnStone, columnTrim };
  }, [metal, stone]);

  useEffect(() => {
    return () => {
      materials.mullion.dispose();
      materials.glass.dispose();
      materials.soffit.dispose();
      materials.cove.dispose();
      materials.columnStone.dispose();
      materials.columnTrim.dispose();
    };
  }, [materials]);

  useFrame(({ camera }) => {
    const vis = computeWallVisibility(
      layout.bounds,
      [camera.position.x, camera.position.y, camera.position.z],
      WALL_HIDE_MARGIN,
    );
    if (northRef.current) northRef.current.visible = vis.north;
    if (southRef.current) southRef.current.visible = vis.south;
    if (westRef.current) westRef.current.visible = vis.west;
    if (eastRef.current) eastRef.current.visible = vis.east;
    if (nwRef.current) nwRef.current.visible = vis.nwCorner;
    if (neRef.current) neRef.current.visible = vis.neCorner;
    if (swRef.current) swRef.current.visible = vis.swCorner;
    if (seRef.current) seRef.current.visible = vis.seCorner;
  });

  const cornerInset = 0.28;
  const planterInset = 1.15;

  return (
    <group>
      <group ref={northRef} position={[cx, 0, minZ]} rotation={[0, 0, 0]}>
        <GlassCurtainWall span={width} materials={materials} />
      </group>
      <group ref={southRef} position={[cx, 0, maxZ]} rotation={[0, Math.PI, 0]}>
        <GlassCurtainWall span={width} materials={materials} />
      </group>
      <group ref={westRef} position={[minX, 0, cz]} rotation={[0, Math.PI / 2, 0]}>
        <GlassCurtainWall span={depth} materials={materials} />
      </group>
      <group ref={eastRef} position={[maxX, 0, cz]} rotation={[0, -Math.PI / 2, 0]}>
        <GlassCurtainWall span={depth} materials={materials} />
      </group>

      <group ref={nwRef}>
        <StructuralColumn
          position={[minX + cornerInset, 0, minZ + cornerInset]}
          size={0.48}
          stoneMat={materials.columnStone}
          trimMat={materials.columnTrim}
        />
        <ArchitecturalPlanter position={[minX + planterInset, 0, minZ + planterInset]} />
      </group>
      <group ref={neRef}>
        <StructuralColumn
          position={[maxX - cornerInset, 0, minZ + cornerInset]}
          size={0.48}
          stoneMat={materials.columnStone}
          trimMat={materials.columnTrim}
        />
        <ArchitecturalPlanter position={[maxX - planterInset, 0, minZ + planterInset]} />
      </group>
      <group ref={swRef}>
        <StructuralColumn
          position={[minX + cornerInset, 0, maxZ - cornerInset]}
          size={0.48}
          stoneMat={materials.columnStone}
          trimMat={materials.columnTrim}
        />
        <ArchitecturalPlanter position={[minX + planterInset, 0, maxZ - planterInset]} />
      </group>
      <group ref={seRef}>
        <StructuralColumn
          position={[maxX - cornerInset, 0, maxZ - cornerInset]}
          size={0.48}
          stoneMat={materials.columnStone}
          trimMat={materials.columnTrim}
        />
        <ArchitecturalPlanter position={[maxX - planterInset, 0, maxZ - planterInset]} />
      </group>
    </group>
  );
}

interface ShellMaterials {
  mullion: THREE.MeshStandardMaterial;
  glass: THREE.MeshStandardMaterial;
  soffit: THREE.MeshStandardMaterial;
  cove: THREE.MeshStandardMaterial;
  columnStone: THREE.MeshStandardMaterial;
  columnTrim: THREE.MeshStandardMaterial;
}

function GlassCurtainWall({
  span,
  materials,
}: {
  span: number;
  materials: ShellMaterials;
}) {
  const bays = Math.max(6, Math.round(span / 4.4));
  const upperTransomY = WALL_H - 2.25;
  const intermediateCols = [-span / 6, span / 6];
  const glassHeight = WALL_H - OFFICE_SOFFIT_HEIGHT - OFFICE_SILL_HEIGHT;
  const glassCenterY = OFFICE_SILL_HEIGHT + glassHeight / 2;

  return (
    <group>
      <mesh position={[0, glassCenterY, 0]} material={materials.glass}>
        <planeGeometry args={[span, glassHeight]} />
      </mesh>
      <mesh position={[0, OFFICE_SILL_HEIGHT / 2, 0.06]} receiveShadow material={materials.mullion}>
        <boxGeometry args={[span, OFFICE_SILL_HEIGHT, 0.24]} />
      </mesh>
      <mesh position={[0, WALL_H - OFFICE_SOFFIT_HEIGHT / 2, 0.06]} material={materials.mullion}>
        <boxGeometry args={[span + 0.3, OFFICE_SOFFIT_HEIGHT, 0.34]} />
      </mesh>
      <mesh position={[0, WALL_H - 0.24, 0.85]} material={materials.soffit}>
        <boxGeometry args={[span - 0.6, 0.48, 1.3]} />
      </mesh>
      <mesh position={[0, WALL_H - 0.5, 1.48]} material={materials.cove}>
        <boxGeometry args={[span - 1.4, 0.04, 0.1]} />
      </mesh>
      <mesh position={[0, upperTransomY, 0]} material={materials.mullion}>
        <boxGeometry args={[span, 0.09, 0.14]} />
      </mesh>
      {Array.from({ length: bays - 1 }, (_, idx) => {
        const x = -span / 2 + ((idx + 1) / bays) * span;
        return (
          <mesh key={`mullion-${idx}`} position={[x, WALL_H / 2, 0]} material={materials.mullion}>
            <boxGeometry args={[0.13, WALL_H, 0.18]} />
          </mesh>
        );
      })}
      {intermediateCols.map((colX, idx) => (
        <StructuralColumn
          key={`mid-col-${idx}`}
          position={[colX, 0, 0.32]}
          size={0.36}
          stoneMat={materials.columnStone}
          trimMat={materials.columnTrim}
        />
      ))}
    </group>
  );
}

function StructuralColumn({
  position,
  size,
  stoneMat,
  trimMat,
}: {
  position: [number, number, number];
  size: number;
  stoneMat: THREE.MeshStandardMaterial;
  trimMat: THREE.MeshStandardMaterial;
}) {
  return (
    <group position={position}>
      <mesh position={[0, WALL_H / 2, 0]} castShadow receiveShadow material={stoneMat}>
        <boxGeometry args={[size, WALL_H, size]} />
      </mesh>
      <mesh position={[0, 0.14, 0]} material={trimMat}>
        <boxGeometry args={[size + 0.04, 0.28, size + 0.04]} />
      </mesh>
      <mesh position={[0, WALL_H - 0.28, 0]} material={trimMat}>
        <boxGeometry args={[size + 0.06, 0.56, size + 0.06]} />
      </mesh>
    </group>
  );
}

function CeilingStructure({
  layout,
  quality,
}: {
  layout: OfficeLayout;
  quality: QualityLevel;
}) {
  const { minX, maxX, minZ, maxZ } = layout.bounds;
  const width = maxX - minX;
  const depth = maxZ - minZ;
  const cx = (minX + maxX) / 2;
  const cz = (minZ + maxZ) / 2;

  const beamSteps = Math.max(3, Math.round(width / 8.5));
  const beamOffsetsX = Array.from({ length: beamSteps - 1 }, (_, i) => minX + ((i + 1) / beamSteps) * width);
  const beamOffsetsZ = Array.from({ length: beamSteps - 1 }, (_, i) => minZ + ((i + 1) / beamSteps) * depth);

  const warmPools: [number, number, number][] =
    quality === "high"
      ? [
          [cx, 5.2, cz - 0.5],
          [cx - 6.5, 5.2, cz - 5.5],
          [cx + 6.5, 5.2, cz - 5.5],
        ]
      : [
          [cx, 5.2, cz - 3.0],
          [cx, 5.2, cz + 4.5],
        ];

  return (
    <group>
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[cx, WALL_H, cz]}>
        <planeGeometry args={[width + 0.5, depth + 0.5]} />
        <meshStandardMaterial color="#232833" roughness={0.86} />
      </mesh>

      {beamOffsetsZ.map((bz, idx) => (
        <group key={`cbeam-z-${idx}`} position={[cx, 0, bz]}>
          <mesh position={[0, WALL_H - 0.2, 0]}>
            <boxGeometry args={[width - 0.6, 0.36, 0.3]} />
            <meshStandardMaterial color="#423429" roughness={0.58} metalness={0.14} />
          </mesh>
          <mesh position={[0, WALL_H - 0.4, 0]}>
            <boxGeometry args={[width - 4.0, 0.03, 0.07]} />
            <meshStandardMaterial
              color="#fff4e0"
              emissive="#ffe0ab"
              emissiveIntensity={quality === "low" ? 0.5 : 1.0}
            />
          </mesh>
        </group>
      ))}
      {beamOffsetsX.map((bx, idx) => (
        <mesh key={`cbeam-x-${idx}`} position={[bx, WALL_H - 0.2, cz]}>
          <boxGeometry args={[0.26, 0.34, depth - 0.6]} />
          <meshStandardMaterial color="#242934" roughness={0.54} metalness={0.34} />
        </mesh>
      ))}

      {layout.sectors.map((sector) => {
        const [sx, , sz] = sector.origin;
        const barLen = Math.min(sector.width * 0.5, 3.8);
        const hangY = WALL_H - 0.72;
        return (
          <group key={`pendant-${sector.id}`} position={[sx, 0, sz]}>
            <mesh position={[0, hangY, 0]}>
              <boxGeometry args={[barLen, 0.09, 0.14]} />
              <meshStandardMaterial color="#1d222c" metalness={0.7} roughness={0.32} />
            </mesh>
            <mesh position={[0, hangY - 0.055, 0]}>
              <boxGeometry args={[barLen - 0.1, 0.025, 0.11]} />
              <meshStandardMaterial
                color="#fff6e8"
                emissive="#ffe2b4"
                emissiveIntensity={quality === "low" ? 0.65 : 1.25}
              />
            </mesh>
            {[-barLen * 0.36, barLen * 0.36].map((rx, rIdx) => (
              <mesh key={rIdx} position={[rx, WALL_H - 0.36, 0]}>
                <cylinderGeometry args={[0.008, 0.008, 0.72, 6]} />
                <meshStandardMaterial color="#1d222c" metalness={0.7} roughness={0.35} />
              </mesh>
            ))}
          </group>
        );
      })}

      {quality !== "low"
        ? warmPools.map((pos, idx) => (
            <pointLight
              key={`pool-${idx}`}
              position={pos}
              color="#ffe2b8"
              intensity={quality === "high" ? 6.8 : 5.4}
              distance={16}
              decay={1.85}
            />
          ))
        : null}
    </group>
  );
}

function ArchitecturalPlanter({ position }: { position: [number, number, number] }) {
  return (
    <group position={position}>
      <mesh position={[0, 0.28, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.28, 0.23, 0.56, 20]} />
        <meshStandardMaterial color="#343740" roughness={0.68} metalness={0.1} />
      </mesh>
      <mesh position={[0, 0.55, 0]}>
        <torusGeometry args={[0.275, 0.018, 8, 20]} />
        <meshStandardMaterial color="#424650" roughness={0.58} metalness={0.14} />
      </mesh>
      <mesh position={[0, 0.54, 0]}>
        <cylinderGeometry args={[0.25, 0.25, 0.04, 18]} />
        <meshStandardMaterial color="#342b22" roughness={0.95} />
      </mesh>
      <GltfProp url={OFFICE_ASSETS.plant} position={[0, 0.48, 0]} scale={0.92} />
    </group>
  );
}
