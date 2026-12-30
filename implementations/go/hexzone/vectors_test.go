package hexzone

import (
	"encoding/json"
	"math"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"testing"
)

const vectorsDir = "../../../test-vectors"

var semverPattern = regexp.MustCompile(`^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$`)

func loadVectorFile(t *testing.T, name string, dst any) {
	t.Helper()
	path := filepath.Join(vectorsDir, name)
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("read %s: %v", path, err)
	}
	var header struct {
		SchemaVersion string `json:"schema_version"`
		SpecVersion   string `json:"spec_version"`
	}
	if err := json.Unmarshal(raw, &header); err != nil {
		t.Fatalf("unmarshal header %s: %v", path, err)
	}
	if header.SchemaVersion != "1.0" {
		t.Fatalf("%s: unexpected schema_version %q, want %q", name, header.SchemaVersion, "1.0")
	}
	if !semverPattern.MatchString(header.SpecVersion) {
		t.Fatalf("%s: spec_version %q is not valid semver", name, header.SpecVersion)
	}
	if err := json.Unmarshal(raw, dst); err != nil {
		t.Fatalf("unmarshal %s: %v", path, err)
	}
}

func decodeFloatValue(t *testing.T, raw json.RawMessage) (float64, bool) {
	t.Helper()
	if len(raw) == 0 || string(raw) == "null" {
		return 0, false
	}
	var num float64
	if err := json.Unmarshal(raw, &num); err == nil {
		return num, true
	}
	var obj struct {
		Special string `json:"special"`
	}
	if err := json.Unmarshal(raw, &obj); err == nil && obj.Special != "" {
		switch obj.Special {
		case "nan":
			return math.NaN(), true
		case "inf":
			return math.Inf(1), true
		case "-inf":
			return math.Inf(-1), true
		case "-0.0":
			return math.Copysign(0, -1), true
		default:
			t.Fatalf("unknown special float tag %q", obj.Special)
		}
	}
	return 0, false
}

func decodeIntValue(raw json.RawMessage) (int, bool) {
	// Reject floats (like 1.5) and non-numbers (booleans, strings, objects, null).
	if len(raw) == 0 || (raw[0] != '-' && (raw[0] < '0' || raw[0] > '9')) {
		return 0, false
	}
	var n json.Number
	if err := json.Unmarshal(raw, &n); err != nil {
		return 0, false
	}
	s := n.String()
	// Verify the JSON token is strictly an integer literal.
	for i := 0; i < len(s); i++ {
		if s[i] == '.' || s[i] == 'e' || s[i] == 'E' {
			return 0, false
		}
	}
	v, err := strconv.Atoi(s)
	if err != nil {
		return 0, false
	}
	return v, true
}

func assertNoNegZero(t *testing.T, ctx string, v float64) {
	t.Helper()
	if v == 0 && math.Signbit(v) {
		t.Errorf("%s: got negative zero (-0.0)", ctx)
	}
}

func assertLatLonClose(t *testing.T, ctx string, got LatLon, want [2]float64, tol float64, checkNegZero bool) float64 {
	t.Helper()
	if checkNegZero {
		assertNoNegZero(t, ctx+".lat", got.Lat)
		assertNoNegZero(t, ctx+".lon", got.Lon)
	}
	dLat := math.Abs(got.Lat - want[0])
	dLon := math.Abs(got.Lon - want[1])
	if dLat > tol || math.IsNaN(dLat) {
		t.Errorf("%s.lat: got %.17g, want %.17g (delta %.3e > %.3e)", ctx, got.Lat, want[0], dLat, tol)
	}
	if dLon > tol || math.IsNaN(dLon) {
		t.Errorf("%s.lon: got %.17g, want %.17g (delta %.3e > %.3e)", ctx, got.Lon, want[1], dLon, tol)
	}
	return math.Max(dLat, dLon)
}

