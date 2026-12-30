# Third-Party Asset Credits & Licenses

## License Boundary (Code vs. Bundled Assets)

- **First-party application source code** (`src/`, `scripts/`, installers, tests, configuration, and documentation): Licensed under the **[MIT License](LICENSE)** (`Copyright (c) 2026 Homelab Command Center Contributors`).
- **Bundled third-party static assets** (`public/`): 3D models, PBR textures, HDRI lighting maps, local fonts, and the 360-degree Manhattan skyline panorama are **not** relicensed under MIT; each remains under its original upstream license listed below (including **CC BY-SA 3.0** for the modified Manhattan skyline panorama derivatives).

## Summary

| Asset Group | License | Details |
|---|---|---|
| 360-degree Manhattan skyline panorama (`public/office/skyline/manhattan-360-*.jpg`) | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) | "360 view from ESB" by Benjamin W. via [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:360%E6%99%AF%E8%A7%82%E8%87%AA%E5%B8%9D%E5%9B%BD%E5%A4%A7%E5%8E%A6360view_from_ESB_-_panoramio.jpg). Modified: deduplicated overlap, leveled horizon, blended join, resized to 8192×4096 (desktop) and 4096×2048 (phone). Derivatives remain CC BY-SA 3.0. |
| Humanoid robot character (`public/office/characters/optimus-style-robot.glb`, `seated-robot.glb`) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | Derived from Quaternius Universal Animation Library (`public/office/characters/LICENSE`), restyled with white shell panels, black joints, and glossy faceplate while preserving the 53-joint rig and 9 animations. |
| Interior & Neural Core HDRI (`public/office/hdri/lebombo_1k.hdr`, `public/hdri/neon_photostudio.hdr`) | [CC0 1.0](https://polyhaven.com/license) | Greg Zaal / Poly Haven (`lebombo`, `neon_photostudio`). |
| Office furniture, rugs, and fixtures (`public/office/models/*.glb`) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), [Apache-2.0](https://www.apache.org/licenses/LICENSE-2.0) | Poly Haven (CC0), Amazon Berkeley Objects (CC BY 4.0), NVIDIA SimReady Assets (CC BY 4.0), Objaverse 1.0 / Sketchfab authors (CC BY 4.0), and Lightwheel Kitchen Assets via UT Austin RoboCasa365 (Apache-2.0). Full per-model table in [`public/office/CREDITS.md`](public/office/CREDITS.md). |
| PBR textures (`public/office/textures/*`) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | ambientCG and Poly Haven. |
| Local fonts (`public/fonts/*.ttf`) | [SIL OFL 1.1](https://openfontlicense.org/) | Space Grotesk, Instrument Sans, Geist Mono (served locally with zero external CDN requests). |
| 3D Neural Core hardware models | MIT | Procedural Three.js geometry and GLSL shaders written for this project. |

For the complete per-file attribution table including source URLs and modification notices,
see [`public/office/CREDITS.md`](public/office/CREDITS.md).
