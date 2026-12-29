// Package hexzone implements the Hexzone hierarchical spherical zoning system
// according to SPEC.md (v1.0.0-rc.1) using only the Go standard library.
package hexzone

import "errors"

// SpecVersion is the Hexzone specification version this package implements.
const SpecVersion = "1.0.0-rc.1"

// Version is the semantic version of this Go SDK package.
const Version = "1.0.0-rc.1" // x-release-please-version

// LatLon represents a spherical latitude and longitude pair in degrees.
type LatLon struct {
	Lat float64
	Lon float64
}

// XYZ represents a right-handed unit-sphere Cartesian vector.
type XYZ struct {
	X float64
	Y float64
	Z float64
}

// Sentinel errors returned by Hexzone operations.
var (
	ErrInvalidCode       = errors.New("hexzone: invalid code")
	ErrInvalidCoordinate = errors.New("hexzone: invalid coordinate")
	ErrInvalidPrecision  = errors.New("hexzone: invalid precision")
	ErrInvalidSegments   = errors.New("hexzone: invalid segments_per_edge")
	ErrInvalidInteger    = errors.New("hexzone: invalid integer code")
	ErrPrecisionTooLarge = errors.New("hexzone: precision exceeds uint64 limit (16)")
)