func assertXYZClose(t *testing.T, ctx string, got XYZ, want [3]float64, tol float64, checkNegZero bool) float64 {
	t.Helper()
	if checkNegZero {
		assertNoNegZero(t, ctx+".x", got.X)
		assertNoNegZero(t, ctx+".y", got.Y)
		assertNoNegZero(t, ctx+".z", got.Z)
	}
	dx := math.Abs(got.X - want[0])
	dy := math.Abs(got.Y - want[1])
	dz := math.Abs(got.Z - want[2])
	if dx > tol || math.IsNaN(dx) {
		t.Errorf("%s.x: got %.17g, want %.17g (delta %.3e > %.3e)", ctx, got.X, want[0], dx, tol)
	}
	if dy > tol || math.IsNaN(dy) {
		t.Errorf("%s.y: got %.17g, want %.17g (delta %.3e > %.3e)", ctx, got.Y, want[1], dy, tol)
	}
	if dz > tol || math.IsNaN(dz) {
		t.Errorf("%s.z: got %.17g, want %.17g (delta %.3e > %.3e)", ctx, got.Z, want[2], dz, tol)
	}
	return math.Max(dx, math.Max(dy, dz))
}

func TestCoordinatesVectors(t *testing.T) {
	var data struct {
		Tolerances struct {
			LatLonDeg float64 `json:"lat_lon_deg"`
			XYZ       float64 `json:"xyz"`
		} `json:"tolerances"`
		FromLatLon []struct {
			Description string          `json:"description"`
			Lat         json.RawMessage `json:"lat"`
			Lon         json.RawMessage `json:"lon"`
			Precision   int             `json:"precision"`
			Expected    string          `json:"expected"`
		} `json:"from_lat_lon"`
		FromXYZ []struct {
			Description string          `json:"description"`
			X           json.RawMessage `json:"x"`
			Y           json.RawMessage `json:"y"`
			Z           json.RawMessage `json:"z"`
			Precision   int             `json:"precision"`
			Expected    string          `json:"expected"`
		} `json:"from_xyz"`
		ToLatLon []struct {
			Description          string     `json:"description"`
			Code                 string     `json:"code"`
			Expected             [2]float64 `json:"expected"`
			AssertNoNegativeZero bool       `json:"assert_no_negative_zero"`
		} `json:"to_lat_lon"`
		ToXYZ []struct {
			Description          string     `json:"description"`
			Code                 string     `json:"code"`
			Expected             [3]float64 `json:"expected"`
			AssertNoNegativeZero bool       `json:"assert_no_negative_zero"`
		} `json:"to_xyz"`
	}
	loadVectorFile(t, "coordinates.json", &data)

	latLonPrec := make(map[int]bool)
	for _, tc := range data.FromLatLon {
		lat, ok1 := decodeFloatValue(t, tc.Lat)
		lon, ok2 := decodeFloatValue(t, tc.Lon)
		if !ok1 || !ok2 {
			t.Fatalf("from_lat_lon %q: non-float input", tc.Description)
		}
		got, err := FromLatLon(lat, lon, tc.Precision)
		if err != nil {
			t.Errorf("from_lat_lon %q: unexpected error: %v", tc.Description, err)
			continue
		}
		if got != tc.Expected {
			t.Errorf("from_lat_lon %q: got %q, want %q", tc.Description, got, tc.Expected)
		}
		alias, err := Encode(lat, lon, tc.Precision)
		if err != nil || alias != got {
			t.Errorf("encode alias %q: got (%q, %v), want (%q, nil)", tc.Description, alias, err, got)
		}
		latLonPrec[tc.Precision] = true
	}

	xyzPrec := make(map[int]bool)
	for _, tc := range data.FromXYZ {
		x, ok1 := decodeFloatValue(t, tc.X)
		y, ok2 := decodeFloatValue(t, tc.Y)
		z, ok3 := decodeFloatValue(t, tc.Z)
		if !ok1 || !ok2 || !ok3 {
			t.Fatalf("from_xyz %q: non-float input", tc.Description)
		}
		got, err := FromXYZ(x, y, z, tc.Precision)
		if err != nil {
			t.Errorf("from_xyz %q: unexpected error: %v", tc.Description, err)
			continue
		}
		if got != tc.Expected {
			t.Errorf("from_xyz %q: got %q, want %q", tc.Description, got, tc.Expected)
		}
		xyzPrec[tc.Precision] = true
	}

	for p := 1; p <= 16; p++ {
		if !latLonPrec[p] {
			t.Errorf("from_lat_lon missing precision %d coverage", p)
		}
		if !xyzPrec[p] {
			t.Errorf("from_xyz missing precision %d coverage", p)
		}
	}

	maxLatLon := 0.0
	for _, tc := range data.ToLatLon {
		got, err := ToLatLon(tc.Code)
		if err != nil {
			t.Errorf("to_lat_lon %q (%q): unexpected error: %v", tc.Description, tc.Code, err)
			continue
		}
		d := assertLatLonClose(t, "to_lat_lon "+tc.Description, got, tc.Expected, data.Tolerances.LatLonDeg, tc.AssertNoNegativeZero)
		if d > maxLatLon {
			maxLatLon = d
		}
		alias, err := Decode(tc.Code)
		if err != nil || alias != got {
			t.Errorf("decode alias %q: got (%v, %v), want (%v, nil)", tc.Description, alias, err, got)
		}
	}

	maxXYZ := 0.0
	for _, tc := range data.ToXYZ {
		got, err := ToXYZ(tc.Code)
		if err != nil {
			t.Errorf("to_xyz %q (%q): unexpected error: %v", tc.Description, tc.Code, err)
			continue
		}
		d := assertXYZClose(t, "to_xyz "+tc.Description, got, tc.Expected, data.Tolerances.XYZ, tc.AssertNoNegativeZero)
		if d > maxXYZ {
			maxXYZ = d
		}
	}

	t.Logf("coordinates.json: from_lat_lon=%d, from_xyz=%d, to_lat_lon=%d (max delta %.3e deg), to_xyz=%d (max delta %.3e)",
		len(data.FromLatLon), len(data.FromXYZ), len(data.ToLatLon), maxLatLon, len(data.ToXYZ), maxXYZ)
}

