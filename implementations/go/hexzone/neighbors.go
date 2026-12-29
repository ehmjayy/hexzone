package hexzone

import "sort"

// Parent returns the parent code of code. At precision 1 it returns
// ("", false, nil) because octant zones have no parent.
func Parent(code string) (string, bool, error) {
	c, err := Normalize(code)
	if err != nil {
		return "", false, err
	}
	if len(c) == 1 {
		return "", false, nil
	}
	return c[:len(c)-1], true, nil
}

// Children returns the 16 child codes of code in ascending 0..f order.
func Children(code string) ([16]string, error) {
	c, err := Normalize(code)
	if err != nil {
		return [16]string{}, err
	}
	var out [16]string
	for i := 0; i < 16; i++ {
		out[i] = c + hexDigitsLower[i:i+1]
	}
	return out, nil
}

// neighborNormalized computes the edge-adjacent neighbor of an already
// canonical code iteratively (O(n) time, O(1) auxiliary space beyond output).
// edge: 0 = west, 1 = east, 2 = base.
func neighborNormalized(code string, edge int) string {
	n := len(code)
	out := []byte(code)

	// Precompute the longest prefix of subdivision digits lying strictly on the
	// octant west edge (c == 0) or octant east edge (c == 2*r), only when needed.
	octWPrefix := 0
	if edge == 0 {
		for octWPrefix+1 < n {
			d := hexVal(code[octWPrefix+1])
			r := digitRow(d)
			c := d - r*r
			if c != 0 {
				break
			}
			octWPrefix++
		}
	}
	octEPrefix := 0
	if edge == 1 {
		for octEPrefix+1 < n {
			d := hexVal(code[octEPrefix+1])
			r := digitRow(d)
			c := d - r*r
			if c != 2*r {
				break
			}
			octEPrefix++
		}
	}

	for idx := n - 1; idx >= 1; idx-- {
		d := hexVal(code[idx])
		r := digitRow(d)
		c := d - r*r

		switch edge {
		case 0: // west -> enters neighbor's east
			if c > 0 {
				out[idx] = hexDigitsLower[d-1]
				return string(out)
			}
			nr := 3 - r
			if idx-1 <= octWPrefix {
				nr = r
			}
			out[idx] = hexDigitsLower[nr*nr+2*nr]
		case 1: // east -> enters neighbor's west
			if c < 2*r {
				out[idx] = hexDigitsLower[d+1]
				return string(out)
			}
			nr := 3 - r
			if idx-1 <= octEPrefix {
				nr = r
			}
			out[idx] = hexDigitsLower[nr*nr]
		default: // base -> enters neighbor's base
			if c&1 == 0 {
				if r < 3 {
					out[idx] = hexDigitsLower[(r+1)*(r+1)+c+1]
					return string(out)
				}
				// r == 3 crosses parent's base edge with the same digit.
				out[idx] = hexDigitsLower[d]
			} else {
				out[idx] = hexDigitsLower[(r-1)*(r-1)+c-1]
				return string(out)
			}
		}
	}

	// Crossing at the octant level (idx == 0).
	oct := int(code[0] - '0')
	switch edge {
	case 0:
		switch oct {
		case 1:
			out[0] = '4'
		case 5:
			out[0] = '8'
		default:
			out[0] = byte('0' + oct - 1)
		}
	case 1:
		switch oct {
		case 4:
			out[0] = '1'
		case 8:
			out[0] = '5'
		default:
			out[0] = byte('0' + oct + 1)
		}
	default:
		if oct <= 4 {
			out[0] = byte('0' + oct + 4)
		} else {
			out[0] = byte('0' + oct - 4)
		}
	}
	return string(out)
}

// EdgeNeighbors returns the 3 edge-adjacent neighbors of code in its local
// (u, v) frame order: [west, east, base].
func EdgeNeighbors(code string) ([3]string, error) {
	c, err := Normalize(code)
	if err != nil {
		return [3]string{}, err
	}
	return [3]string{
		neighborNormalized(c, 0),
		neighborNormalized(c, 1),
		neighborNormalized(c, 2),
	}, nil
}

var (
	enteredEdgeMap = [3]int{1, 0, 2}
	ccwRingNorth   = [3]int{0, 2, 1}
	ccwRingSouth   = [3]int{1, 2, 0}
)

func nextCCWEdge(code string, entered int) int {
	ring := ccwRingNorth
	if zoneParity(code) == 1 {
		ring = ccwRingSouth
	}
	for i := 0; i < 3; i++ {
		if ring[i] == entered {
			return ring[(i+1)%3]
		}
	}
	return ring[0]
}

func collectAllNeighbors(c string) (map[string]struct{}, [3]string) {
	edges := [3]string{
		neighborNormalized(c, 0),
		neighborNormalized(c, 1),
		neighborNormalized(c, 2),
	}
	allSet := make(map[string]struct{}, 12)
	for startEdge := 0; startEdge < 3; startEdge++ {
		curr := c
		outEdge := startEdge
		for {
			nxt := neighborNormalized(curr, outEdge)
			if nxt == c {
				break
			}
			allSet[nxt] = struct{}{}
			entered := enteredEdgeMap[outEdge]
			outEdge = nextCCWEdge(nxt, entered)
			curr = nxt
		}
	}
	return allSet, edges
}

// VertexNeighbors returns the lexicographically sorted vertex-only neighbors of
// code (excluding the 3 edge neighbors).
func VertexNeighbors(code string) ([]string, error) {
	c, err := Normalize(code)
	if err != nil {
		return nil, err
	}
	allSet, edges := collectAllNeighbors(c)
	for _, e := range edges {
		delete(allSet, e)
	}
	out := make([]string, 0, len(allSet))
	for n := range allSet {
		out = append(out, n)
	}
	sort.Strings(out)
	return out, nil
}

// AllNeighbors returns the lexicographically sorted union of edge and vertex
// neighbors of code.
func AllNeighbors(code string) ([]string, error) {
	c, err := Normalize(code)
	if err != nil {
		return nil, err
	}
	allSet, _ := collectAllNeighbors(c)
	out := make([]string, 0, len(allSet))
	for n := range allSet {
		out = append(out, n)
	}
	sort.Strings(out)
	return out, nil
}
