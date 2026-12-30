// SPDX-License-Identifier: MIT
"use client";

import { Canvas } from "@react-three/fiber";
import { Suspense } from "react";
import * as THREE from "three";
import { qualityDpr } from "@/lib/quality";
import { useCommandCenter } from "@/store/command-center";
import { OfficeScene } from "./OfficeScene";
import { XrBridge } from "./XrBridge";

export default function OfficeCanvas() {
  const quality = useCommandCenter((s) => s.quality);

  return (
    <Canvas
      data-testid="office-canvas"
      shadows={quality !== "low"}
      dpr={qualityDpr(quality)}
      camera={{ position: [0, 5.75, 16.5], fov: 50, near: 0.1, far: 900 }}
      gl={{
        antialias: quality !== "high",
        alpha: false,
        powerPreference: "high-performance",
      }}
      onCreated={({ gl }) => {
        gl.setClearColor("#060d1f");
        gl.xr.enabled = true;
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 0.98;
        gl.shadowMap.type = THREE.PCFShadowMap;
      }}
      fallback={null}
    >
      <Suspense fallback={null}>
        <OfficeScene />
        <XrBridge />
      </Suspense>
    </Canvas>
  );
}
