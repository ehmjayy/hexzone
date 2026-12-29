# Versioning & Release Policy

Hexzone versions the **specification** and each **implementation** independently using [Semantic Versioning 2.0.0](https://semver.org/) and [Conventional Commits](https://www.conventionalcommits.org/), automated with [release-please](https://github.com/googleapis/release-please).

## 1. Independent Components

| Component | Path | Tag Format | Version Source | Artifact |
| --- | --- | --- | --- | --- |
| Specification & Test Vectors | `.` | `spec-vX.Y.Z` | `version.txt` | `SPEC.md`, `REQUIREMENTS.md`, `test-vectors/` archive, `hexzone-<label>-SHA256SUMS.txt` |
| TypeScript SDK (`hexzone`) | `implementations/ts` | `ts-vX.Y.Z` | `package.json` | Compiled `hexzone-<ver>.tgz` (ESM `.js` + `.d.ts`) |
| Python SDK (`hexzone`) | `implementations/python` | `python-vX.Y.Z` | `pyproject.toml` | `hexzone-<ver>.whl` + `hexzone-<ver>.tar.gz` |
| Rust SDK (`hexzone`) | `implementations/rust` | `rust-vX.Y.Z` | `Cargo.toml` | `hexzone-<ver>.crate` |
| Go SDK (`hexzone`) | `implementations/go` | `implementations/go/vX.Y.Z` | `.release-please-manifest.json` + `hexzone/hexzone.go` | Git submodule tag + `hexzone-go-<ver>.tar.gz` |
| Kotlin SDK (`hexzone-kotlin`) | `implementations/kotlin` | `kotlin-vX.Y.Z` | `version.txt` + `build.gradle.kts` | `hexzone-kotlin-<ver>.jar` + `-sources.jar` (Maven Central via Sonatype Central Portal) |
| Docs & Explorer Website | `apps/web` | `web-vX.Y.Z` | `apps/web/package.json` | Beta (`beta.hexzone.org` on `main`) & Prod (`hexzone.org` via GitHub Pages on `release-please` merges) |
| Edge Tile Proxy | `apps/edge` | Unversioned | N/A | Cloudflare Worker (`tiles.hexzone.org`) deployed on `main` changes |

*Note:* Go module resolution requires subdirectory modules to use `<path>/vX.Y.Z` tags, so `implementations/go` sets `"tag-separator": "/"` in `release-please-config.json` while the other components keep `<component>-vX.Y.Z`.

Releases are published as **GitHub Releases** and, starting at `v1.0.0`, attach to public package registries (PyPI, npm, crates.io, Go module proxy tags, and Maven Central via Sonatype Central Portal) using OIDC trusted publishing where supported.

## 2. Three Distinct Version Numbers

Keep these three concepts separate:

1. **Spec version (`spec-vX.Y.Z`):** Versions the normative math, encoding rules, API contract, and expected test-vector outputs in [SPEC.md](SPEC.md), [REQUIREMENTS.md](REQUIREMENTS.md), and [test-vectors/](test-vectors/README.md).
2. **Test-vector `schema_version` (`1.0`):** Defined in [test-vectors/generate.py](test-vectors/generate.py). Versions *only* the JSON envelope structure (such as `{"bigint": "..."}` and `{"special": "nan"}` tags), not the mathematical spec.
3. **Implementation version (`<lang>-vX.Y.Z`):** Versions each SDK independently. Every SDK exposes `SPEC_VERSION` (matching the spec release it implements) so conformance is explicit and inspectable.

## 3. Spec SemVer Rules

| Bump | Pre-`1.0.0` (`0.x.y`) | Post-`1.0.0` (frozen core) |
| --- | --- | --- |
| **MAJOR** (`2.0.0`) | N/A | Any change that alters an existing canonical code, changes centroid/bounds/neighbor outputs, or breaks validation rules. |
| **MINOR** (`x.Y.0`) | Normative changes to math, encoding, or required API behavior. | Backward-compatible normative additions (new optional helper, new test vectors covering existing behavior). |
| **PATCH** (`x.y.Z`) | Editorial clarifications, ambiguity fixes, or added test vectors that do not invalidate existing conforming outputs. | Prose fixes, typos, and clarifications matching existing reference behavior. |

- **`spec-v1.0.0` milestone:** Reserved until core math and vectors are proven across multiple independent language implementations with no normative changes required, following a `spec-v1.0.0-rc.1` soak period.
- **Non-normative docs:** Use `docs:` commits for explanatory updates in [docs/CONCEPTS.md](docs/CONCEPTS.md) and [docs/COMPARISONS.md](docs/COMPARISONS.md). Those paths are excluded from the `spec` component so diagram/copy edits do not trigger spec releases.
- **Spec-version parity policy:** CI enforces exact version matching across `SPEC.md`, `version.txt`, `apps/web`, `test-vectors/*.json` (`spec_version`), and every SDK's `SPEC_VERSION` (`SpecVersion` in Go). Use `docs:` commits for purely editorial clarifications or typo fixes in `SPEC.md` so they do not trigger unnecessary `spec` patch bumps. Keep exact matching during `0.x` and prerelease series (such as `1.0.0-rc.*`) because normative fixes can still land between release candidates, and revisit `major.minor` matching for post-`1.0.0` stable releases only if patch-bump churn across all 5 SDKs becomes frequent.

## 4. Release Channels

### Stable (`main` via `release-please`)
1. PRs use Conventional Commit titles (enforced by CI) and squash-merge into `main`.
2. `release-please` opens/updates an independent Release PR per modified component (`spec`, `ts`, `python`, `rust`, `go`, `kotlin`).
3. Merging a Release PR creates the component tag (`spec-vX.Y.Z`, `ts-vX.Y.Z`, `python-vX.Y.Z`, `rust-vX.Y.Z`, `implementations/go/vX.Y.Z`, `kotlin-vX.Y.Z`), builds artifacts, generates `hexzone-<label>-SHA256SUMS.txt`, and publishes an **immutable GitHub Release**.

### Release Candidates (`rc/*` or `release/*` branch via `release-please`)
1. Create a short-lived branch (e.g., `rc/spec-1.0` or `release/v0.2`) from `main`.
2. Set `"versioning": "prerelease"` and `"prerelease-type": "rc"` for the target package(s) in `release-please-config.json` on that branch.
3. Merging the RC Release PR cuts GitHub Prereleases (`spec-v0.2.0-rc.1`, `ts-v0.2.0-rc.1`, `python-v0.2.0rc1`) marked `prerelease: true`, with the exact same built artifacts and checksums.
4. Once validated across implementations, remove the prerelease flags (or promote the verified commits to `main`) to cut the stable release.

### Unstable (rolling `unstable` prerelease from `main`)
- After CI passes on `main` (or via manual `workflow_dispatch`), `.github/workflows/publish-unstable.yml` builds all component artifacts and updates a single rolling GitHub Prerelease tagged `unstable` (`prerelease: true`).
- The release body records the exact commit SHA, build timestamp, and a clear *"Draft / unstable: not a normative spec release"* warning.
- Rolling one tag avoids per-commit release noise while keeping the hook ready for future `npm --tag canary` / PyPI `.dev` publishing.

## 5. Commit Routing Summary

| Path | Bumps Component |
| --- | --- |
| `SPEC.md`, `REQUIREMENTS.md`, `test-vectors/`, `version.txt` | `spec` |
| `implementations/ts/` | `ts` |
| `implementations/python/` | `python` |
| `implementations/rust/` | `rust` |
| `implementations/go/` | `go` (`implementations/go/vX.Y.Z`) |
| `implementations/kotlin/` | `kotlin` |
| `apps/web/` | `web` |
| `docs/`, `apps/edge/`, `.github/`, `README.md`, `LICENSE`, `VERSIONING.md` | None (unless explicitly scoped/changed in a component) |
