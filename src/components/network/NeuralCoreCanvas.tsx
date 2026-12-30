// SPDX-License-Identifier: MIT
"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import {
  computeNeuralCameraPose,
  layoutNetworkLabels,
  type NetworkLabelCandidate,
  type PlacedNetworkLabel,
} from "@/lib/network-label-layout";
import type { HomelabDevice, QualityLevel, ThemeId } from "@/lib/types";

interface NeuralPalette {
  bg: number;
  floor: number;
  monolith: number;
  primary: number;
  secondary: number;
  linkDirect: number;
  linkRelay: number;
  linkLan: number;
  linkOff: number;
  light: boolean;
}

const PALETTES: Record<ThemeId, NeuralPalette> = {
  neural: {
    bg: 0x050712,
    floor: 0x080c1d,
    monolith: 0x0e142c,
    primary: 0x26e2d0,
    secondary: 0x8b6cff,
    linkDirect: 0x26e2d0,
    linkRelay: 0xf59e0b,
    linkLan: 0x8b6cff,
    linkOff: 0x475569,
    light: false,
  },
  sunset: {
    bg: 0x160c28,
    floor: 0x201138,
    monolith: 0x2c194a,
    primary: 0xf4a261,
    secondary: 0xe76f51,
    linkDirect: 0xf4a261,
    linkRelay: 0xfbbf24,
    linkLan: 0xe76f51,
    linkOff: 0x6b5b7b,
    light: false,
  },
  frost: {
    bg: 0xdbe5f3,
    floor: 0xcbd7ea,
    monolith: 0xb6c6df,
    primary: 0x0f766e,
    secondary: 0x2563eb,
    linkDirect: 0x0f766e,
    linkRelay: 0xb45309,
    linkLan: 0x2563eb,
    linkOff: 0x64748b,
    light: true,
  },
  synthwave: {
    bg: 0x0e061e,
    floor: 0x170b2f,
    monolith: 0x241145,
    primary: 0x22d3ee,
    secondary: 0xf472b6,
    linkDirect: 0x22d3ee,
    linkRelay: 0xf59e0b,
    linkLan: 0xf472b6,
    linkOff: 0x52525b,
    light: false,
  },
  terminal: {
    bg: 0x030a05,
    floor: 0x06150b,
    monolith: 0x0a2213,
    primary: 0x4ade80,
    secondary: 0x2dd4bf,
    linkDirect: 0x4ade80,
    linkRelay: 0xfacc15,
    linkLan: 0x2dd4bf,
    linkOff: 0x3f5246,
    light: false,
  },
  ocean: {
    bg: 0x051220,
    floor: 0x081d33,
    monolith: 0x0c2b47,
    primary: 0x38bdf8,
    secondary: 0x6366f1,
    linkDirect: 0x38bdf8,
    linkRelay: 0xf59e0b,
    linkLan: 0x6366f1,
    linkOff: 0x475569,
    light: false,
  },
  forest: {
    bg: 0x07140e,
    floor: 0x0b2117,
    monolith: 0x113123,
    primary: 0x34d399,
    secondary: 0x10b981,
    linkDirect: 0x34d399,
    linkRelay: 0xf59e0b,
    linkLan: 0x10b981,
    linkOff: 0x475569,
    light: false,
  },
  "high-contrast": {
    bg: 0x000000,
    floor: 0x080808,
    monolith: 0x141414,
    primary: 0xffe600,
    secondary: 0xffffff,
    linkDirect: 0xffe600,
    linkRelay: 0xff8800,
    linkLan: 0xffffff,
    linkOff: 0x666666,
    light: false,
  },
};

function getLinkColor(dev: HomelabDevice, palette: NeuralPalette): number {
  if (!dev.online) return palette.linkOff;
  if (dev.connection === "relay") return palette.linkRelay;
  if (dev.connection === "lan") return palette.linkLan;
  return palette.linkDirect;
}

function disposeObject3D(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();

  root.traverse((child) => {
    const geo = (child as { geometry?: THREE.BufferGeometry }).geometry;
    if (geo && typeof geo.dispose === "function") {
      geometries.add(geo);
    }
    const mat = (child as { material?: THREE.Material | THREE.Material[] }).material;
    if (Array.isArray(mat)) {
      for (const m of mat) {
        if (m) materials.add(m);
      }
    } else if (mat) {
      materials.add(mat);
    }
  });

  for (const mat of materials) {
    const rec = mat as unknown as Record<string, unknown>;
    for (const val of Object.values(rec)) {
      if (val instanceof THREE.Texture) {
        textures.add(val);
      }
    }
    mat.dispose();
  }
  for (const tex of textures) {
    tex.dispose();
  }
  for (const geo of geometries) {
    geo.dispose();
  }
}

