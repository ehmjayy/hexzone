# Hexzone Go SDK

Zero-dependency Go implementation of the [Hexzone specification](https://github.com/ehmjayy/hexzone/blob/main/SPEC.md) (`v1.0.0`), using only the Go standard library (`float64`, `uint64`, explicit `(value, error)` returns, and iterative neighbor traversal). Docs on [pkg.go.dev](https://pkg.go.dev/github.com/ehmjayy/hexzone/implementations/go/hexzone).

- **Module path:** `github.com/ehmjayy/hexzone/implementations/go`
- **Import path:** `github.com/ehmjayy/hexzone/implementations/go/hexzone`
- **Package version:** `1.0.1` <!-- x-release-please-version -->
- **Spec version:** `1.0.0`
- **Go tag format:** `implementations/go/vX.Y.Z` (submodule path prefix required by Go tooling)

## Installation

```sh
go get github.com/ehmjayy/hexzone/implementations/go@latest
```

## Quick Start

```go
package main

import (
	"fmt"
	"log"

	"github.com/ehmjayy/hexzone/implementations/go/hexzone"
)

func main() {
	code, err := hexzone.FromLatLon(37.7749, -122.4194, 12)
	if err != nil {
		log.Fatal(err)
	}
	center, err := hexzone.ToLatLon(code)
	if err != nil {
		log.Fatal(err)
	}
	pretty, _ := hexzone.Format(code)
	uri, _ := hexzone.ToURI(code)
	id, _ := hexzone.ToInt(code)

	fmt.Println(code, pretty, uri, id, center)
}
```

## API Summary

### Constants and Types

- `SpecVersion` (`"1.0.0-rc.1"`), `Version` (`"1.0.0-rc.1"`)
- `LatLon{Lat, Lon float64}`
- `XYZ{X, Y, Z float64}`
- Sentinel errors: `ErrInvalidCode`, `ErrInvalidCoordinate`, `ErrInvalidPrecision`, `ErrInvalidSegments`, `ErrInvalidInteger`, `ErrPrecisionTooLarge`

### Core Functions

- `FromLatLon(lat, lon float64, precision int) (string, error)` (alias: `Encode`)
- `ToLatLon(code string) (LatLon, error)` (alias: `Decode`)
- `FromXYZ(x, y, z float64, precision int) (string, error)`
- `ToXYZ(code string) (XYZ, error)`
- `Bounds(code string) ([3]LatLon, error)`
- `BoundsXYZ(code string) ([3]XYZ, error)`
- `Boundary(code string, segmentsPerEdge int) ([]LatLon, error)`
- `BoundaryXYZ(code string, segmentsPerEdge int) ([]XYZ, error)`
- `Parent(code string) (string, bool, error)` (returns `("", false, nil)` at precision 1)
- `Children(code string) ([16]string, error)`
- `EdgeNeighbors(code string) ([3]string, error)` (`[west, east, base]`)
- `VertexNeighbors(code string) ([]string, error)` (sorted)
- `AllNeighbors(code string) ([]string, error)` (sorted)
- `Normalize(code string) (string, error)`
- `IsValid(code string) bool`

### Optional Profiles Implemented

- `Format(code string) (string, error)` (`△` with `5-5-2` grouping and `-4` chunks beyond length 12)
- `ToURI(code string) (string, error)` (`hexzone:<canonical>`)
- `ToInt(code string) (uint64, error)` and `FromInt(n uint64) (string, error)` (precisions `1..16`)

## Testing

Use the module [`justfile`](https://github.com/ehmjayy/hexzone/blob/main/implementations/go/justfile) standalone from `implementations/go/`, or via the root [`justfile`](https://github.com/ehmjayy/hexzone/blob/main/justfile):

```sh
# Standalone (from implementations/go/)
just vet
just test
just build

# From repository root
just go::vet
just go::test
just go::build
```

If `go` is not on your `PATH`, pass `GO=/path/to/go` (for example `GO=/path/to/go just test`). You can also run `go vet ./...`, `go test -v ./...`, and `go build ./...` directly inside `implementations/go/`.

`hexzone/vectors_test.go` validates all five canonical test-vector files under `../../../test-vectors/`. Wrong-type JSON entries in `invalid.json` and `codec.json` (plus negative integers and integers above `math.MaxUint64`) are enforced statically by Go's type system and reported as skipped counts in test logs.
