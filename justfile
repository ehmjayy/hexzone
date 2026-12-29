# Hexzone root task runner
# Domain recipes live in each directory's justfile and are imported via `mod`.
# Run `just` or `just --list` to inspect available recipes and modules.

set shell := ["sh", "-cu"]

mod python 'implementations/python'
mod rust 'implementations/rust'
mod ts 'implementations/ts'
mod go 'implementations/go'
mod kotlin 'implementations/kotlin'
mod vectors 'test-vectors'
mod web 'apps/web'
mod edge 'apps/edge'

# List available recipes and modules
default:
    @just --list --list-submodules

# Run all tests, typechecks, and canonical vector verification
check:
    just python::test
    just rust::check
    just ts::build
    just ts::test
    just go::vet
    just go::test
    just kotlin::check
    just vectors::verify
    just web::typecheck
    just web::test
    just edge::test

# Run all test suites across all domains
test:
    just python::test
    just rust::test
    just ts::test
    just go::test
    just kotlin::test
    just vectors::verify
    just web::test
    just edge::test

# Build Python package, Rust SDK, TypeScript SDK, Go SDK, Kotlin JARs, and web app
build:
    just python::build
    just rust::build
    just ts::build
    just go::build
    just kotlin::build
    just web::build

# Run TypeScript typechecks for the SDK and web app
typecheck:
    just ts::build
    just web::typecheck

# Write SHA256SUMS file for all files in outdir
artifacts-checksum label outdir='artifacts':
    cd "{{outdir}}" && sha256sum * > "{{justfile_directory()}}/hexzone-{{label}}-SHA256SUMS.txt"
    mv "hexzone-{{label}}-SHA256SUMS.txt" "{{outdir}}/"

# Package spec docs and canonical test vectors
artifacts-spec label outdir='artifacts':
    mkdir -p "{{outdir}}"
    sed 's/ <!-- x-release-please-version -->//g' SPEC.md > "{{outdir}}/SPEC.md"
    cp REQUIREMENTS.md LICENSE VERSIONING.md "{{outdir}}/"
    tar -czf "{{outdir}}/hexzone-{{label}}-vectors.tar.gz" test-vectors/

# Build all rolling unstable artifacts and generate checksums
artifacts-unstable sha outdir='artifacts':
    just artifacts-spec "unstable-{{sha}}" "{{outdir}}"
    just ts::install
    just ts::artifacts "{{justfile_directory()}}/{{outdir}}"
    just python::artifacts "{{justfile_directory()}}/{{outdir}}"
    just rust::artifacts "{{justfile_directory()}}/{{outdir}}"
    just go::artifacts "unstable-{{sha}}" "{{justfile_directory()}}/{{outdir}}"
    just kotlin::artifacts "{{justfile_directory()}}/{{outdir}}"
    just vectors::verify
    just artifacts-checksum "unstable-{{sha}}" "{{outdir}}"

# Rebase open release-please PRs conflicting only on .release-please-manifest.json
release-rebase-prs base='main':
    sh scripts/rebase-release-prs.sh "{{base}}"

# Remove build and artifact outputs across all domains
clean:
    rm -rf artifacts
    just python::clean
    just rust::clean
    just ts::clean
    just go::clean
    just kotlin::clean
    just web::clean