const MAX_PARTICLES = 360;

interface RingRecord {
  mesh: THREE.Mesh<THREE.TorusGeometry, THREE.MeshBasicMaterial>;
  speed: number;
  role: "primary" | "secondary";
}

interface NodeRecord {
  device: HomelabDevice;
  anchor: THREE.Vector3;
  group?: THREE.Group;
  ped?: THREE.Mesh<THREE.CylinderGeometry, THREE.MeshStandardMaterial>;
  rim?: THREE.Mesh<THREE.TorusGeometry, THREE.MeshBasicMaterial>;
  hw?: THREE.Group;
  line?: THREE.Line<THREE.BufferGeometry, THREE.LineBasicMaterial>;
  pulseMesh?: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  curve?: THREE.QuadraticBezierCurve3;
  linkColor?: number;
  phase: number;
}

interface SceneContext {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  fog: THREE.FogExp2;
  amb: THREE.AmbientLight;
  keyLight: THREE.DirectionalLight;
  coreLight: THREE.PointLight;
  rimLight: THREE.PointLight;
  floor: THREE.Mesh<THREE.CircleGeometry, THREE.MeshStandardMaterial>;
  grid: THREE.PolarGridHelper;
  monoliths: THREE.InstancedMesh<THREE.BoxGeometry, THREE.MeshStandardMaterial>;
  innerKernel: THREE.Mesh<THREE.IcosahedronGeometry, THREE.MeshStandardMaterial>;
  outerCage: THREE.Mesh<THREE.IcosahedronGeometry, THREE.MeshBasicMaterial>;
  rings: RingRecord[];
  particles: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  devicesGroup: THREE.Group;
}

function buildDeviceHardwareMesh(kind: HomelabDevice["kind"], accentHex: number, online: boolean): THREE.Group {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({
    color: online ? 0x1c253b : 0x2a2f3d,
    roughness: 0.35,
    metalness: 0.72,
  });
  const glowMat = new THREE.MeshBasicMaterial({
    color: online ? accentHex : 0x475569,
  });
  group.userData.bodyMat = bodyMat;
  group.userData.glowMat = glowMat;

  if (kind === "server" || kind === "nas" || kind === "gpu") {
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.35, 0.75), bodyMat);
    chassis.position.y = 0.72;
    group.add(chassis);
    for (let i = 0; i < 4; i += 1) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.05, 0.04), glowMat);
      strip.position.set(0, 0.35 + i * 0.28, 0.38);
      group.add(strip);
    }
  } else if (kind === "laptop") {
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.08, 0.65), bodyMat);
    base.position.y = 0.1;
    const screen = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.62, 0.06), bodyMat);
    screen.position.set(0, 0.42, -0.28);
    screen.rotation.x = -0.18;
    const bezel = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.5), glowMat);
    bezel.position.set(0, 0.42, -0.245);
    bezel.rotation.x = -0.18;
    group.add(base, screen, bezel);
  } else if (kind === "phone" || kind === "tablet") {
    const w = kind === "tablet" ? 0.78 : 0.44;
    const h = kind === "tablet" ? 0.98 : 0.82;
    const slab = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.09), bodyMat);
    slab.position.y = h / 2 + 0.12;
    const disp = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.84, h * 0.84), glowMat);
    disp.position.set(0, h / 2 + 0.12, 0.05);
    group.add(slab, disp);
  } else if (kind === "router" || kind === "gateway") {
    const box = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.28, 0.72), bodyMat);
    box.position.y = 0.22;
    group.add(box);
    for (const x of [-0.4, 0.4]) {
      const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.78, 8), bodyMat);
      ant.position.set(x, 0.64, -0.22);
      group.add(ant);
    }
    const led = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.05, 0.04), glowMat);
    led.position.set(0, 0.22, 0.37);
    group.add(led);
  } else {
    // Workstation / SBC
    const monitor = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.68, 0.1), bodyMat);
    monitor.position.set(0, 0.68, 0);
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(0.96, 0.54), glowMat);
    panel.position.set(0, 0.68, 0.055);
    const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.22, 0.34, 12), bodyMat);
    stand.position.y = 0.2;
    group.add(monitor, panel, stand);
  }

  return group;
}

