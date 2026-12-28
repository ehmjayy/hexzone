package hexzone

import (
	"errors"
	"math"
	"strings"
	"testing"
)

func TestDeepIterativeNeighbors(t *testing.T) {
	// Exercise full-depth carries across octant edges on very long codes so
	// recursion depth limits cannot be triggered.
	depth := 5000
	westEdge := "1" + strings.Repeat("0", depth-1)
	edges, err := EdgeNeighbors(westEdge)
	if err != nil {
		t.Fatalf("EdgeNeighbors(westEdge): %v", err)
	}
	// Digit 0 touches both octant meridians (west -> octant 4, east -> octant 2),
	// while its base edge stays inside the same parent (0 -> 2).
	wantWest := "4" + strings.Repeat("0", depth-1)
	wantEast := "2" + strings.Repeat("0", depth-1)
	wantBase := "1" + strings.Repeat("0", depth-2) + "2"
	if edges != [3]string{wantWest, wantEast, wantBase} {
		t.Errorf("EdgeNeighbors(westEdge) mismatch:\ngot  %v\nwant %v", edges, [3]string{wantWest, wantEast, wantBase})
	}

	eastEdge := "4" + strings.Repeat("f", depth-1)
	eEdges, err := EdgeNeighbors(eastEdge)
	if err != nil {
		t.Fatalf("EdgeNeighbors(eastEdge): %v", err)
	}
	wantEEast := "1" + strings.Repeat("9", depth-1)
	wantEBase := "8" + strings.Repeat("f", depth-1)
	if eEdges[1] != wantEEast {
		t.Errorf("east edge carry mismatch: got %q..., want %q...", eEdges[1][:8], wantEEast[:8])
	}
	if eEdges[2] != wantEBase {
		t.Errorf("equator base carry mismatch: got %q..., want %q...", eEdges[2][:8], wantEBase[:8])
	}

	// Octant-corner vertex/all neighbors at deep precision should stay 7 / 10.
	verts, err := VertexNeighbors(westEdge)
	if err != nil {
		t.Fatalf("VertexNeighbors(westEdge): %v", err)
	}
	all, err := AllNeighbors(westEdge)
	if err != nil {
		t.Fatalf("AllNeighbors(westEdge): %v", err)
	}
	if len(verts) != 7 || len(all) != 10 {
		t.Errorf("pole corner counts: verts=%d (want 7), all=%d (want 10)", len(verts), len(all))
	}
}

func TestSentinelErrors(t *testing.T) {
	if _, err := Normalize("invalid!"); !errors.Is(err, ErrInvalidCode) {
		t.Errorf("Normalize error = %v, want ErrInvalidCode", err)
	}
	if _, err := FromLatLon(91, 0, 4); !errors.Is(err, ErrInvalidCoordinate) {
		t.Errorf("FromLatLon error = %v, want ErrInvalidCoordinate", err)
	}
	if _, err := FromLatLon(0, 0, 0); !errors.Is(err, ErrInvalidPrecision) {
		t.Errorf("FromLatLon precision error = %v, want ErrInvalidPrecision", err)
	}
	if _, err := FromXYZ(0, 0, 0, 4); !errors.Is(err, ErrInvalidCoordinate) {
		t.Errorf("FromXYZ error = %v, want ErrInvalidCoordinate", err)
	}
	if _, err := Boundary("1", 0); !errors.Is(err, ErrInvalidSegments) {
		t.Errorf("Boundary error = %v, want ErrInvalidSegments", err)
	}
	if _, err := ToInt("10000000000000000"); !errors.Is(err, ErrPrecisionTooLarge) {
		t.Errorf("ToInt error = %v, want ErrPrecisionTooLarge", err)
	}
	if _, err := FromInt(0); !errors.Is(err, ErrInvalidInteger) {
		t.Errorf("FromInt(0) error = %v, want ErrInvalidInteger", err)
	}
	if _, err := FromInt(math.MaxUint64); !errors.Is(err, ErrInvalidInteger) {
		t.Errorf("FromInt(MaxUint64) error = %v, want ErrInvalidInteger", err)
	}
}

func TestNormalizeRejectsInvalidUTF8(t *testing.T) {
	bad := string([]byte{0xff, 0xfe, '1', 'a'})
	if IsValid(bad) {
		t.Errorf("expected invalid UTF-8 input to be rejected")
	}
	if _, err := Normalize(bad); !errors.Is(err, ErrInvalidCode) {
		t.Errorf("Normalize(bad UTF-8) error = %v, want ErrInvalidCode", err)
	}
}
