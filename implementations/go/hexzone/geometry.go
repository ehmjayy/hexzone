package hexzone

import (
	"fmt"
	"math"
	"strings"
)

const (
	degToRad  = math.Pi / 180.0
	radToDeg  = 180.0 / math.Pi
	halfPi    = math.Pi / 2.0
	piOver360 = math.Pi / 360.0
)

func posZero(v float64) float64 {
	if v == 0 {
		return 0
	}
	return v
}

func isFinite(v float64) bool {
	return !math.IsNaN(v) && !math.IsInf(v, 0)
}

func encodeSubdivisions(octant int, u, v float64, precision int) string {
	buf := make([]byte, precision)
	buf[0] = byte('0' + octant)
	for step := 1; step < precision; step++ {
		bigU := 4.0 * u
		bigV := 4.0 * v
		r := min(3, int(math.Floor(bigU+bigV)))
		i := min(3, int(math.Floor(bigU)))
		j := min(r-i, int(math.Floor(bigV)))
		var c int
		if i+j == r {
			c = 2 * i
			u = bigU - float64(i)
			v = bigV - float64(j)
		} else {
			c = 2*i + 1
			nu := 1.0 - (bigV - float64(j))
			nv := 1.0 - (bigU - float64(i))
			u = nu
			v = nv
		}
		buf[step] = hexDigitsLower[r*r+c]
	}
	return string(buf)
}

func decodeLocal(code string, u, v float64) (float64, float64) {
	for k := len(code) - 1; k >= 1; k-- {
		d := hexVal(code[k])
		r := digitRow(d)
		c := d - r*r
		i := c >> 1
		if c&1 == 0 {
			j := r - i
			u = (float64(i) + u) / 4.0
			v = (float64(j) + v) / 4.0
		} else {
			j := r - 1 - i
			nu := (float64(i+1) - v) / 4.0
			nv := (float64(j+1) - u) / 4.0
			u = nu
			v = nv
		}
	}
	return u, v
}

func uvToLatLon(octant int, u, v float64) LatLon {
	south := octant >= 5
	q := octant - 1
	if south {
		q = octant - 5
	}
	lonMin := -180.0 + 90.0*float64(q)
	s := math.Min(1.0, u+v)
	if s == 0.0 {
		if south {
			return LatLon{Lat: -90.0, Lon: 0.0}
		}
		return LatLon{Lat: 90.0, Lon: 0.0}
	}
	zAbs := 1.0 - s*s
	r := s * math.Sqrt(2.0-s*s)
	lonDeg := lonMin + 90.0*(u/s)
	latAbs := math.Atan2(zAbs, r) * radToDeg
	lat := latAbs
	if south {
		lat = -latAbs
	}
	return LatLon{Lat: posZero(lat), Lon: posZero(lonDeg)}
}

func uvToXYZ(octant int, u, v float64) XYZ {
	south := octant >= 5
	q := octant - 1
	if south {
		q = octant - 5
	}
	lonMin := -180.0 + 90.0*float64(q)
	s := math.Min(1.0, u+v)
	if s == 0.0 {
		if south {
			return XYZ{X: 0.0, Y: 0.0, Z: -1.0}
		}
		return XYZ{X: 0.0, Y: 0.0, Z: 1.0}
	}
	zAbs := 1.0 - s*s
	r := s * math.Sqrt(2.0-s*s)
	lonDeg := lonMin + 90.0*(u/s)
	lonRad := lonDeg * degToRad
	z := zAbs
	if south {
		z = -zAbs
	}
	return XYZ{
		X: posZero(r * math.Cos(lonRad)),
		Y: posZero(r * math.Sin(lonRad)),
		Z: posZero(z),
	}
}

func zoneParity(code string) int {
	south := 0
	if code[0] >= '5' {
		south = 1
	}
	inv := 0
	for k := 1; k < len(code); k++ {
		d := hexVal(code[k])
		r := digitRow(d)
		c := d - r*r
		if c&1 == 1 {
			inv++
		}
	}
	return (inv + south) & 1
}

type uvPoint struct {
	u float64
	v float64
}

func zoneCornerUVs(code string) [3]uvPoint {
	au, av := decodeLocal(code, 0.0, 0.0)
	wu, wv := decodeLocal(code, 0.0, 1.0)
	eu, ev := decodeLocal(code, 1.0, 0.0)
	a := uvPoint{u: au, v: av}
	w := uvPoint{u: wu, v: wv}
	e := uvPoint{u: eu, v: ev}
	if zoneParity(code) == 0 {
		return [3]uvPoint{a, w, e}
	}
	return [3]uvPoint{a, e, w}
}