function applyDeviceUpdates(
  records: NodeRecord[],
  devices: HomelabDevice[],
  palette: NeuralPalette,
  selectedDeviceId: string | null,
  devicesGroup: THREE.Group,
): NodeRecord[] {
  const byId = new Map<string, HomelabDevice>();
  for (const dev of devices) {
    byId.set(dev.id, dev);
  }
  const nextRecords: NodeRecord[] = [];
  for (const rec of records) {
    const dev = byId.get(rec.device.id);
    if (!dev) {
      nextRecords.push(rec);
      continue;
    }
    if (dev.isSelf) {
      nextRecords.push({ ...rec, device: dev });
      continue;
    }

    const linkColor = getLinkColor(dev, palette);
    let pulseMesh = rec.pulseMesh;

    if (rec.ped) {
      rec.ped.material.color.setHex(palette.light ? palette.monolith : 0x1b2747);
      rec.ped.material.emissive.setHex(linkColor);
      rec.ped.material.emissiveIntensity = dev.online ? 0.14 : 0.03;
    }
    if (rec.rim) {
      rec.rim.material.color.setHex(
        dev.id === selectedDeviceId ? 0xffffff : linkColor,
      );
    }
    if (rec.hw) {
      const bodyMat = rec.hw.userData.bodyMat as THREE.MeshStandardMaterial | undefined;
      if (bodyMat) {
        bodyMat.color.setHex(dev.online ? 0x1c253b : 0x2a2f3d);
      }
      const glowMat = rec.hw.userData.glowMat as THREE.MeshBasicMaterial | undefined;
      if (glowMat) {
        glowMat.color.setHex(dev.online ? linkColor : 0x475569);
      }
    }
    if (rec.line) {
      rec.line.material.color.setHex(linkColor);
      rec.line.material.opacity = dev.online ? 0.65 : 0.25;
    }
    if (dev.online) {
      if (!pulseMesh && rec.curve) {
        pulseMesh = new THREE.Mesh(
          new THREE.SphereGeometry(0.14, 10, 10),
          new THREE.MeshBasicMaterial({ color: linkColor }),
        );
        devicesGroup.add(pulseMesh);
      } else if (pulseMesh) {
        pulseMesh.material.color.setHex(linkColor);
      }
    } else if (pulseMesh) {
      devicesGroup.remove(pulseMesh);
      disposeObject3D(pulseMesh);
      pulseMesh = undefined;
    }

    nextRecords.push({ ...rec, device: dev, linkColor, pulseMesh });
  }
  return nextRecords;
}

