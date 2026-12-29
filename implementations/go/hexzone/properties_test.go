package hexzone

import (
	"math"
	"math/rand"
	"strings"
	"testing"
)

func randomCode(rng *rand.Rand, p int) string {
	var b strings.Builder
	b.Grow(p)
	b.WriteByte(byte('1' + rng.Intn(8)))
	for i := 1; i < p; i++ {
		b.WriteByte(hexDigitsLower[rng.Intn(16)])
	}
	return b.String()
}

func TestPrefixContainmentAndMonotonicPrecision(t *testing.T) {
	rng := rand.New(rand.NewSource(42))
	for i := 0; i < 200; i++ {
		lat := -89.9 + rng.Float64()*179.8
		lon := -180.0 + rng.Float64()*360.0
		full, err := FromLatLon(lat, lon, 16)
		if err != nil {
			t.Fatalf("FromLatLon(%v, %v, 16): %v", lat, lon, err)
		}
		for p := 1; p <= 16; p++ {
			prefix, err := FromLatLon(lat, lon, p)
			if err != nil {
				t.Fatalf("FromLatLon(%v, %v, %d): %v", lat, lon, p, err)
			}
			if prefix != full[:p] {
				t.Fatalf("FR-4 mismatch at p=%d for (%v, %v): got %q, want %q", p, lat, lon, prefix, full[:p])
			}
		}
		// FR-5: centroid error should strictly decrease across coarse-to-fine jumps.
		c1, _ := ToLatLon(full[:1])
		c6, _ := ToLatLon(full[:6])
		c12, _ := ToLatLon(full[:12])
		d1 := math.Hypot(c1.Lat-lat, c1.Lon-lon)
		d6 := math.Hypot(c6.Lat-lat, c6.Lon-lon)
		d12 := math.Hypot(c12.Lat-lat, c12.Lon-lon)
		if !(d6 <= d1+1e-9 && d12 <= d6+1e-6) {
			t.Fatalf("FR-5 failed for (%v, %v): d1=%e d6=%e d12=%e", lat, lon, d1, d6, d12)
		}
	}
}

func TestRandomizedCentroidRoundTrips(t *testing.T) {
	rng := rand.New(rand.NewSource(1337))
	for p := 1; p <= 16; p++ {
		for i := 0; i < 20; i++ {
			code := randomCode(rng, p)
			ll, err := ToLatLon(code)
			if err != nil {
				t.Fatalf("ToLatLon(%q): %v", code, err)
			}
			got, err := FromLatLon(ll.Lat, ll.Lon, p)
			if err != nil || got != code {
				t.Fatalf("lat/lon round-trip failed for %q: got (%q, %v)", code, got, err)
			}
			v, err := ToXYZ(code)
			if err != nil {
				t.Fatalf("ToXYZ(%q): %v", code, err)
			}
			norm := math.Sqrt(v.X*v.X + v.Y*v.Y + v.Z*v.Z)
			if math.Abs(norm-1.0) > 1e-14 {
				t.Fatalf("ToXYZ(%q) not unit length: %v", code, norm)
			}
			gotXYZ, err := FromXYZ(v.X, v.Y, v.Z, p)
			if err != nil || gotXYZ != code {
				t.Fatalf("xyz round-trip failed for %q: got (%q, %v)", code, gotXYZ, err)
			}
		}
	}
}

func containsCode(list []string, target string) bool {
	for _, item := range list {
		if item == target {
			return true
		}
	}
	return false
}

func TestExhaustiveP2NeighborDegreesAndReciprocity(t *testing.T) {
	corners := 0
	interior := 0
	for oct := '1'; oct <= '8'; oct++ {
		kids, err := Children(string(oct))
		if err != nil {
			t.Fatalf("Children(%q): %v", string(oct), err)
		}
		for _, code := range kids {
			edges, err := EdgeNeighbors(code)
			if err != nil {
				t.Fatalf("EdgeNeighbors(%q): %v", code, err)
			}
			verts, err := VertexNeighbors(code)
			if err != nil {
				t.Fatalf("VertexNeighbors(%q): %v", code, err)
			}
			all, err := AllNeighbors(code)
			if err != nil {
				t.Fatalf("AllNeighbors(%q): %v", code, err)
			}
			if strings.HasSuffix(code, "0") || strings.HasSuffix(code, "9") || strings.HasSuffix(code, "f") {
				if len(verts) != 7 || len(all) != 10 {
					t.Fatalf("corner %q counts: verts=%d all=%d", code, len(verts), len(all))
				}
				corners++
			} else {
				if len(verts) != 9 || len(all) != 12 {
					t.Fatalf("interior %q counts: verts=%d all=%d", code, len(verts), len(all))
				}
				interior++
			}
			for _, nb := range edges {
				nbEdges, _ := EdgeNeighbors(nb)
				if !containsCode(nbEdges[:], code) {
					t.Fatalf("edge neighbor not reciprocal: %q <-> %q", code, nb)
				}
			}
			for _, nb := range verts {
				nbVerts, _ := VertexNeighbors(nb)
				if !containsCode(nbVerts, code) {
					t.Fatalf("vertex neighbor not reciprocal: %q <-> %q", code, nb)
				}
			}
			for _, nb := range all {
				nbAll, _ := AllNeighbors(nb)
				if !containsCode(nbAll, code) {
					t.Fatalf("all neighbor not reciprocal: %q <-> %q", code, nb)
				}
			}
		}
	}
	if corners != 24 || interior != 104 {
		t.Fatalf("unexpected p=2 counts: corners=%d interior=%d", corners, interior)
	}
}

func TestHighPrecisionAndBoundaryOverflowGuards(t *testing.T) {
	for _, p := range []int{17, 20, 24} {
		code, err := FromLatLon(37.7749, -122.4194, p)
		if err != nil || len(code) != p || !IsValid(code) {
			t.Fatalf("FromLatLon p=%d failed: (%q, %v)", p, code, err)
		}
		ll, err := ToLatLon(code)
		if err != nil || math.Abs(ll.Lat-37.7749) > 1e-6 || math.Abs(ll.Lon+122.4194) > 1e-6 {
			t.Fatalf("ToLatLon(%q) failed: (%v, %v)", code, ll, err)
		}
		v, err := ToXYZ(code)
		if err != nil {
			t.Fatalf("ToXYZ(%q): %v", code, err)
		}
		if codeXYZ, err := FromXYZ(v.X, v.Y, v.Z, p); err != nil || len(codeXYZ) != p {
			t.Fatalf("FromXYZ p=%d failed: (%q, %v)", p, codeXYZ, err)
		}
	}

	if _, err := Boundary("1", math.MaxInt); err == nil {
		t.Fatalf("expected Boundary overflow error for MaxInt")
	}
	if _, err := BoundaryXYZ("1", math.MaxInt); err == nil {
		t.Fatalf("expected BoundaryXYZ overflow error for MaxInt")
	}
	if _, err := Boundary("1", math.MaxInt/3+1); err == nil {
		t.Fatalf("expected Boundary overflow error for MaxInt/3+1")
	}
	if _, err := BoundaryXYZ("1", math.MaxInt/3+1); err == nil {
		t.Fatalf("expected BoundaryXYZ overflow error for MaxInt/3+1")
	}
}
