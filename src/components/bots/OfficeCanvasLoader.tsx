// SPDX-License-Identifier: MIT
"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { FloorPlan2D } from "./FloorPlan2D";

const OfficeCanvas = dynamic(() => import("../scene/OfficeCanvas"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-[#060d1f] text-xs text-slate-400">
      Loading 3D Manhattan penthouse office…
    </div>
  ),
});

function detectWebGL(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const canvas = document.createElement("canvas");
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext("webgl2") || canvas.getContext("webgl")),
    );
  } catch {
    return false;
  }
}

export function OfficeCanvasLoader() {
  const [hasWebGL] = useState<boolean>(() => detectWebGL());

  if (!hasWebGL) {
    return <FloorPlan2D fallbackReason="WebGL unavailable — showing interactive 2D floor plan." />;
  }

  return <OfficeCanvas />;
}