func crossXYZ(a, b XYZ) XYZ {
	return XYZ{
		X: a.Y*b.Z - a.Z*b.Y,
		Y: a.Z*b.X - a.X*b.Z,
		Z: a.X*b.Y - a.Y*b.X,
	}
}

func dotXYZ(a, b XYZ) float64 {
	return a.X*b.X + a.Y*b.Y + a.Z*b.Z
}

func subXYZ(a, b XYZ) XYZ {
	return XYZ{X: a.X - b.X, Y: a.Y - b.Y, Z: a.Z - b.Z}
}

func TestGeometryVectors(t *testing.T) {
	var data struct {
		Tolerances struct {
			LatLonDeg float64 `json:"lat_lon_deg"`
			XYZ       float64 `json:"xyz"`
		} `json:"tolerances"`
		Bounds []struct {
			Description          string        `json:"description"`
			Code                 string        `json:"code"`
			Expected             [3][2]float64 `json:"expected"`
			AssertNoNegativeZero bool          `json:"assert_no_negative_zero"`
		} `json:"bounds"`
		BoundsXYZ []struct {
			Description          string        `json:"description"`
			Code                 string        `json:"code"`
			Expected             [3][3]float64 `json:"expected"`
			AssertNoNegativeZero bool          `json:"assert_no_negative_zero"`
		} `json:"bounds_xyz"`
		Boundary []struct {
			Description          string       `json:"description"`
			Code                 string       `json:"code"`
			SegmentsPerEdge      int          `json:"segments_per_edge"`
			Expected             [][2]float64 `json:"expected"`
			AssertNoNegativeZero bool         `json:"assert_no_negative_zero"`
		} `json:"boundary"`
		BoundaryXYZ []struct {
			Description          string       `json:"description"`
			Code                 string       `json:"code"`
			SegmentsPerEdge      int          `json:"segments_per_edge"`
			Expected             [][3]float64 `json:"expected"`
			AssertNoNegativeZero bool         `json:"assert_no_negative_zero"`
		} `json:"boundary_xyz"`
		SharedEdgePairs []struct {
			A               string `json:"a"`
			B               string `json:"b"`
			SegmentsPerEdge int    `json:"segments_per_edge"`
			Description     string `json:"description"`
		} `json:"shared_edge_pairs"`
	}
	loadVectorFile(t, "geometry.json", &data)

	maxLatLon := 0.0
	for _, tc := range data.Bounds {
		got, err := Bounds(tc.Code)
		if err != nil {
			t.Errorf("bounds %q: unexpected error: %v", tc.Description, err)
			continue
		}
		for i := 0; i < 3; i++ {
			d := assertLatLonClose(t, "bounds "+tc.Description, got[i], tc.Expected[i], data.Tolerances.LatLonDeg, tc.AssertNoNegativeZero)
			if d > maxLatLon {
				maxLatLon = d
			}
		}
	}

	maxXYZ := 0.0
	for _, tc := range data.BoundsXYZ {
		got, err := BoundsXYZ(tc.Code)
		if err != nil {
			t.Errorf("bounds_xyz %q: unexpected error: %v", tc.Description, err)
			continue
		}
		for i := 0; i < 3; i++ {
			d := assertXYZClose(t, "bounds_xyz "+tc.Description, got[i], tc.Expected[i], data.Tolerances.XYZ, tc.AssertNoNegativeZero)
			if d > maxXYZ {
				maxXYZ = d
			}
		}
		centroid, err := ToXYZ(tc.Code)
		if err != nil {
			t.Fatalf("to_xyz %q: %v", tc.Code, err)
		}
		normal := crossXYZ(subXYZ(got[1], got[0]), subXYZ(got[2], got[0]))
		if dotXYZ(normal, centroid) <= 0 {
			t.Errorf("bounds_xyz %q: normal is not outward-facing (dot=%.3e)", tc.Description, dotXYZ(normal, centroid))
		}
	}

	for _, tc := range data.Boundary {
		got, err := Boundary(tc.Code, tc.SegmentsPerEdge)
		if err != nil {
			t.Errorf("boundary %q: unexpected error: %v", tc.Description, err)
			continue
		}
		if len(got) != len(tc.Expected) {
			t.Errorf("boundary %q: len=%d, want %d", tc.Description, len(got), len(tc.Expected))
			continue
		}
		for i := range got {
			d := assertLatLonClose(t, "boundary "+tc.Description, got[i], tc.Expected[i], data.Tolerances.LatLonDeg, tc.AssertNoNegativeZero)
			if d > maxLatLon {
				maxLatLon = d
			}
		}
	}

	for _, tc := range data.BoundaryXYZ {
		got, err := BoundaryXYZ(tc.Code, tc.SegmentsPerEdge)
		if err != nil {
			t.Errorf("boundary_xyz %q: unexpected error: %v", tc.Description, err)
			continue
		}
		if len(got) != len(tc.Expected) {
			t.Errorf("boundary_xyz %q: len=%d, want %d", tc.Description, len(got), len(tc.Expected))
			continue
		}
		for i := range got {
			d := assertXYZClose(t, "boundary_xyz "+tc.Description, got[i], tc.Expected[i], data.Tolerances.XYZ, tc.AssertNoNegativeZero)
			if d > maxXYZ {
				maxXYZ = d
			}
		}
	}

	// Verify opposite-direction shared-edge symmetry in 3D Cartesian space.
	for _, pair := range data.SharedEdgePairs {
		ringA, err := BoundaryXYZ(pair.A, pair.SegmentsPerEdge)
		if err != nil {
			t.Fatalf("shared_edge_pairs %q A: %v", pair.Description, err)
		}
		ringB, err := BoundaryXYZ(pair.B, pair.SegmentsPerEdge)
		if err != nil {
			t.Fatalf("shared_edge_pairs %q B: %v", pair.Description, err)
		}
		n := pair.SegmentsPerEdge
		matched := false
		for ea := 0; ea < 3 && !matched; ea++ {
			for eb := 0; eb < 3 && !matched; eb++ {
				ok := true
				for k := 0; k <= n; k++ {
					pa := ringA[(ea*n+k)%(3*n)]
					pb := ringB[(eb*n+(n-k))%(3*n)]
					if math.Abs(pa.X-pb.X) > data.Tolerances.XYZ ||
						math.Abs(pa.Y-pb.Y) > data.Tolerances.XYZ ||
						math.Abs(pa.Z-pb.Z) > data.Tolerances.XYZ {
						ok = false
						break
					}
				}
				if ok {
					matched = true
				}
			}
		}
		if !matched {
			t.Errorf("shared_edge_pairs %q (%s <-> %s): no reversed shared edge matched within %.3e",
				pair.Description, pair.A, pair.B, data.Tolerances.XYZ)
		}
	}

	t.Logf("geometry.json: bounds=%d, bounds_xyz=%d, boundary=%d, boundary_xyz=%d, shared_edge_pairs=%d (max lat/lon delta %.3e deg, max xyz delta %.3e)",
		len(data.Bounds), len(data.BoundsXYZ), len(data.Boundary), len(data.BoundaryXYZ), len(data.SharedEdgePairs), maxLatLon, maxXYZ)
}

