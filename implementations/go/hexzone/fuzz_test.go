package hexzone

import (
	"math"
	"testing"
)

func FuzzFromLatLon(f *testing.F) {
	f.Add(0.0, 0.0, 8)
	f.Add(90.0, 0.0, 12)
	f.Add(-90.0, 180.0, 12)
	f.Add(0.0, math.Nextafter(0.0, -1.0), 16)
	f.Add(0.0, math.Nextafter(90.0, -1.0), 16)
	f.Add(37.7749, -122.4194, 16)
	f.Fuzz(func(t *testing.T, lat, lon float64, precision int) {
		if precision < 1 || precision > 24 {
			return
		}
		code, err := FromLatLon(lat, lon, precision)
		if math.IsNaN(lat) || math.IsInf(lat, 0) || lat < -90 || lat > 90 ||
			math.IsNaN(lon) || math.IsInf(lon, 0) || lon < -180 || lon > 180 {
			if err == nil {
				t.Fatalf("expected error for (%v, %v, %d), got %q", lat, lon, precision, code)
			}
			return
		}
		if err != nil {
			t.Fatalf("unexpected error for (%v, %v, %d): %v", lat, lon, precision, err)
		}
		if len(code) != precision || !IsValid(code) {
			t.Fatalf("invalid code %q for (%v, %v, %d)", code, lat, lon, precision)
		}
	})
}

func FuzzFromXYZ(f *testing.F) {
	f.Add(1.0, 0.0, 0.0, 8)
	f.Add(0.0, 0.0, 1.0, 12)
	f.Add(math.MaxFloat64/2, -math.MaxFloat64/2, math.MaxFloat64/2, 12)
	f.Add(math.SmallestNonzeroFloat64, math.SmallestNonzeroFloat64, -math.SmallestNonzeroFloat64, 12)
	f.Fuzz(func(t *testing.T, x, y, z float64, precision int) {
		if precision < 1 || precision > 24 {
			return
		}
		code, err := FromXYZ(x, y, z, precision)
		if !isFinite(x) || !isFinite(y) || !isFinite(z) || (x == 0 && y == 0 && z == 0) {
			if err == nil {
				t.Fatalf("expected error for (%v, %v, %v, %d), got %q", x, y, z, precision, code)
			}
			return
		}
		if err != nil {
			t.Fatalf("unexpected error for (%v, %v, %v, %d): %v", x, y, z, precision, err)
		}
		if len(code) != precision || !IsValid(code) {
			t.Fatalf("invalid code %q for (%v, %v, %v, %d)", code, x, y, z, precision)
		}
	})
}

func FuzzNormalize(f *testing.F) {
	f.Add("1a4c9-e2b70-f3")
	f.Add("hexzone:1A4C9")
	f.Add("△ 1a4c9-e2b70")
	f.Add("")
	f.Add("0abc")
	f.Fuzz(func(t *testing.T, raw string) {
		norm, err := Normalize(raw)
		if err != nil {
			if IsValid(raw) {
				t.Fatalf("IsValid(%q)=true but Normalize returned error: %v", raw, err)
			}
			return
		}
		if !IsValid(raw) {
			t.Fatalf("Normalize(%q)=%q succeeded but IsValid=false", raw, norm)
		}
		if norm2, err2 := Normalize(norm); err2 != nil || norm2 != norm {
			t.Fatalf("Normalize not idempotent for %q: (%q, %v)", norm, norm2, err2)
		}
	})
}
