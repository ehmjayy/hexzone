# Hexzone task runner
# Use `just` as the single entrypoint for development, testing, CI/CD, and maintenance.
# Run `just` or `just --list` to inspect available recipes.

set shell := ["sh", "-cu"]

python := env_var_or_default("PYTHON", "python")
vite_base_path := env_var_or_default("VITE_BASE_PATH", "/")
vite_beta := env_var_or_default("VITE_BETA", "")
vite_satellite_tile_url := env_var_or_default("VITE_SATELLITE_TILE_URL", "")
edge_health_url := env_var_or_default("EDGE_HEALTH_URL", "https://tiles.hexzone.org/health")

# List available recipes
default:
    @just --list

# ------------------------------------------------------------------------------
# Aggregate checks
# ------------------------------------------------------------------------------

# Run all tests, typechecks, and canonical vector verification
check: python-test ts-build ts-test vectors-verify web-typecheck web-test edge-test

# Run all test suites across Python, TypeScript, web app, edge worker, and vectors
test: python-test ts-test vectors-verify web-test edge-test

# Build Python package, TypeScript SDK, and web app
build: python-build ts-build web-build

# Run TypeScript typechecks for the SDK and web app
typecheck: ts-build web-typecheck

# ------------------------------------------------------------------------------
# Python reference implementation (implementations/python)
# ------------------------------------------------------------------------------

# Run Python unit and canonical vector tests
[working-directory: 'implementations/python']
python-test:
    {{python}} -m unittest discover -s tests -v

# Install or upgrade the Python build frontend
python-build-setup:
    {{python}} -m pip install --upgrade pip build

# Build Python wheel and sdist into outdir
[working-directory: 'implementations/python']
python-build outdir='dist':
    {{python}} -m build --outdir {{outdir}}

# ------------------------------------------------------------------------------
# TypeScript SDK (implementations/ts)
# ------------------------------------------------------------------------------

# Build and typecheck the TypeScript SDK (src/ -> dist/)
ts-build:
    ./apps/web/node_modules/.bin/tsc -p implementations/ts/tsconfig.build.json

# Run TypeScript SDK tests
[working-directory: 'implementations/ts']
ts-test:
    npm test

# Dry-run npm package archive for the TypeScript SDK
ts-pack-dry:
    cp LICENSE implementations/ts/LICENSE
    cd implementations/ts && npm pack --dry-run
    rm -f implementations/ts/LICENSE

# Pack the TypeScript SDK tarball into outdir (relative to repo root)
ts-pack outdir='artifacts':
    mkdir -p {{outdir}}
    cp LICENSE implementations/ts/LICENSE
    cd implementations/ts && npm pack --pack-destination "{{justfile_directory()}}/{{outdir}}"
    rm -f implementations/ts/LICENSE

# ------------------------------------------------------------------------------
# Canonical test vectors (test-vectors)
# ------------------------------------------------------------------------------

# Run independent Node.js spec verifier against canonical test vectors
vectors-verify:
    node test-vectors/verify.mjs

# Regenerate canonical JSON test vectors
vectors-generate:
    {{python}} test-vectors/generate.py

# Verify deterministic test-vector generation on the same runner
vectors-check:
    {{python}} test-vectors/generate.py
    rm -rf /tmp/vectors-run1 && cp -r test-vectors /tmp/vectors-run1
    {{python}} test-vectors/generate.py
    diff -ru /tmp/vectors-run1 test-vectors
    node test-vectors/verify.mjs
    git checkout -- test-vectors/

# ------------------------------------------------------------------------------
# Web explorer and docs site (apps/web)
# ------------------------------------------------------------------------------

# Install web app dependencies (locked)
[working-directory: 'apps/web']
web-install:
    npm ci

# Install web app dependencies (mutable)
[working-directory: 'apps/web']
web-install-dev:
    npm install

# Start the Vite dev server for the web app
[working-directory: 'apps/web']
web-dev:
    npm run dev

# Preview the built web app locally
[working-directory: 'apps/web']
web-preview:
    npm run preview

# Typecheck the web app
[working-directory: 'apps/web']
web-typecheck:
    npm run typecheck

# Run web app tests
[working-directory: 'apps/web']
web-test:
    npm test

# Build the static web app into apps/web/dist
[working-directory: 'apps/web']
web-build base_path=vite_base_path:
    VITE_BASE_PATH="{{base_path}}" VITE_BETA="{{vite_beta}}" VITE_SATELLITE_TILE_URL="{{vite_satellite_tile_url}}" npm run build

# Build the beta site with noindex headers and robots.txt
[working-directory: 'apps/web']
web-build-beta:
    VITE_BETA="true" VITE_BASE_PATH="/" VITE_SATELLITE_TILE_URL="{{vite_satellite_tile_url}}" npm run build
    printf '/*\n  X-Robots-Tag: noindex, nofollow\n' > dist/_headers
    printf 'User-agent: *\nDisallow: /\n' > dist/robots.txt

# Deploy the web app via Wrangler
[working-directory: 'apps/web']
web-deploy:
    npx wrangler deploy

# ------------------------------------------------------------------------------
# Edge Worker (apps/edge)
# ------------------------------------------------------------------------------

# Run Edge Worker tests
[working-directory: 'apps/edge']
edge-test:
    node --test tests/*.test.ts

# Authenticate Wrangler CLI
[working-directory: 'apps/edge']
edge-login:
    npx wrangler login

# Set the ARCGIS_API_KEY Cloudflare Worker secret
[working-directory: 'apps/edge']
edge-secret-arcgis:
    npx wrangler secret put ARCGIS_API_KEY

# Deploy the Edge Worker via Wrangler
[working-directory: 'apps/edge']
edge-deploy:
    npx wrangler deploy

# Check the live Edge Worker health endpoint
edge-health url=edge_health_url:
    curl -fsS "{{url}}"
    printf '\n'

# ------------------------------------------------------------------------------
# Release artifacts and maintenance
# ------------------------------------------------------------------------------

# Write SHA256SUMS file for all files in outdir
artifacts-checksum label outdir='artifacts':
    cd {{outdir}} && sha256sum * > "../hexzone-{{label}}-SHA256SUMS.txt"
    mv "hexzone-{{label}}-SHA256SUMS.txt" {{outdir}}/

# Package spec docs and canonical test vectors
artifacts-spec label outdir='artifacts':
    mkdir -p {{outdir}}
    cp SPEC.md REQUIREMENTS.md LICENSE VERSIONING.md {{outdir}}/
    tar -czf "{{outdir}}/hexzone-{{label}}-vectors.tar.gz" test-vectors/

# Build and package TypeScript SDK release artifact
artifacts-ts outdir='artifacts': web-install ts-build ts-test (ts-pack outdir)

# Build and package Python SDK release artifact
artifacts-python outdir='artifacts': python-test python-build-setup
    mkdir -p {{outdir}}
    {{python}} -m build --outdir {{outdir}} implementations/python

# Build all rolling unstable artifacts and generate checksums
artifacts-unstable sha outdir='artifacts':
    just artifacts-spec "unstable-{{sha}}" "{{outdir}}"
    just artifacts-ts "{{outdir}}"
    just artifacts-python "{{outdir}}"
    just vectors-verify
    just artifacts-checksum "unstable-{{sha}}" "{{outdir}}"

# Remove build and artifact outputs
clean:
    rm -rf artifacts apps/web/dist implementations/ts/dist implementations/python/dist implementations/python/build implementations/python/*.egg-info implementations/ts/LICENSE