func TestNeighborsVectors(t *testing.T) {
	var data struct {
		Parent []struct {
			Code        string  `json:"code"`
			Expected    *string `json:"expected"`
			Description string  `json:"description"`
		} `json:"parent"`
		Children []struct {
			Code        string     `json:"code"`
			Expected    [16]string `json:"expected"`
			Description string     `json:"description"`
		} `json:"children"`
		Neighbors []struct {
			Code            string    `json:"code"`
			EdgeNeighbors   [3]string `json:"edge_neighbors"`
			VertexNeighbors []string  `json:"vertex_neighbors"`
			AllNeighbors    []string  `json:"all_neighbors"`
			Description     string    `json:"description"`
		} `json:"neighbors"`
	}
	loadVectorFile(t, "neighbors.json", &data)

	for _, tc := range data.Parent {
		got, hasParent, err := Parent(tc.Code)
		if err != nil {
			t.Errorf("parent %q: unexpected error: %v", tc.Description, err)
			continue
		}
		if tc.Expected == nil {
			if hasParent || got != "" {
				t.Errorf("parent %q: got (%q, %v), want (\"\", false)", tc.Description, got, hasParent)
			}
		} else if !hasParent || got != *tc.Expected {
			t.Errorf("parent %q: got (%q, %v), want (%q, true)", tc.Description, got, hasParent, *tc.Expected)
		}
	}

	for _, tc := range data.Children {
		got, err := Children(tc.Code)
		if err != nil {
			t.Errorf("children %q: unexpected error: %v", tc.Description, err)
			continue
		}
		if got != tc.Expected {
			t.Errorf("children %q: got %v, want %v", tc.Description, got, tc.Expected)
		}
	}

	for _, tc := range data.Neighbors {
		edges, err := EdgeNeighbors(tc.Code)
		if err != nil {
			t.Errorf("edge_neighbors %q: unexpected error: %v", tc.Description, err)
			continue
		}
		if edges != tc.EdgeNeighbors {
			t.Errorf("edge_neighbors %q: got %v, want %v", tc.Description, edges, tc.EdgeNeighbors)
		}

		verts, err := VertexNeighbors(tc.Code)
		if err != nil {
			t.Errorf("vertex_neighbors %q: unexpected error: %v", tc.Description, err)
			continue
		}
		if !equalStringSlices(verts, tc.VertexNeighbors) {
			t.Errorf("vertex_neighbors %q: got %v, want %v", tc.Description, verts, tc.VertexNeighbors)
		}

		all, err := AllNeighbors(tc.Code)
		if err != nil {
			t.Errorf("all_neighbors %q: unexpected error: %v", tc.Description, err)
			continue
		}
		if !equalStringSlices(all, tc.AllNeighbors) {
			t.Errorf("all_neighbors %q: got %v, want %v", tc.Description, all, tc.AllNeighbors)
		}
	}

	t.Logf("neighbors.json: parent=%d, children=%d, neighbors=%d",
		len(data.Parent), len(data.Children), len(data.Neighbors))
}

