# Security Policy

## Supported Versions

Security fixes are backported to the latest release of each component:

| Component | Supported Version |
| --- | --- |
| Specification & Test Vectors (`SPEC.md`, `test-vectors/`) | Latest `spec-vX.Y.Z` release |
| Python SDK (`implementations/python`) | Latest `python-vX.Y.Z` release |
| TypeScript SDK (`implementations/ts`) | Latest `ts-vX.Y.Z` release |
| Rust SDK (`implementations/rust`) | Latest `rust-vX.Y.Z` release |
| Go SDK (`implementations/go`) | Latest `implementations/go/vX.Y.Z` release |
| Kotlin SDK (`implementations/kotlin`) | Latest `kotlin-vX.Y.Z` release |
| Web App (`apps/web`) | Latest deployed build |
| Edge Tile Proxy (`apps/edge`) | Latest deployed Worker |

## Scope

Please report security issues affecting any of the following areas:

- **Specification and code parsers:** Denial-of-service inputs, parser ambiguities, confusable Unicode handling, integer overflow, or validation bypasses against `SPEC.md` §7.
- **SDK implementations:** Memory safety issues, panics on untrusted input, unexpected resource exhaustion, or divergence from canonical invalid-input rejection vectors.
- **Edge tile proxy (`apps/edge`):** API key exposure, SSRF or URL manipulation, cache poisoning (including caching error payloads), CORS/origin bypasses, or rate-limit bypasses.
- **Web explorer (`apps/web`):** XSS in Markdown or URL hash rendering, unsafe redirect handling, or dependency vulnerabilities.

## Reporting a Vulnerability

Do not open a public GitHub issue for suspected security vulnerabilities.

Instead, report vulnerabilities privately through [GitHub Security Advisories](https://github.com/ehmjayy/hexzone/security/advisories/new).

Include as much of the following as you can:

1. Affected component(s) and version or commit SHA.
2. Minimal reproduction input or request (for example, a Hexzone string, coordinates, or HTTP request).
3. Impact summary and any suggested mitigation.

## Disclosure Process

- We aim to acknowledge private reports within **3 business days**.
- We will provide a status update and remediation timeline within **7 business days** after confirming the issue.
- Once a fix is released, we will publish a security advisory crediting the reporter unless anonymity is requested.
