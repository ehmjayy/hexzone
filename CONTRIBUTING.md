# Contributing to Hexzone

Thank you for contributing to Hexzone. This guide covers our development workflow, style conventions, and conformance requirements for implementations.

## Task Runner (`just`)

All development, testing, build, and verification commands run through `just`. Domain-specific recipes live in each directory's own `justfile` and are imported by the root [justfile](justfile).

```sh
just --list --list-submodules   # Discover all modules and recipes
just check                      # Run tests, typechecks, and vector verification across all domains
just python::test               # Python reference SDK tests
just rust::check                # Rust formatting, Clippy, tests, docs, and packaging
just ts::build ts::test         # TypeScript SDK build and tests
just go::vet go::test           # Go SDK vet and tests
just kotlin::check              # Kotlin (JVM) SDK build and tests
just vectors::check             # Schema, oracle, drift, and Node.js verifier checks
just web::typecheck web::test   # Web app typecheck and tests
just edge::test                 # Edge Worker tests
```

If `python` is not the desired interpreter on your machine, pass `PYTHON=/path/to/python` (for example, `PYTHON=/path/to/python just python::test`).

## Commit Messages and Pull Requests

- Use [Conventional Commits](https://www.conventionalcommits.org/) for PR titles and commit messages (enforced by CI). Common types: `feat`, `fix`, `perf`, `docs`, `refactor`, `test`, `chore`, `ci`, `build`.
- Keep changes focused on a single concern when possible.
- See [VERSIONING.md](VERSIONING.md) for how commits map to independent component releases via `release-please`.

## Writing Style

Follow the rules in [AGENTS.md](AGENTS.md) for documentation, UI copy, and comments:

- Avoid em dashes and prose semicolons. Use periods, commas, colons, or parentheses instead.
- Code syntax semicolons and HTML entities (such as `&amp;`) are fine.

## Adding a New Language Implementation

A new implementation under `implementations/<lang>/` should satisfy the following checklist before opening a PR:

1. **Zero runtime dependencies** (standard library only) and clean idiomatic API matching [SPEC.md](SPEC.md).
2. **Expose `SPEC_VERSION`** matching the specification version implemented (currently in [version.txt](version.txt)).
3. **Pass all canonical test vectors** in [test-vectors/](test-vectors/README.md) (`coordinates.json`, `geometry.json`, `neighbors.json`, `codec.json`, `invalid.json`), including signed-zero assertions (`assert_no_negative_zero`) and exact precision `1..16` determinism.
4. **Iterative neighbor traversal** so high precision codes do not overflow the call stack.
5. **Self-contained `justfile`** at `implementations/<lang>/justfile` with standard recipes (`test`, `build`, `artifacts`, `clean`), registered with a `mod` line in the root [justfile](justfile).
6. **CI integration** in `.github/workflows/ci.yml` and documentation under `implementations/<lang>/README.md`.

## Code of Conduct

Participation in this project is governed by our [Code of Conduct](CODE_OF_CONDUCT.md).
