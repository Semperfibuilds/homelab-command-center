# Homelab Command Center Documentation

Welcome to the documentation index for **Homelab Command Center**. Every guide here is verified against the codebase and kept free of real personal data.

## Getting Started

- **[Project Overview](../README.md)** — Hero screenshots, feature overview, architecture diagram, and quick start.
- **[Setup Guide](SETUP.md)** — Quick install options, Tailscale Serve HTTPS setup, AI-assisted setup, and mobile PWA installation.
- **[Manual Setup](MANUAL-SETUP.md)** — Step-by-step manual installation from source without automated installers.
- **[AI-Assisted Setup Prompt](../SETUP-PROMPT.md)** — Pasteable prompt for Grok Bot, ChatGPT, Claude, Gemini, or local Ollama agents.

## Operations & Configuration

- **[Deployment & Operations](DEPLOYMENT.md)** — Docker Compose, Linux `systemd`, macOS `launchd`, Windows Scheduled Task, Raspberry Pi tuning, updates, uninstall/purge, and `DATA_DIR` backup & restore.
- **[Configuration Reference](CONFIGURATION.md)** — Every environment variable and runtime config setting cross-checked against `.env.example`, Docker Compose, installers, and `src/`.
- **[API Reference](API.md)** — Complete specification for all 15 Next.js API routes (`src/app/api/`), including methods, auth, request/response examples, and HTTP status codes.
- **[Bot Integration Guide](BOT-INTEGRATION.md)** — Connecting AI agents and scripts via Bot Ingest v1.0 ([`bot-ingest-schema.json`](bot-ingest-schema.json) and [`../scripts/push-bots-example.sh`](../scripts/push-bots-example.sh)).

## Architecture, Security & Support

- **[Architecture Overview](ARCHITECTURE.md)** — Source tree, 3D scene & label-decluttering design, API map, and local JSON storage layout.
- **[Security & Privacy Model](SECURITY.md)** — Authentication (`scrypt` + HMAC), SSRF protection, 2FA TOTP diagnostic console, local-only binding, and `npm run privacy:scan`.
- **[Troubleshooting](TROUBLESHOOTING.md)** — Step-by-step diagnostics and fixes for common setup, Tailscale, WebGL, auth, and ingest issues.
- **[FAQ](FAQ.md)** — Frequently asked questions on licensing, AI providers, Tailscale Serve vs Funnel, PWA support, and telemetry.

## Community, Governance & Legal

- **[Contributing Guide](../CONTRIBUTING.md)** — Development setup, commit rules, required checks, and PR checklist.
- **[Security Policy](../SECURITY.md)** — Supported versions and private vulnerability reporting via GitHub Security Advisories.
- **[Code of Conduct](../CODE_OF_CONDUCT.md)** — Contributor Covenant 2.1 community standards.
- **[Changelog](../CHANGELOG.md)** — Version history following Keep a Changelog.
- **[License (MIT)](../LICENSE)** — First-party application source code license (`Homelab Command Center Contributors`).
- **[Third-Party Asset Credits](../CREDITS.md)** & **[Office Asset Attribution Table](../public/office/CREDITS.md)** — Licenses and attributions for bundled 3D models, textures, fonts, and the CC BY-SA 3.0 Manhattan skyline panorama.
