# Contributing to Homelab Command Center

Thank you for contributing to **Homelab Command Center**. All contributions to first-party source code are licensed under the [MIT License](LICENSE) (`Copyright (c) 2026 Homelab Command Center Contributors`).

---

## Development Setup

### Prerequisites
- **Node.js 20+** and **npm**
- **Git**
- Optional: **Tailscale** (only required when testing live tailnet discovery; Demo Mode works completely offline)

### Local Run
```bash
git clone https://github.com/Semperfibuilds/homelab-command-center.git
cd homelab-command-center
npm install
DEMO_MODE=true npm run dev
```

Open `http://127.0.0.1:3847` and complete the first-run passphrase bootstrap (minimum 12 characters).

---

## Branch & Commit Conventions

1. Create a focused branch off `main` (for example: `feat/latency-sparklines`, `fix/mobile-drawer-scroll`, or `docs/api-examples`).
2. Use clear, concise **Conventional Commits** messages:
   - `feat:` — new user-facing capability
   - `fix:` — bug fix or security hardening
   - `docs:` — documentation or screenshot updates
   - `test:` — test coverage additions or updates
   - `chore:` — maintenance, dependencies, or tooling
3. Include `// SPDX-License-Identifier: MIT` at the top of any new first-party source file in `src/` or `scripts/`.
4. **Never commit secrets, `.env` files, personal emails, real `.ts.net` tailnet hostnames, or non-demo IP addresses.** Configure Git with a GitHub noreply email (`<id>+<username>@users.noreply.github.com`) if you prefer to keep your personal email out of commit metadata.
5. **Screenshots:** Capture screenshots exclusively in **Demo Mode** (`DEMO_MODE=true`) using the fictional `aurora-lab.example.ts.net` dataset and optimize images under `docs/screenshots/` to stay under ~400 KB each.

---

## Required Local Checks

Before opening or updating a pull request, run the full verification suite:

```bash
npm run privacy:scan
npm run lint
npm run typecheck
npm test
npm run build
```

All five checks must pass with zero errors.

---

## Pull Request Checklist

- [ ] Code changes stay focused on a single logical improvement or fix.
- [ ] New first-party files in `src/` or `scripts/` include `// SPDX-License-Identifier: MIT`.
- [ ] Third-party assets (if any) have compatible open licenses and full attribution in `CREDITS.md` and `public/office/CREDITS.md`.
- [ ] Relevant tests under `tests/` and documentation under `docs/` or `README.md` are updated.
- [ ] `npm run privacy:scan`, `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build` all pass locally.
- [ ] No real personal names, emails, tailnet domains, LAN/CGNAT IPs, or secrets appear in diffs, screenshots, or commit metadata.

---

## Code of Conduct & Security

- All contributors are expected to follow our [Code of Conduct](CODE_OF_CONDUCT.md).
- Please do **not** open public issues for security vulnerabilities; report them privately per [SECURITY.md](SECURITY.md).
