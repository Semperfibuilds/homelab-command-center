# Security Policy

## Supported Versions

Security fixes are released on the latest minor version of **Homelab Command Center**:

| Version | Supported |
| --- | --- |
| `1.0.x` | Yes |
| `< 1.0.0` | No |

---

## Reporting a Vulnerability

**Please do not report security vulnerabilities via public GitHub issues, discussions, or pull requests.**

Instead, submit a private report through GitHub Security Advisories:

- **Private Vulnerability Reporting:** [Open a GitHub Security Advisory](https://github.com/Semperfibuilds/homelab-command-center/security/advisories/new)

### What to Include
- A clear description of the vulnerability and affected component (for example: authentication, SSRF guard, Bot Ingest API, or 2FA diagnostic console)
- Minimal reproduction steps or proof-of-concept request/response
- Impact assessment and any suggested remediation

Maintainers aim to acknowledge private advisories within **3 business days** and coordinate disclosure once a fix is verified.

---

## Security Architecture & Hardening Details

For a complete technical breakdown of the threat model, `scrypt` + HMAC session authentication, fail-closed SSRF protection, persistent TOTP lockout & Funnel rejection, local-only binding, and the automated privacy gate (`npm run privacy:scan`), see **[docs/SECURITY.md](docs/SECURITY.md)**.
