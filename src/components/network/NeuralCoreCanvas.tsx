// SPDX-License-Identifier: MIT
"use client";

import { useEffect, useMemo, useRef, useState } from "react";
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
  const [resetTick, setResetTick] = useState(0);
  const controlsRef = useRef<OrbitControls | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const palette = useMemo(() => PALETTES[theme] ?? PALETTES.neural, [theme]);

  useEffect(() => {
    const host = containerRef.current;
    if (!host) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: quality !== "low",
        powerPreference: "high-performance",
        alpha: false,
      });
    } catch {
      onWebglFallback();
      return;
    }

    const dprCap = quality === "high" ? 2 : quality === "balanced" ? 1.5 : 1;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap));
    renderer.setSize(host.clientWidth || 800, host.clientHeight || 500);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = palette.light ? 1.1 : 1.05;
    host.innerHTML = "";
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(palette.bg);
    const initW = host.clientWidth || 800;
    const initH = host.clientHeight || 500;
    scene.fog = new THREE.FogExp2(palette.bg, initW < 640 ? 0.008 : 0.011);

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

    let userInteracted = false;
    const onControlStart = () => {
      userInteracted = true;
    };
    controls.addEventListener("start", onControlStart);

    // Lighting
    const amb = new THREE.AmbientLight(palette.light ? 0xffffff : 0xcbd5e1, palette.light ? 1.05 : 0.48);
    scene.add(amb);
    const keyLight = new THREE.DirectionalLight(0xffffff, palette.light ? 1.4 : 1.15);
    keyLight.position.set(14, 22, 14);
    scene.add(keyLight);
    const coreLight = new THREE.PointLight(palette.primary, 4.5, 28, 1.5);
    coreLight.position.set(0, 2.8, 0);
    scene.add(coreLight);
    const rimLight = new THREE.PointLight(palette.secondary, 3.0, 32, 1.6);
    rimLight.position.set(-10, 8, -10);
    scene.add(rimLight);

      // Dark slate grid floor
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(46, 64),
      new THREE.MeshStandardMaterial({
        color: palette.floor,
        roughness: 0.72,
        metalness: 0.35,
      }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.05;
    scene.add(floor);

    const grid = new THREE.PolarGridHelper(28, 12, 6, 64, palette.secondary, palette.primary);
    grid.position.y = 0.01;
    (grid.material as THREE.Material).transparent = true;
    (grid.material as THREE.Material).opacity = palette.light ? 0.22 : 0.28;
    scene.add(grid);

    // Architectural background server monoliths
    if (quality !== "low") {
      const monolithGeo = new THREE.BoxGeometry(1.8, 14, 1.8);
      const monolithMat = new THREE.MeshStandardMaterial({
        color: palette.monolith,
        roughness: 0.6,
        metalness: 0.4,
      });
      const count = 16;
      const monoliths = new THREE.InstancedMesh(monolithGeo, monolithMat, count);
      const dummy = new THREE.Object3D();
      for (let i = 0; i < count; i += 1) {
        const ang = (i / count) * Math.PI * 2 + 0.15;
        const r = 24 + (i % 3) * 3.2;
        dummy.position.set(Math.cos(ang) * r, 6.2 + (i % 2) * 1.4, Math.sin(ang) * r);
        dummy.rotation.set(0, -ang, 0);
        dummy.updateMatrix();
        monoliths.setMatrixAt(i, dummy.matrix);
      }
      scene.add(monoliths);
    }

    // Central Multi-layered Geodesic Neural Core
    const coreGroup = new THREE.Group();
    coreGroup.position.set(0, 2.8, 0);
    scene.add(coreGroup);

    const innerKernel = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.42, 2),
      new THREE.MeshStandardMaterial({
        color: 0x0b1124,
        emissive: palette.secondary,
        emissiveIntensity: 0.65,
        roughness: 0.2,
        metalness: 0.85,
      }),
    );
    coreGroup.add(innerKernel);

    const outerCage = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.78, 1),
      new THREE.MeshBasicMaterial({
        color: palette.primary,
        wireframe: true,
        transparent: true,
        opacity: 0.62,
      }),
    );
    coreGroup.add(outerCage);

    // Gyroscopic compute rings
    const ringSpecs = [
      { r: 2.6, tube: 0.032, rx: 0.35, rz: 0.18, color: palette.primary, speed: 0.32 },
      { r: 3.1, tube: 0.024, rx: 1.15, rz: -0.42, color: palette.secondary, speed: -0.24 },
      { r: 3.55, tube: 0.018, rx: -0.68, rz: 0.72, color: palette.primary, speed: 0.16 },
    ];
    const rings: { mesh: THREE.Mesh; speed: number }[] = [];
    for (const sp of ringSpecs) {
      const m = new THREE.Mesh(
        new THREE.TorusGeometry(sp.r, sp.tube, 14, 72),
        new THREE.MeshBasicMaterial({ color: sp.color, transparent: true, opacity: 0.75 }),
      );
      m.rotation.set(sp.rx, 0, sp.rz);
      coreGroup.add(m);
      rings.push({ mesh: m, speed: sp.speed });
    }

    // Synaptic particle halo
    const particleCount = quality === "high" ? 360 : quality === "balanced" ? 180 : 80;
    const pPositions = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i += 1) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const rad = 2.0 + Math.random() * 2.4;
      pPositions[i * 3] = rad * Math.sin(phi) * Math.cos(theta);
      pPositions[i * 3 + 1] = rad * Math.cos(phi);
      pPositions[i * 3 + 2] = rad * Math.sin(phi) * Math.sin(theta);
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute("position", new THREE.BufferAttribute(pPositions, 3));
    const particles = new THREE.Points(
      pGeo,
      new THREE.PointsMaterial({
        color: palette.primary,
        size: 0.09,
        transparent: true,
        opacity: 0.75,
      }),
    );
    coreGroup.add(particles);

    // Orbital Device Pedestals + Synaptic Links + Traveling Packets
    interface NodeRecord {
      device: HomelabDevice;
      anchor: THREE.Vector3;
      pulseMesh?: THREE.Mesh;
      curve?: THREE.QuadraticBezierCurve3;
      phase: number;
    }

    const nodeRecords: NodeRecord[] = [];
    const pickTargets: THREE.Object3D[] = [];
    const nonSelf = devices.filter((d) => !d.isSelf);
    const selfDev = devices.find((d) => d.isSelf);

    if (selfDev) {
      nodeRecords.push({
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

      const linkColor = !dev.online
        ? palette.linkOff
        : dev.connection === "relay"
          ? palette.linkRelay
          : dev.connection === "lan"
            ? palette.linkLan
            : palette.linkDirect;

      const pedGroup = new THREE.Group();
      pedGroup.position.set(x, 0, z);
      scene.add(pedGroup);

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
      pickTargets.push(ped);

      const rim = new THREE.Mesh(
        new THREE.TorusGeometry(1.12, 0.06, 12, 36),
        new THREE.MeshBasicMaterial({
          color: dev.id === selectedDeviceId ? 0xffffff : linkColor,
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
      pickTargets.push(hw);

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
      scene.add(line);

      let pulseMesh: THREE.Mesh | undefined;
      if (dev.online) {
        pulseMesh = new THREE.Mesh(
          new THREE.SphereGeometry(0.14, 10, 10),
          new THREE.MeshBasicMaterial({ color: linkColor }),
        );
        scene.add(pulseMesh);
      }

      nodeRecords.push({
        device: dev,
        anchor: new THREE.Vector3(x, pedestalY + 2.25, z),
        pulseMesh,
        curve,
        phase: idx * 0.17,
      });
    });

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
      const hits = raycaster.intersectObjects(pickTargets, true);
      const hitId = hits[0]?.object?.userData?.deviceId;
      if (typeof hitId === "string") {
        onSelectDevice(hitId);
      }
    };
    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    renderer.domElement.addEventListener("pointerup", onPointerUp);

    const onResize = () => {
      if (!host) return;
      const w = host.clientWidth || 800;
      const h = host.clientHeight || 500;
      const pose = computeNeuralCameraPose(w, h);
      camera.fov = pose.fov;
      camera.aspect = w / Math.max(h, 1);
      camera.updateProjectionMatrix();
      controls.maxDistance = pose.maxDistance;
      if (!userInteracted) {
        camera.position.set(...pose.position);
        controls.target.set(...pose.target);
        controls.update();
      }
      renderer.setSize(w, h);
    };
    const ro = new ResizeObserver(onResize);
    ro.observe(host);

    let rafId = 0;
    const clock = new THREE.Clock();
    const tmpVec = new THREE.Vector3();
    const coreCenterVec = new THREE.Vector3();
    const coreRimVec = new THREE.Vector3();
    const camSpaceVec = new THREE.Vector3();
    let labelTimer = 1;

    const animate = () => {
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

      for (const rec of nodeRecords) {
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
        for (const rec of nodeRecords) {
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
          selectedDeviceId,
          coreX,
          coreY,
          coreRadiusPx,
        });
        setLabels(next);
      }
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      controls.removeEventListener("start", onControlStart);
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      renderer.domElement.removeEventListener("pointerup", onPointerUp);
      controls.dispose();
      renderer.dispose();
    };
  }, [devices, palette, quality, selectedDeviceId, onSelectDevice, onWebglFallback, resetTick]);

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
        onClick={() => setResetTick((v) => v + 1)}
        className="glass-panel absolute bottom-2.5 right-2.5 rounded-full px-2.5 py-1 text-[11px] font-medium hover:border-[var(--accent)] sm:bottom-3 sm:right-3 sm:px-3 sm:py-1.5 sm:text-xs"
      >
        Reset camera
      </button>
    </div>
  );
}