func equalStringSlices(a, b []string) bool {
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		if a[i] != b[i] {
			return false
		}
	}
	return true
}

func TestCodecVectors(t *testing.T) {
	var data struct {
		Normalize []struct {
			Input       string `json:"input"`
			Expected    string `json:"expected"`
			Description string `json:"description"`
		} `json:"normalize"`
		IsValid []struct {
			Input       json.RawMessage `json:"input"`
			Expected    bool            `json:"expected"`
			Category    string          `json:"category"`
			Description string          `json:"description"`
		} `json:"is_valid"`
		Format []struct {
			Input       string `json:"input"`
			Expected    string `json:"expected"`
			Description string `json:"description"`
		} `json:"format"`
		ToURI []struct {
			Input       string `json:"input"`
			Expected    string `json:"expected"`
			Description string `json:"description"`
		} `json:"to_uri"`
		ToInt []struct {
			Code        string `json:"code"`
			Precision   int    `json:"precision"`
			Expected    string `json:"expected"`
			Description string `json:"description"`
		} `json:"to_int"`
		FromInt []struct {
			Input       string `json:"input"`
			Precision   int    `json:"precision"`
			Expected    string `json:"expected"`
			Description string `json:"description"`
		} `json:"from_int"`
	}
	loadVectorFile(t, "codec.json", &data)

	for _, tc := range data.Normalize {
		got, err := Normalize(tc.Input)
		if err != nil {
			t.Errorf("normalize %q: unexpected error: %v", tc.Description, err)
			continue
		}
		if got != tc.Expected {
			t.Errorf("normalize %q: got %q, want %q", tc.Description, got, tc.Expected)
		}
	}

	nonStringSkipped := 0
	for _, tc := range data.IsValid {
		var s string
		if err := json.Unmarshal(tc.Input, &s); err != nil {
			// Go's static string parameter prevents non-string values at compile time.
			nonStringSkipped++
			continue
		}
		got := IsValid(s)
		if got != tc.Expected {
			t.Errorf("is_valid %q (%q): got %v, want %v", tc.Description, s, got, tc.Expected)
		}
	}

	for _, tc := range data.Format {
		got, err := Format(tc.Input)
		if err != nil {
			t.Errorf("format %q: unexpected error: %v", tc.Description, err)
			continue
		}
		if got != tc.Expected {
			t.Errorf("format %q: got %q, want %q", tc.Description, got, tc.Expected)
		}
	}

	for _, tc := range data.ToURI {
		got, err := ToURI(tc.Input)
		if err != nil {
			t.Errorf("to_uri %q: unexpected error: %v", tc.Description, err)
			continue
		}
		if got != tc.Expected {
			t.Errorf("to_uri %q: got %q, want %q", tc.Description, got, tc.Expected)
		}
	}

	toIntPrec := make(map[int]bool)
	for _, tc := range data.ToInt {
		want, err := strconv.ParseUint(tc.Expected, 10, 64)
		if err != nil {
			t.Fatalf("to_int %q: parse expected %q: %v", tc.Description, tc.Expected, err)
		}
		got, err := ToInt(tc.Code)
		if err != nil {
			t.Errorf("to_int %q: unexpected error: %v", tc.Description, err)
			continue
		}
		if got != want {
			t.Errorf("to_int %q: got %d (0x%x), want %d (0x%x)", tc.Description, got, got, want, want)
		}
		toIntPrec[tc.Precision] = true
	}

	fromIntPrec := make(map[int]bool)
	for _, tc := range data.FromInt {
		in, err := strconv.ParseUint(tc.Input, 10, 64)
		if err != nil {
			t.Fatalf("from_int %q: parse input %q: %v", tc.Description, tc.Input, err)
		}
		got, err := FromInt(in)
		if err != nil {
			t.Errorf("from_int %q: unexpected error: %v", tc.Description, err)
			continue
		}
		if got != tc.Expected {
			t.Errorf("from_int %q: got %q, want %q", tc.Description, got, tc.Expected)
		}
		fromIntPrec[tc.Precision] = true
	}

	for p := 1; p <= 16; p++ {
		if !toIntPrec[p] {
			t.Errorf("to_int missing precision %d coverage", p)
		}
		if !fromIntPrec[p] {
			t.Errorf("from_int missing precision %d coverage", p)
		}
	}

	t.Logf("codec.json: normalize=%d, is_valid=%d (non-string static-typed skipped=%d), format=%d, to_uri=%d, to_int=%d, from_int=%d",
		len(data.Normalize), len(data.IsValid)-nonStringSkipped, nonStringSkipped, len(data.Format), len(data.ToURI), len(data.ToInt), len(data.FromInt))
}