// FromLatLon encodes spherical latitude and longitude (in degrees) at precision
// (>= 1) into a canonical Hexzone code.
func FromLatLon(lat, lon float64, precision int) (string, error) {
	if precision < 1 {
		return "", fmt.Errorf("%w: must be >= 1, got %d", ErrInvalidPrecision, precision)
	}
	if !isFinite(lat) || !isFinite(lon) {
		return "", fmt.Errorf("%w: non-finite latitude or longitude", ErrInvalidCoordinate)
	}
	if lat < -90.0 || lat > 90.0 {
		return "", fmt.Errorf("%w: latitude %v out of [-90, 90]", ErrInvalidCoordinate, lat)
	}
	if lon < -180.0 || lon > 180.0 {
		return "", fmt.Errorf("%w: longitude %v out of [-180, 180]", ErrInvalidCoordinate, lon)
	}

	if lat == 90.0 {
		return "1" + strings.Repeat("0", precision-1), nil
	}
	if lat == -90.0 {
		return "5" + strings.Repeat("0", precision-1), nil
	}
	if lon == 180.0 {
		lon = -180.0
	}

	var q int
	var lonMin float64
	switch {
	case lon < -90.0:
		q = 0
		lonMin = -180.0
	case lon < 0.0:
		q = 1
		lonMin = -90.0
	case lon < 90.0:
		q = 2
		lonMin = 0.0
	default:
		q = 3
		lonMin = 90.0
	}
	octant := 1 + q
	if lat < 0.0 {
		octant = 5 + q
	}
	t := (lon - lonMin) / 90.0
	s := math.Sqrt(2.0) * math.Sin((90.0-math.Abs(lat))*piOver360)
	u := s * t
	v := s * (1.0 - t)
	return encodeSubdivisions(octant, u, v, precision), nil
}

// Encode is an alias for FromLatLon.
func Encode(lat, lon float64, precision int) (string, error) {
	return FromLatLon(lat, lon, precision)
}

// ToLatLon decodes a Hexzone code into its zone centroid (lat in [-90, 90],
// lon in [-180, 180)).
func ToLatLon(code string) (LatLon, error) {
	c, err := Normalize(code)
	if err != nil {
		return LatLon{}, err
	}
	octant := int(c[0] - '0')
	u, v := decodeLocal(c, 1.0/3.0, 1.0/3.0)
	return uvToLatLon(octant, u, v), nil
}

// Decode is an alias for ToLatLon.
func Decode(code string) (LatLon, error) {
	return ToLatLon(code)
}

// FromXYZ encodes a nonzero right-handed Cartesian vector at precision (>= 1)
// into a canonical Hexzone code.
func FromXYZ(x, y, z float64, precision int) (string, error) {
	if precision < 1 {
		return "", fmt.Errorf("%w: must be >= 1, got %d", ErrInvalidPrecision, precision)
	}
	if !isFinite(x) || !isFinite(y) || !isFinite(z) {
		return "", fmt.Errorf("%w: non-finite vector component", ErrInvalidCoordinate)
	}
	if x == 0.0 && y == 0.0 && z == 0.0 {
		return "", fmt.Errorf("%w: zero vector", ErrInvalidCoordinate)
	}
	if x == 0.0 && y == 0.0 {
		if z > 0.0 {
			return "1" + strings.Repeat("0", precision-1), nil
		}
		return "5" + strings.Repeat("0", precision-1), nil
	}

	var q int
	var t float64
	switch {
	case x < 0.0 && y <= 0.0:
		q = 0
		t = math.Atan2(math.Abs(y), math.Abs(x)) / halfPi
	case x >= 0.0 && y < 0.0:
		q = 1
		t = math.Atan2(math.Abs(x), math.Abs(y)) / halfPi
	case x > 0.0 && y >= 0.0:
		q = 2
		t = math.Atan2(math.Abs(y), math.Abs(x)) / halfPi
	default: // x <= 0.0 && y > 0.0
		q = 3
		t = math.Atan2(math.Abs(x), math.Abs(y)) / halfPi
	}

	octant := 1 + q
	if z < 0.0 {
		octant = 5 + q
	}
	m := max(math.Abs(x), max(math.Abs(y), math.Abs(z)))
	xp, yp, zp := x/m, y/m, z/m
	rXY := math.Hypot(xp, yp)
	norm := math.Hypot(rXY, zp)
	s := (rXY / norm) / math.Sqrt(1.0+(math.Abs(zp)/norm))
	u := s * t
	v := s * (1.0 - t)
	return encodeSubdivisions(octant, u, v, precision), nil
}

