# Repository Guidelines

## Task Runner (`justfile`): Hard Requirement

- Always use the root [justfile](justfile) as the entrypoint for frequently used development, testing, build, CI/CD, deployment, release packaging, and maintenance commands.
- Do not duplicate multi-step shell commands directly in GitHub Actions workflows or scripts when a `just` recipe belongs in [justfile](justfile).
- When adding or changing a recurring workflow, add or update the corresponding recipe in [justfile](justfile) in the same change and update callers (including CI/CD workflows and docs) to use it.
- Prefer keeping underlying commands in `package.json` / `pyproject.toml` where ecosystems expect them, and wrap them with `just` recipes so contributors and CI share one interface.
- Run `just` (or `just --list`) to discover available recipes. On machines where `python` is not the desired interpreter, set the `PYTHON` environment variable (for example `PYTHON=/path/to/python just python-test`).

## Writing Style (Copy & Documentation)

- Avoid em dashes (`—`) and semicolons (`;`) in user-facing copy, UI labels, comments, and Markdown documentation.
- Use periods, commas, colons, or parentheses instead.
- Code syntax semicolons and HTML entities (such as `&amp;`) are fine.
