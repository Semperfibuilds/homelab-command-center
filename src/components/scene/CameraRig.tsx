// SPDX-License-Identifier: MIT
"use client";

import { OrbitControls } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import type { MutableRefObject } from "react";
import { useEffect, useRef } from "react";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import * as THREE from "three";
import {
  CAMERA_ORBIT,
  OFFICE_CEILING_HEIGHT,
  fitOverviewCamera,
  maxOrbitDistance,
  overviewFov,
  type OfficeLayout,
} from "@/lib/office-layout";
import { useCommandCenter } from "@/store/command-center";

function clampGoalToOrbitLimits(
  pos: [number, number, number],
  target: [number, number, number],
  isPhone: boolean,
): [number, number, number] {
  const maxPolar = isPhone ? CAMERA_ORBIT.maxPolarPhone : CAMERA_ORBIT.maxPolar;
  const minPolar = CAMERA_ORBIT.minPolar;
  const dx = pos[0] - target[0];
  const dz = pos[2] - target[2];
  const horiz = Math.hypot(dx, dz);
  const minY = Math.max(1.55, target[1] + horiz / Math.tan(maxPolar - 0.01));
  const maxY = Math.min(
    OFFICE_CEILING_HEIGHT - 1.25,
    target[1] + horiz / Math.tan(minPolar + 0.01),
  );
  const clampedY = THREE.MathUtils.clamp(pos[1], minY, Math.max(minY, maxY));
  return [pos[0], clampedY, pos[2]];
}

function clampTargetToFloor(
  target: [number, number, number],
  layout: OfficeLayout,
): [number, number, number] {
  const { minX, maxX, minZ, maxZ } = layout.bounds;
  const inset = 1.6;
  return [
    THREE.MathUtils.clamp(target[0], minX + inset, maxX - inset),
    THREE.MathUtils.clamp(target[1], 0.75, 2.6),
    THREE.MathUtils.clamp(target[2], minZ + inset, maxZ - inset),
  ];
}

