// SPDX-License-Identifier: MIT
import * as THREE from "three";

export function createMonitorTexture(input: {
  name: string;
  status: string;
  completionPct: number | null;
  accent: string;
  lead: boolean;
}): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 320;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const paused = input.status === "paused";
  ctx.fillStyle = paused ? "#0b1018" : "#07111d";
  ctx.fillRect(0, 0, 512, 320);

  ctx.fillStyle = input.accent;
  ctx.fillRect(0, 0, 512, 10);

  ctx.fillStyle = "#e2e8f0";
  ctx.font = "600 28px sans-serif";
  ctx.fillText(input.name.slice(0, 22), 24, 58);

  ctx.fillStyle = statusColor(input.status);
  ctx.font = "600 20px sans-serif";
  ctx.fillText(
    (input.status || "idle").replace("waiting_on_human", "needs you").replaceAll("_", " ").toUpperCase(),
    24,
    92,
  );

  if (input.lead) {
    ctx.fillStyle = "#f5a524";
    ctx.font = "700 16px sans-serif";
    ctx.fillText("LEAD", 430, 58);
  }

  const pct = Math.max(0, Math.min(100, input.completionPct ?? 0));
  ctx.fillStyle = "#1e293b";
  ctx.fillRect(24, 118, 464, 16);
  ctx.fillStyle = input.accent;
  ctx.fillRect(24, 118, Math.max(8, (pct / 100) * 464), 16);

  ctx.fillStyle = "#94a3b8";
  ctx.font = "16px sans-serif";
  ctx.fillText(input.completionPct == null ? "No checklist" : `${pct}% complete`, 24, 160);

  const bars = [42, 70, 54, 88, 63, 76, 49];
  bars.forEach((height, index) => {
    ctx.fillStyle = index % 2 === 0 ? input.accent : "#38bdf8";
    ctx.globalAlpha = paused ? 0.25 : 0.9;
    ctx.fillRect(28 + index * 36, 280 - height, 22, height);
  });
  ctx.globalAlpha = 1;

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function statusColor(status: string): string {
  switch (status) {
    case "working":
      return "#22d3ee";
    case "communicating":
      return "#38bdf8";
    case "waiting_on_human":
      return "#f5a524";
    case "paused":
      return "#64748b";
    case "idle":
      return "#94a3b8";
    default:
      return "#94a3b8";
  }
}
