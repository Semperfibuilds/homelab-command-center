// SPDX-License-Identifier: MIT
"use client";

import { useThree } from "@react-three/fiber";
import { useEffect } from "react";

export function XrBridge() {
  const gl = useThree((state) => state.gl);

  useEffect(() => {
    let session: XRSession | null = null;

    async function toggle() {
      if (!navigator.xr) return;
      if (session) {
        await session.end().catch(() => undefined);
        return;
      }
      try {
        session = await navigator.xr.requestSession("immersive-vr", {
          optionalFeatures: ["local-floor", "bounded-floor"],
        });
        session.addEventListener("end", () => {
          session = null;
          window.dispatchEvent(new CustomEvent("office-vr-changed", { detail: false }));
        });
        await gl.xr.setSession(session);
        window.dispatchEvent(new CustomEvent("office-vr-changed", { detail: true }));
      } catch {
        session = null;
        window.dispatchEvent(new CustomEvent("office-vr-changed", { detail: false }));
      }
    }

    const onToggle = () => {
      void toggle();
    };
    window.addEventListener("office-toggle-vr", onToggle);
    return () => {
      window.removeEventListener("office-toggle-vr", onToggle);
    };
  }, [gl]);

  return null;
}
