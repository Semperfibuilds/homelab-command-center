// SPDX-License-Identifier: MIT
"use client";

import { Clone, useGLTF } from "@react-three/drei";
import { useMemo } from "react";

export function GltfProp({
  url,
  position,
  rotation = [0, 0, 0],
  scale = 1,
  castShadow = true,
}: {
  url: string;
  position: [number, number, number];
  rotation?: [number, number, number];
  scale?: number | [number, number, number];
  castShadow?: boolean;
}) {
  const gltf = useGLTF(url);
  const scene = useMemo(() => gltf.scene, [gltf.scene]);
  return (
    <Clone
      object={scene}
      position={position}
      rotation={rotation}
      scale={scale}
      castShadow={castShadow}
      receiveShadow
    />
  );
}
