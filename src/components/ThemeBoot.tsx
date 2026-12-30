// SPDX-License-Identifier: MIT
"use client";

import { useEffect } from "react";
import { useCommandCenter } from "@/store/command-center";

export function ThemeBoot() {
  const hydrateTheme = useCommandCenter((s) => s.hydrateTheme);
  const hydrateQuality = useCommandCenter((s) => s.hydrateQuality);

  useEffect(() => {
    hydrateTheme();
    hydrateQuality(window.innerWidth);
  }, [hydrateTheme, hydrateQuality]);

  return null;
}