export function CameraRig({
  layout,
  positions,
  livePositionsRef,
}: {
  layout: OfficeLayout;
  positions: Record<string, [number, number, number]>;
  livePositionsRef?: MutableRefObject<Record<string, [number, number, number]>>;
}) {
  const controls = useRef<OrbitControlsImpl>(null);
  const getThree = useThree((state) => state.get);
  const size = useThree((state) => state.size);
  const preset = useCommandCenter((s) => s.cameraPreset);
  const nonce = useCommandCenter((s) => s.cameraRevision);
  const focusBotId = useCommandCenter((s) => s.cameraFocusBotId);
  const animating = useRef(false);
  const initialized = useRef(false);
  const layoutRef = useRef(layout);
  const positionsRef = useRef(positions);
  const sizeRef = useRef(size);
  const phone = size.width < 768 || size.width / Math.max(size.height, 1) < 0.85;
  const fitted = fitOverviewCamera(layout, size.width / Math.max(size.height, 1), phone);
  const goalPos = useRef(new THREE.Vector3(...fitted.position));
  const goalTarget = useRef(new THREE.Vector3(...fitted.target));

  useEffect(() => {
    layoutRef.current = layout;
    positionsRef.current = positions;
    sizeRef.current = size;
  }, [layout, positions, size]);

  const layoutKey = `${layout.bounds.minX.toFixed(2)},${layout.bounds.maxX.toFixed(2)},${layout.bounds.minZ.toFixed(2)},${layout.bounds.maxZ.toFixed(2)}`;

  useEffect(() => {
    const currentLayout = layoutRef.current;
    const currentPositions = positionsRef.current;
    const currentSize = sizeRef.current;
    const isPhone =
      currentSize.width < 768 || currentSize.width / Math.max(currentSize.height, 1) < 0.85;

    const livePos = focusBotId ? livePositionsRef?.current[focusBotId] : undefined;
    const botPos = livePos ?? (focusBotId ? currentPositions[focusBotId] : undefined);

    if (focusBotId && botPos) {
      const [bx, , bz] = botPos;
      const { minX, maxX, minZ, maxZ } = currentLayout.bounds;
      const onRight = bx > (minX + maxX) / 2;
      const onFront = bz > (minZ + maxZ) / 2;
      const camX = THREE.MathUtils.clamp(bx + (onRight ? -2.2 : 2.2), minX + 2.0, maxX - 2.0);
      const camZ = THREE.MathUtils.clamp(bz + (onFront ? -2.6 : 2.6), minZ + 2.0, maxZ - 2.0);
      const target = clampTargetToFloor([bx, 1.15, bz], currentLayout);
      goalPos.current.set(...clampGoalToOrbitLimits([camX, 2.55, camZ], target, isPhone));
      goalTarget.current.set(...target);
      animating.current = true;
      return;
    }
    if (preset === "overview") {
      const next = fitOverviewCamera(
        currentLayout,
        currentSize.width / Math.max(currentSize.height, 1),
        isPhone,
      );
      const clampedTarget = clampTargetToFloor(next.target, currentLayout);
      goalPos.current.set(...clampGoalToOrbitLimits(next.position, clampedTarget, isPhone));
      goalTarget.current.set(...clampedTarget);
      if (!initialized.current) {
        const { camera } = getThree();
        camera.position.copy(goalPos.current);
        if (controls.current) {
          controls.current.target.copy(goalTarget.current);
          controls.current.update();
        }
        initialized.current = true;
      }
      animating.current = true;
      return;
    }
    const next = currentLayout.camera[preset] ?? currentLayout.camera.overview;
    if (!next) return;
    const clampedTarget = clampTargetToFloor(next.target, currentLayout);
    goalPos.current.set(...clampGoalToOrbitLimits(next.position, clampedTarget, isPhone));
    goalTarget.current.set(...clampedTarget);
    animating.current = true;
  }, [preset, nonce, focusBotId, layoutKey, size.width, size.height, getThree, livePositionsRef]);

  useEffect(() => {
    const orbit = controls.current;
    if (!orbit) return;
    const cancelAnimation = () => {
      animating.current = false;
    };
    orbit.addEventListener("start", cancelAnimation);
    return () => {
      orbit.removeEventListener("start", cancelAnimation);
    };
  }, []);

  useFrame((_, delta) => {
    const orbit = controls.current;
    if (!orbit) return;
    const { camera } = getThree();
    const isPhone =
      sizeRef.current.width < 768 ||
      sizeRef.current.width / Math.max(sizeRef.current.height, 1) < 0.85;
    const nextFov = overviewFov(isPhone);
    if (camera instanceof THREE.PerspectiveCamera && camera.fov !== nextFov) {
      camera.fov = nextFov;
      camera.updateProjectionMatrix();
    }
    if (animating.current) {
      const step = 1 - Math.exp(-delta * 4.2);
      camera.position.lerp(goalPos.current, step);
      orbit.target.lerp(goalTarget.current, step);
      if (
        camera.position.distanceTo(goalPos.current) < 0.05 &&
        orbit.target.distanceTo(goalTarget.current) < 0.05
      ) {
        animating.current = false;
      }
    }
    const [tx, ty, tz] = clampTargetToFloor(
      [orbit.target.x, orbit.target.y, orbit.target.z],
      layout,
    );
    orbit.target.set(tx, ty, tz);
    camera.position.y = THREE.MathUtils.clamp(
      camera.position.y,
      1.55,
      OFFICE_CEILING_HEIGHT - 1.25,
    );
    orbit.update();
    if (camera.position.y > OFFICE_CEILING_HEIGHT - 1.25) {
      camera.position.y = OFFICE_CEILING_HEIGHT - 1.25;
    } else if (camera.position.y < 1.55) {
      camera.position.y = 1.55;
    }
    camera.updateMatrixWorld();
  });

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      rotateSpeed={phone ? 0.72 : 0.85}
      minDistance={3.0}
      maxDistance={maxOrbitDistance(layout, phone)}
      minPolarAngle={CAMERA_ORBIT.minPolar}
      maxPolarAngle={phone ? CAMERA_ORBIT.maxPolarPhone : CAMERA_ORBIT.maxPolar}
      minAzimuthAngle={CAMERA_ORBIT.minAzimuth}
      maxAzimuthAngle={CAMERA_ORBIT.maxAzimuth}
      enablePan
      panSpeed={0.55}
    />
  );
}