export function NeuralCoreCanvas({
  devices,
  theme,
  quality,
  selectedDeviceId,
  onSelectDevice,
  onWebglFallback,
}: {
  devices: HomelabDevice[];
  theme: ThemeId;
  quality: QualityLevel;
  selectedDeviceId: string | null;
  onSelectDevice: (id: string) => void;
  onWebglFallback: () => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [labels, setLabels] = useState<PlacedNetworkLabel[]>([]);
  const sceneCtxRef = useRef<SceneContext | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const nodeRecordsRef = useRef<NodeRecord[]>([]);
  const pickTargetsRef = useRef<THREE.Object3D[]>([]);
  const devicesLayoutKeyRef = useRef<string>("");
  const userInteractedRef = useRef(false);
  const palette = useMemo(() => PALETTES[theme] ?? PALETTES.neural, [theme]);

  const initialQualityRef = useRef(quality);
  const initialPaletteRef = useRef(palette);
  const paletteRef = useRef(palette);
  const selectedDeviceIdRef = useRef(selectedDeviceId);
  const onSelectDeviceRef = useRef(onSelectDevice);
  const onWebglFallbackRef = useRef(onWebglFallback);

  useEffect(() => {
    paletteRef.current = palette;
  }, [palette]);

  useEffect(() => {
    onSelectDeviceRef.current = onSelectDevice;
  }, [onSelectDevice]);

  useEffect(() => {
    onWebglFallbackRef.current = onWebglFallback;
  }, [onWebglFallback]);

  // Mount effect: initialize WebGLRenderer, Scene, Camera, OrbitControls, and RAF loop ONCE
  useEffect(() => {
    const host = containerRef.current;
    if (!host) return;

    const initQuality = initialQualityRef.current;
    const initPalette = initialPaletteRef.current;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: initQuality !== "low",
        powerPreference: "high-performance",
        alpha: false,
      });
    } catch {
      onWebglFallbackRef.current();
      return;
    }

    const dprCap = initQuality === "high" ? 2 : initQuality === "balanced" ? 1.5 : 1;
    const initW = host.clientWidth || 800;
    const initH = host.clientHeight || 500;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap));
    renderer.setSize(initW, initH);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = initPalette.light ? 1.1 : 1.05;
    host.innerHTML = "";
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(initPalette.bg);
    const fog = new THREE.FogExp2(initPalette.bg, initW < 640 ? 0.008 : 0.011);
    scene.fog = fog;

    const initialPose = computeNeuralCameraPose(initW, initH);

    const camera = new THREE.PerspectiveCamera(
      initialPose.fov,
      initW / Math.max(initH, 1),
      0.1,
      240,
    );
    camera.position.set(...initialPose.position);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.maxPolarAngle = Math.PI * 0.46;
    controls.minPolarAngle = 0.25;
    controls.minDistance = 8;
    controls.maxDistance = initialPose.maxDistance;
    controls.target.set(...initialPose.target);
    controls.update();
    controlsRef.current = controls;

    userInteractedRef.current = false;
    const onControlStart = () => {
      userInteractedRef.current = true;
    };
    controls.addEventListener("start", onControlStart);

    // Lighting
    const amb = new THREE.AmbientLight(
      initPalette.light ? 0xffffff : 0xcbd5e1,
      initPalette.light ? 1.05 : 0.48,
    );
    scene.add(amb);
    const keyLight = new THREE.DirectionalLight(0xffffff, initPalette.light ? 1.4 : 1.15);
    keyLight.position.set(14, 22, 14);
    scene.add(keyLight);
    const coreLight = new THREE.PointLight(initPalette.primary, 4.5, 28, 1.5);
    coreLight.position.set(0, 2.8, 0);
    scene.add(coreLight);
    const rimLight = new THREE.PointLight(initPalette.secondary, 3.0, 32, 1.6);
    rimLight.position.set(-10, 8, -10);
    scene.add(rimLight);

    // Dark slate grid floor
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(46, 64),
      new THREE.MeshStandardMaterial({
        color: initPalette.floor,
        roughness: 0.72,
        metalness: 0.35,
      }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.05;
    scene.add(floor);

    const grid = new THREE.PolarGridHelper(28, 12, 6, 64, initPalette.secondary, initPalette.primary);
    grid.position.y = 0.01;
    (grid.material as THREE.Material).transparent = true;
    (grid.material as THREE.Material).opacity = initPalette.light ? 0.22 : 0.28;
    scene.add(grid);

    // Architectural background server monoliths (toggled via quality effect)
    const monolithGeo = new THREE.BoxGeometry(1.8, 14, 1.8);
    const monolithMat = new THREE.MeshStandardMaterial({
      color: initPalette.monolith,
      roughness: 0.6,
      metalness: 0.4,
    });
    const monolithCount = 16;
    const monoliths = new THREE.InstancedMesh(monolithGeo, monolithMat, monolithCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < monolithCount; i += 1) {
      const ang = (i / monolithCount) * Math.PI * 2 + 0.15;
      const r = 24 + (i % 3) * 3.2;
      dummy.position.set(Math.cos(ang) * r, 6.2 + (i % 2) * 1.4, Math.sin(ang) * r);
      dummy.rotation.set(0, -ang, 0);
      dummy.updateMatrix();
      monoliths.setMatrixAt(i, dummy.matrix);
    }
    monoliths.visible = initQuality !== "low";
    scene.add(monoliths);

    // Central Multi-layered Geodesic Neural Core
    const coreGroup = new THREE.Group();
    coreGroup.position.set(0, 2.8, 0);
    scene.add(coreGroup);

    const innerKernel = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.42, 2),
      new THREE.MeshStandardMaterial({
        color: 0x0b1124,
        emissive: initPalette.secondary,
        emissiveIntensity: 0.65,
        roughness: 0.2,
        metalness: 0.85,
      }),
    );
    coreGroup.add(innerKernel);

    const outerCage = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.78, 1),
      new THREE.MeshBasicMaterial({
        color: initPalette.primary,
        wireframe: true,
        transparent: true,
        opacity: 0.62,
      }),
    );
    coreGroup.add(outerCage);

    // Gyroscopic compute rings
    const ringSpecs: Array<{
      r: number;
      tube: number;
      rx: number;
      rz: number;
      role: "primary" | "secondary";
      speed: number;
    }> = [
      { r: 2.6, tube: 0.032, rx: 0.35, rz: 0.18, role: "primary", speed: 0.32 },
      { r: 3.1, tube: 0.024, rx: 1.15, rz: -0.42, role: "secondary", speed: -0.24 },
      { r: 3.55, tube: 0.018, rx: -0.68, rz: 0.72, role: "primary", speed: 0.16 },
    ];
    const rings: RingRecord[] = [];
    for (const sp of ringSpecs) {
      const m = new THREE.Mesh(
        new THREE.TorusGeometry(sp.r, sp.tube, 14, 72),
        new THREE.MeshBasicMaterial({
          color: sp.role === "primary" ? initPalette.primary : initPalette.secondary,
          transparent: true,
          opacity: 0.75,
        }),
      );
      m.rotation.set(sp.rx, 0, sp.rz);
      coreGroup.add(m);
      rings.push({ mesh: m, speed: sp.speed, role: sp.role });
    }

    // Synaptic particle halo (allocated once at max density; drawRange updated by quality effect)
    const pPositions = new Float32Array(MAX_PARTICLES * 3);
    for (let i = 0; i < MAX_PARTICLES; i += 1) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const rad = 2.0 + Math.random() * 2.4;
      pPositions[i * 3] = rad * Math.sin(phi) * Math.cos(theta);
      pPositions[i * 3 + 1] = rad * Math.cos(phi);
      pPositions[i * 3 + 2] = rad * Math.sin(phi) * Math.sin(theta);
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute("position", new THREE.BufferAttribute(pPositions, 3));
    const initParticleCount = initQuality === "high" ? 360 : initQuality === "balanced" ? 180 : 80;
    pGeo.setDrawRange(0, initParticleCount);
    const particles = new THREE.Points(
      pGeo,
      new THREE.PointsMaterial({
        color: initPalette.primary,
        size: 0.09,
        transparent: true,
        opacity: 0.75,
      }),
    );
    coreGroup.add(particles);

    // Persistent container group for device pedestals/links/pulses
    const devicesGroup = new THREE.Group();
    scene.add(devicesGroup);

    sceneCtxRef.current = {
      renderer,
      scene,
      camera,
      controls,
      fog,
      amb,
      keyLight,
      coreLight,
      rimLight,
      floor,
      grid,
      monoliths,
      innerKernel,
      outerCage,
      rings,
      particles,
      devicesGroup,
    };

    // Click picking
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downPos = { x: 0, y: 0 };

    const onPointerDown = (ev: PointerEvent) => {
      downPos = { x: ev.clientX, y: ev.clientY };
    };
    const onPointerUp = (ev: PointerEvent) => {
      const dist = Math.hypot(ev.clientX - downPos.x, ev.clientY - downPos.y);
      if (dist > 6) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(pickTargetsRef.current, true);
      const hitId = hits[0]?.object?.userData?.deviceId;
      if (typeof hitId === "string") {
        onSelectDeviceRef.current(hitId);
      }
    };
    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    renderer.domElement.addEventListener("pointerup", onPointerUp);

    const onResize = () => {
      const w = host.clientWidth || 800;
      const h = host.clientHeight || 500;
      const pose = computeNeuralCameraPose(w, h);
      fog.density = w < 640 ? 0.008 : 0.011;
      camera.fov = pose.fov;
      camera.aspect = w / Math.max(h, 1);
      camera.updateProjectionMatrix();
      controls.maxDistance = pose.maxDistance;
      if (!userInteractedRef.current) {
        camera.position.set(...pose.position);
        controls.target.set(...pose.target);
        controls.update();
      }
      renderer.setSize(w, h);
    };
    const ro = new ResizeObserver(onResize);
    ro.observe(host);

    let disposed = false;
    let rafId = 0;
    const clock = new THREE.Clock();
    const tmpVec = new THREE.Vector3();
    const coreCenterVec = new THREE.Vector3();
    const coreRimVec = new THREE.Vector3();
    const camSpaceVec = new THREE.Vector3();
    let labelTimer = 1;

    const animate = () => {
      if (disposed) return;
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);
      const t = clock.elapsedTime;

      innerKernel.rotation.y = t * 0.25;
      outerCage.rotation.y = -t * 0.16;
      outerCage.rotation.x = Math.sin(t * 0.3) * 0.12;
      particles.rotation.y = t * 0.08;
      for (const r of rings) {
        r.mesh.rotation.y += dt * r.speed;
      }

      const records = nodeRecordsRef.current;
      for (const rec of records) {
        if (rec.pulseMesh && rec.curve) {
          const u = (t * 0.28 + rec.phase) % 1;
          rec.curve.getPoint(u, rec.pulseMesh.position);
        }
      }

      controls.update();
      renderer.render(scene, camera);

      labelTimer += dt;
      if (labelTimer >= 0.08) {
        labelTimer = 0;
        const w = host.clientWidth || 800;
        const h = host.clientHeight || 500;
        camera.updateMatrixWorld();

        // Project the central geodesic Neural Core and its gyroscopic ring radius into 2D
        coreCenterVec.set(0, 2.8, 0).project(camera);
        coreRimVec.set(3.4, 2.8, 0).project(camera);
        const coreX = (coreCenterVec.x * 0.5 + 0.5) * w;
        const coreY = (-coreCenterVec.y * 0.5 + 0.5) * h;
        const rimX = (coreRimVec.x * 0.5 + 0.5) * w;
        const rimY = (-coreRimVec.y * 0.5 + 0.5) * h;
        const coreRadiusPx = Math.hypot(rimX - coreX, rimY - coreY);

        const candidates: NetworkLabelCandidate[] = [];
        for (const rec of records) {
          camSpaceVec.copy(rec.anchor).applyMatrix4(camera.matrixWorldInverse);
          const inFront = camSpaceVec.z < -0.5;
          tmpVec.copy(rec.anchor).project(camera);
          const onScreen =
            inFront &&
            tmpVec.z >= -1 &&
            tmpVec.z <= 1 &&
            tmpVec.x > -1.15 &&
            tmpVec.x < 1.15 &&
            tmpVec.y > -1.15 &&
            tmpVec.y < 1.15;

          candidates.push({
            id: rec.device.id,
            name: rec.device.name,
            subtitle: rec.device.ip,
            connection: rec.device.connection,
            online: rec.device.online,
            isSelf: Boolean(rec.device.isSelf),
            latencyMs: rec.device.latencyMs,
            rawX: (tmpVec.x * 0.5 + 0.5) * w,
            rawY: (-tmpVec.y * 0.5 + 0.5) * h,
            depth: -camSpaceVec.z,
            inFront: onScreen,
          });
        }

        const next = layoutNetworkLabels(candidates, {
          viewportWidth: w,
          viewportHeight: h,
          selectedDeviceId: selectedDeviceIdRef.current,
          coreX,
          coreY,
          coreRadiusPx,
        });
        setLabels(next);
      }
    };
    animate();

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      ro.disconnect();
      controls.removeEventListener("start", onControlStart);
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      renderer.domElement.removeEventListener("pointerup", onPointerUp);
      disposeObject3D(scene);
      scene.clear();
      controls.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === host) {
        host.removeChild(renderer.domElement);
      }
      sceneCtxRef.current = null;
      controlsRef.current = null;
      cameraRef.current = null;
      nodeRecordsRef.current = [];
      pickTargetsRef.current = [];
      devicesLayoutKeyRef.current = "";
    };
  }, []);

  // Incrementally adjust render quality without recreating the WebGL context
  useEffect(() => {
    const ctx = sceneCtxRef.current;
    const host = containerRef.current;
    if (!ctx || !host) return;
    const dprCap = quality === "high" ? 2 : quality === "balanced" ? 1.5 : 1;
    ctx.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap));
    ctx.renderer.setSize(host.clientWidth || 800, host.clientHeight || 500);
    ctx.monoliths.visible = quality !== "low";
    const particleCount = quality === "high" ? 360 : quality === "balanced" ? 180 : 80;
    ctx.particles.geometry.setDrawRange(0, particleCount);
  }, [quality]);

  // Incrementally apply theme palette updates without recreating the WebGL context
  useEffect(() => {
    const ctx = sceneCtxRef.current;
    if (!ctx) return;
    ctx.renderer.toneMappingExposure = palette.light ? 1.1 : 1.05;
    if (ctx.scene.background instanceof THREE.Color) {
      ctx.scene.background.setHex(palette.bg);
    } else {
      ctx.scene.background = new THREE.Color(palette.bg);
    }
    ctx.fog.color.setHex(palette.bg);
    ctx.amb.color.setHex(palette.light ? 0xffffff : 0xcbd5e1);
    ctx.amb.intensity = palette.light ? 1.05 : 0.48;
    ctx.keyLight.intensity = palette.light ? 1.4 : 1.15;
    ctx.coreLight.color.setHex(palette.primary);
    ctx.rimLight.color.setHex(palette.secondary);
    ctx.floor.material.color.setHex(palette.floor);
    ctx.monoliths.material.color.setHex(palette.monolith);
    ctx.innerKernel.material.emissive.setHex(palette.secondary);
    ctx.outerCage.material.color.setHex(palette.primary);
    for (const r of ctx.rings) {
      r.mesh.material.color.setHex(r.role === "primary" ? palette.primary : palette.secondary);
    }
    ctx.particles.material.color.setHex(palette.primary);

    // Replace PolarGridHelper so axis/circle vertex colors match the active theme
    ctx.scene.remove(ctx.grid);
    disposeObject3D(ctx.grid);
    const nextGrid = new THREE.PolarGridHelper(28, 12, 6, 64, palette.secondary, palette.primary);
    nextGrid.position.y = 0.01;
    (nextGrid.material as THREE.Material).transparent = true;
    (nextGrid.material as THREE.Material).opacity = palette.light ? 0.22 : 0.28;
    ctx.scene.add(nextGrid);
    ctx.grid = nextGrid;
  }, [palette]);

  // Incrementally update device meshes, telemetry colors, and links without touching camera/renderer
  useEffect(() => {
    const ctx = sceneCtxRef.current;
    if (!ctx) return;

    const nonSelf = devices.filter((d) => !d.isSelf);
    const selfDev = devices.find((d) => d.isSelf);
    const layoutKey = `self:${selfDev?.id ?? ""}|${nonSelf.map((d) => `${d.id}:${d.kind}:${d.group}`).join("|")}`;

    if (layoutKey === devicesLayoutKeyRef.current) {
      nodeRecordsRef.current = applyDeviceUpdates(
        nodeRecordsRef.current,
        devices,
        palette,
        selectedDeviceIdRef.current,
        ctx.devicesGroup,
      );
      return;
    }

    // Topology changed (device added/removed/reclassified): dispose old device meshes cleanly
    disposeObject3D(ctx.devicesGroup);
    ctx.devicesGroup.clear();
    const nextRecords: NodeRecord[] = [];
    const nextPickTargets: THREE.Object3D[] = [];

    if (selfDev) {
      nextRecords.push({
        device: selfDev,
        anchor: new THREE.Vector3(0, 5.2, 0),
        phase: 0,
      });
    }

    nonSelf.forEach((dev, idx) => {
      const angle = (idx / Math.max(nonSelf.length, 1)) * Math.PI * 2 - Math.PI / 2;
      const tier = dev.group === "servers" ? 0 : dev.group === "computers" ? 1 : 2;
      const radius = 8.4 + tier * 2.6;
      const pedestalY = tier === 0 ? 1.0 : tier === 1 ? 0.55 : 0.25;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;

      const linkColor = getLinkColor(dev, palette);

      const pedGroup = new THREE.Group();
      pedGroup.position.set(x, 0, z);
      ctx.devicesGroup.add(pedGroup);

      // Pedestal column + glowing rim
      const ped = new THREE.Mesh(
        new THREE.CylinderGeometry(1.05, 1.25, pedestalY + 0.35, 24),
        new THREE.MeshStandardMaterial({
          color: palette.light ? palette.monolith : 0x1b2747,
          emissive: linkColor,
          emissiveIntensity: dev.online ? 0.14 : 0.03,
          roughness: 0.35,
          metalness: 0.55,
        }),
      );
      ped.position.y = (pedestalY + 0.35) / 2;
      ped.userData.deviceId = dev.id;
      pedGroup.add(ped);
      nextPickTargets.push(ped);

      const rim = new THREE.Mesh(
        new THREE.TorusGeometry(1.12, 0.06, 12, 36),
        new THREE.MeshBasicMaterial({
          color: dev.id === selectedDeviceIdRef.current ? 0xffffff : linkColor,
        }),
      );
      rim.rotation.x = Math.PI / 2;
      rim.position.y = pedestalY + 0.36;
      pedGroup.add(rim);

      const hw = buildDeviceHardwareMesh(dev.kind, linkColor, dev.online);
      hw.position.y = pedestalY + 0.36;
      hw.rotation.y = -angle + Math.PI / 2;
      hw.traverse((child) => {
        child.userData.deviceId = dev.id;
      });
      pedGroup.add(hw);
      nextPickTargets.push(hw);

      // Curved synaptic link from Neural Core to device pedestal
      const start = new THREE.Vector3(0, 2.8, 0);
      const end = new THREE.Vector3(x, pedestalY + 0.8, z);
      const mid = new THREE.Vector3(x * 0.5, Math.max(3.6, pedestalY + 2.4), z * 0.5);
      const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
      const curveGeo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(28));
      const line = new THREE.Line(
        curveGeo,
        new THREE.LineBasicMaterial({
          color: linkColor,
          transparent: true,
          opacity: dev.online ? 0.65 : 0.25,
        }),
      );
      ctx.devicesGroup.add(line);

      let pulseMesh: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial> | undefined;
      if (dev.online) {
        pulseMesh = new THREE.Mesh(
          new THREE.SphereGeometry(0.14, 10, 10),
          new THREE.MeshBasicMaterial({ color: linkColor }),
        );
        ctx.devicesGroup.add(pulseMesh);
      }

      nextRecords.push({
        device: dev,
        anchor: new THREE.Vector3(x, pedestalY + 2.25, z),
        group: pedGroup,
        ped,
        rim,
        hw,
        line,
        pulseMesh,
        curve,
        linkColor,
        phase: idx * 0.17,
      });
    });

    nodeRecordsRef.current = nextRecords;
    pickTargetsRef.current = nextPickTargets;
    devicesLayoutKeyRef.current = layoutKey;
  }, [devices, palette]);

  // Update selection highlight without rebuilding geometries or resetting the camera
  useEffect(() => {
    selectedDeviceIdRef.current = selectedDeviceId;
    for (const rec of nodeRecordsRef.current) {
      if (rec.rim) {
        rec.rim.material.color.setHex(
          rec.device.id === selectedDeviceId
            ? 0xffffff
            : (rec.linkColor ?? paletteRef.current.linkDirect),
        );
      }
    }
  }, [selectedDeviceId]);

  const handleResetCamera = useCallback(() => {
    const host = containerRef.current;
    const ctx = sceneCtxRef.current;
    if (!host || !ctx) return;
    const w = host.clientWidth || 800;
    const h = host.clientHeight || 500;
    const pose = computeNeuralCameraPose(w, h);
    userInteractedRef.current = false;
    ctx.camera.fov = pose.fov;
    ctx.camera.aspect = w / Math.max(h, 1);
    ctx.camera.updateProjectionMatrix();
    ctx.controls.maxDistance = pose.maxDistance;
    ctx.camera.position.set(...pose.position);
    ctx.controls.target.set(...pose.target);
    ctx.controls.update();
  }, []);

  return (
    <div className="relative h-full w-full overflow-hidden" data-testid="neural-core-3d">
      <div ref={containerRef} className="h-full w-full" />
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {labels.map((lbl) => (
          <button
            key={lbl.id}
            type="button"
            data-testid={`network-label-${lbl.id}`}
            onClick={() => onSelectDevice(lbl.id)}
            style={{
              transform: `translate(-50%, -50%) translate(${lbl.x.toFixed(0)}px, ${lbl.y.toFixed(0)}px)`,
            }}
            className={`office-label pointer-events-auto absolute left-0 top-0 flex touch-manipulation items-center gap-1 whitespace-nowrap rounded-full border px-1.5 py-0.5 text-[9.5px] font-medium leading-tight shadow-md backdrop-blur-md transition sm:gap-1.5 sm:px-2.5 sm:py-1 sm:text-[11px] ${
              lbl.id === selectedDeviceId
                ? "border-[var(--accent)] bg-slate-950/92 text-white ring-1 ring-[var(--accent)]/60"
                : lbl.isSelf
                  ? "border-[var(--accent)]/45 bg-slate-950/84 text-white hover:border-[var(--accent)]"
                  : "border-white/18 bg-slate-950/80 text-slate-100 hover:border-white/45"
            }`}
          >
            <span
              className="h-1.5 w-1.5 shrink-0 rounded-full sm:h-2 sm:w-2"
              style={{
                backgroundColor: !lbl.online
                  ? "#64748b"
                  : lbl.connection === "relay"
                    ? "#f59e0b"
                    : lbl.connection === "lan"
                      ? "#8b6cff"
                      : "#26e2d0",
              }}
            />
            <span>{lbl.displayName}</span>
            {lbl.showLatency && lbl.latencyMs !== null ? (
              <span className="font-mono text-[10px] text-slate-300">
                {lbl.latencyMs.toFixed(1)}ms
              </span>
            ) : null}
          </button>
        ))}
      </div>
      <button
        type="button"
        onClick={handleResetCamera}
        className="glass-panel absolute bottom-2.5 right-2.5 rounded-full px-2.5 py-1 text-[11px] font-medium hover:border-[var(--accent)] sm:bottom-3 sm:right-3 sm:px-3 sm:py-1.5 sm:text-xs"
      >
        Reset camera
      </button>
    </div>
  );
}
