# Repository Guidelines

## Task Runner (`justfile`): Hard Requirement

- Always use `just` as the entrypoint for frequently used development, testing, build, CI/CD, deployment, release packaging, and maintenance commands.
- Put domain-specific recipes in each domain's own self-contained `justfile` (for example `implementations/<lang>/justfile`, `apps/<app>/justfile`, and `test-vectors/justfile`) with short, consistent names (`test`, `build`, `artifacts`, `clean`, and so on) so `cd <domain> && just test` works standalone.
- Keep the root [justfile](justfile) thin: only `mod` imports, `default`, aggregate recipes (`check`, `test`, `build`, `typecheck`, `clean`), and cross-cutting repository recipes (`artifacts-spec`, `artifacts-checksum`, `artifacts-unstable`). Do not place domain-specific implementation commands directly in the root [justfile](justfile).
- When adding a new language implementation or app, add its own `justfile` and register it with a single `mod` line in the root [justfile](justfile), plus wire it into the relevant root aggregate recipes and CI workflows.
- Do not duplicate multi-step shell commands directly in GitHub Actions workflows or scripts when a `just` recipe belongs in a `justfile`.
- Prefer keeping underlying commands in native manifests (`package.json`, `pyproject.toml`, `Cargo.toml`, `go.mod`, Gradle, and so on) where ecosystems expect them, and wrap them with `just` recipes so contributors and CI share one interface.
- Run `just` (or `just --list --list-submodules`) from the repo root to discover available modules and recipes. Invoke module recipes from the root with `just <mod>::<recipe>` (or `just <mod> <recipe>`). On machines where `python` is not the desired interpreter, set the `PYTHON` environment variable (for example `PYTHON=/path/to/python just python::test`).

## Writing Style (Copy & Documentation)

- Avoid em dashes (`—`) and semicolons (`;`) in user-facing copy, UI labels, comments, and Markdown documentation.
- Use periods, commas, colons, or parentheses instead.
- Code syntax semicolons and HTML entities (such as `&amp;`) are fine.