func callCodeAPI(t *testing.T, api, code string) error {
	t.Helper()
	switch api {
	case "to_lat_lon":
		_, err := ToLatLon(code)
		return err
	case "decode":
		_, err := Decode(code)
		return err
	case "to_xyz":
		_, err := ToXYZ(code)
		return err
	case "bounds":
		_, err := Bounds(code)
		return err
	case "bounds_xyz":
		_, err := BoundsXYZ(code)
		return err
	case "boundary":
		_, err := Boundary(code, 1)
		return err
	case "boundary_xyz":
		_, err := BoundaryXYZ(code, 1)
		return err
	case "parent":
		_, _, err := Parent(code)
		return err
	case "children":
		_, err := Children(code)
		return err
	case "edge_neighbors":
		_, err := EdgeNeighbors(code)
		return err
	case "vertex_neighbors":
		_, err := VertexNeighbors(code)
		return err
	case "all_neighbors":
		_, err := AllNeighbors(code)
		return err
	case "format":
		_, err := Format(code)
		return err
	case "to_uri":
		_, err := ToURI(code)
		return err
	case "normalize":
		_, err := Normalize(code)
		return err
	case "to_int":
		_, err := ToInt(code)
		return err
	default:
		t.Fatalf("unhandled code_accepting_api %q", api)
		return nil
	}
}