// ToXYZ decodes a Hexzone code into its zone centroid as a unit-sphere vector.
func ToXYZ(code string) (XYZ, error) {
	c, err := Normalize(code)
	if err != nil {
		return XYZ{}, err
	}
	octant := int(c[0] - '0')
	u, v := decodeLocal(c, 1.0/3.0, 1.0/3.0)
	return uvToXYZ(octant, u, v), nil
}

// Bounds returns the 3 unclosed corner vertices of code in CCW order viewed
// from outside the sphere, starting at the local apex, with lon in [-180, 180].
func Bounds(code string) ([3]LatLon, error) {
	c, err := Normalize(code)
	if err != nil {
		return [3]LatLon{}, err
	}
	octant := int(c[0] - '0')
	corners := zoneCornerUVs(c)
	return [3]LatLon{
		uvToLatLon(octant, corners[0].u, corners[0].v),
		uvToLatLon(octant, corners[1].u, corners[1].v),
		uvToLatLon(octant, corners[2].u, corners[2].v),
	}, nil
}

// BoundsXYZ returns the 3 unclosed corner vertices of code as unit-sphere
// Cartesian vectors in outward CCW order starting at the local apex.
func BoundsXYZ(code string) ([3]XYZ, error) {
	c, err := Normalize(code)
	if err != nil {
		return [3]XYZ{}, err
	}
	octant := int(c[0] - '0')
	corners := zoneCornerUVs(c)
	return [3]XYZ{
		uvToXYZ(octant, corners[0].u, corners[0].v),
		uvToXYZ(octant, corners[1].u, corners[1].v),
		uvToXYZ(octant, corners[2].u, corners[2].v),
	}, nil
}

func sampleBoundaryUVs(code string, segmentsPerEdge int) []uvPoint {
	corners := zoneCornerUVs(code)
	n := segmentsPerEdge
	nf := float64(n)
	pts := make([]uvPoint, 0, 3*n)
	for e := 0; e < 3; e++ {
		a := corners[e]
		b := corners[(e+1)%3]
		pts = append(pts, a)
		for k := 1; k < n; k++ {
			ak := float64(n - k)
			bk := float64(k)
			pts = append(pts, uvPoint{
				u: (ak*a.u + bk*b.u) / nf,
				v: (ak*a.v + bk*b.v) / nf,
			})
		}
	}
	return pts
}

// Boundary returns 3*segmentsPerEdge unclosed vertices sampled linearly in
// local (u, v) space along each edge in outward CCW order from the apex.
func Boundary(code string, segmentsPerEdge int) ([]LatLon, error) {
	c, err := Normalize(code)
	if err != nil {
		return nil, err
	}
	if segmentsPerEdge < 1 || segmentsPerEdge > math.MaxInt/3 {
		return nil, fmt.Errorf("%w: must be in [1, %d], got %d", ErrInvalidSegments, math.MaxInt/3, segmentsPerEdge)
	}
	octant := int(c[0] - '0')
	uvs := sampleBoundaryUVs(c, segmentsPerEdge)
	out := make([]LatLon, len(uvs))
	for i, pt := range uvs {
		out[i] = uvToLatLon(octant, pt.u, pt.v)
	}
	return out, nil
}

// BoundaryXYZ returns 3*segmentsPerEdge unclosed unit-sphere Cartesian vertices
// sampled linearly in local (u, v) space along each edge in outward CCW order.
func BoundaryXYZ(code string, segmentsPerEdge int) ([]XYZ, error) {
	c, err := Normalize(code)
	if err != nil {
		return nil, err
	}
	if segmentsPerEdge < 1 || segmentsPerEdge > math.MaxInt/3 {
		return nil, fmt.Errorf("%w: must be in [1, %d], got %d", ErrInvalidSegments, math.MaxInt/3, segmentsPerEdge)
	}
	octant := int(c[0] - '0')
	uvs := sampleBoundaryUVs(c, segmentsPerEdge)
	out := make([]XYZ, len(uvs))
	for i, pt := range uvs {
		out[i] = uvToXYZ(octant, pt.u, pt.v)
	}
	return out, nil
}
