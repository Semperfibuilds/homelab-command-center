// SPDX-License-Identifier: MIT
"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { SMAAPass } from "three/addons/postprocessing/SMAAPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import type { QualityLevel } from "@/lib/quality";

export function PostFX({ quality }: { quality: QualityLevel }) {
  const { gl, scene, camera, size } = useThree();
  const composer = useMemo(() => {
    if (quality !== "high") return null;
    const next = new EffectComposer(gl);
    next.addPass(new RenderPass(scene, camera));
    next.addPass(
      new UnrealBloomPass(
        new THREE.Vector2(size.width, size.height),
        0.07,
        0.35,
        0.96,
      ),
    );
    next.addPass(new SMAAPass());
    next.addPass(new OutputPass());
    return next;
  }, [gl, scene, camera, quality, size.width, size.height]);

  useEffect(() => {
    composer?.setSize(size.width, size.height);
    return () => {
      composer?.dispose();
    };
  }, [composer, size.width, size.height]);

  useFrame(
    () => {
      if (composer) composer.render();
    },
    quality === "high" ? 1 : 0,
  );

  return null;
}