func TestInvalidVectors(t *testing.T) {
	var data struct {
		CodeAcceptingAPIs []string `json:"code_accepting_apis"`
		FromLatLon        []struct {
			Lat         json.RawMessage `json:"lat"`
			Lon         json.RawMessage `json:"lon"`
			Precision   json.RawMessage `json:"precision"`
			Description string          `json:"description"`
		} `json:"from_lat_lon"`
		FromXYZ []struct {
			X           json.RawMessage `json:"x"`
			Y           json.RawMessage `json:"y"`
			Z           json.RawMessage `json:"z"`
			Precision   json.RawMessage `json:"precision"`
			Description string          `json:"description"`
		} `json:"from_xyz"`
		BoundarySegments []struct {
			Code            string          `json:"code"`
			SegmentsPerEdge json.RawMessage `json:"segments_per_edge"`
			Description     string          `json:"description"`
		} `json:"boundary_segments"`
		CodeInputs []struct {
			Code        json.RawMessage `json:"code"`
			Description string          `json:"description"`
		} `json:"code_inputs"`
		ToInt []struct {
			Code        string `json:"code"`
			Description string `json:"description"`
		} `json:"to_int"`
		FromInt []struct {
			Input       json.RawMessage `json:"input"`
			Description string          `json:"description"`
		} `json:"from_int"`
	}
	loadVectorFile(t, "invalid.json", &data)

	staticSkipped := 0

	for _, tc := range data.FromLatLon {
		lat, ok1 := decodeFloatValue(t, tc.Lat)
		lon, ok2 := decodeFloatValue(t, tc.Lon)
		prec, ok3 := decodeIntValue(tc.Precision)
		if !ok1 || !ok2 || !ok3 {
			staticSkipped++
			continue
		}
		if _, err := FromLatLon(lat, lon, prec); err == nil {
			t.Errorf("from_lat_lon %q: expected error, got nil", tc.Description)
		}
		if _, err := Encode(lat, lon, prec); err == nil {
			t.Errorf("encode %q: expected error, got nil", tc.Description)
		}
	}

	for _, tc := range data.FromXYZ {
		x, ok1 := decodeFloatValue(t, tc.X)
		y, ok2 := decodeFloatValue(t, tc.Y)
		z, ok3 := decodeFloatValue(t, tc.Z)
		prec, ok4 := decodeIntValue(tc.Precision)
		if !ok1 || !ok2 || !ok3 || !ok4 {
			staticSkipped++
			continue
		}
		if _, err := FromXYZ(x, y, z, prec); err == nil {
			t.Errorf("from_xyz %q: expected error, got nil", tc.Description)
		}
	}

	for _, tc := range data.BoundarySegments {
		seg, ok := decodeIntValue(tc.SegmentsPerEdge)
		if !ok {
			staticSkipped++
			continue
		}
		if _, err := Boundary(tc.Code, seg); err == nil {
			t.Errorf("boundary %q: expected error, got nil", tc.Description)
		}
		if _, err := BoundaryXYZ(tc.Code, seg); err == nil {
			t.Errorf("boundary_xyz %q: expected error, got nil", tc.Description)
		}
	}

	codeInputTested := 0
	for _, tc := range data.CodeInputs {
		var code string
		if err := json.Unmarshal(tc.Code, &code); err != nil {
			staticSkipped++
			continue
		}
		codeInputTested++
		if IsValid(code) {
			t.Errorf("is_valid %q (%q): expected false, got true", tc.Description, code)
		}
		for _, api := range data.CodeAcceptingAPIs {
			if err := callCodeAPI(t, api, code); err == nil {
				t.Errorf("%s %q (%q): expected error, got nil", api, tc.Description, code)
			}
		}
	}

	for _, tc := range data.ToInt {
		if _, err := ToInt(tc.Code); err == nil {
			t.Errorf("to_int %q (%q): expected error, got nil", tc.Description, tc.Code)
		}
	}

	fromIntTested := 0
	for _, tc := range data.FromInt {
		var tagged struct {
			BigInt string `json:"bigint"`
		}
		if err := json.Unmarshal(tc.Input, &tagged); err != nil || tagged.BigInt == "" {
			staticSkipped++
			continue
		}
		n, err := strconv.ParseUint(tagged.BigInt, 10, 64)
		if err != nil {
			// Negative values and values > math.MaxUint64 cannot be represented as uint64.
			staticSkipped++
			continue
		}
		fromIntTested++
		if _, err := FromInt(n); err == nil {
			t.Errorf("from_int %q (%d / 0x%x): expected error, got nil", tc.Description, n, n)
		}
	}

	t.Logf("invalid.json: code_inputs=%d x %d APIs, to_int=%d, from_int=%d (static-typed / out-of-uint64 skipped=%d)",
		codeInputTested, len(data.CodeAcceptingAPIs), len(data.ToInt), fromIntTested, staticSkipped)
}
