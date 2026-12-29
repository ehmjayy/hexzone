package hexzone

import (
	"fmt"
	"math/bits"
	"strconv"
	"strings"
	"unicode/utf8"
)

const (
	uriPrefix      = "hexzone:"
	displaySymbol  = "△"
	hexDigitsLower = "0123456789abcdef"
)

// isTrianglePrefixRune reports whether r belongs to the closed set of 16
// Unicode triangle glyphs accepted as input prefixes in SPEC.md section 3.
func isTrianglePrefixRune(r rune) bool {
	switch r {
	case '\u25B3', // △
		'\u0394', // Δ
		'\u2206', // ∆
		'\u25B2', // ▲
		'\u25B5', // ▵
		'\u25B4', // ▴
		'\u25BD', // ▽
		'\u25BC', // ▼
		'\u25BF', // ▿
		'\u25BE', // ▾
		'\u25C1', // ◁
		'\u25C0', // ◀
		'\u25B7', // ▷
		'\u25B6', // ▶
		'\u25EC', // ◬
		'\u27C1': // ⟁
		return true
	default:
		return false
	}
}

func hasFoldedURIPrefix(s string) bool {
	if len(s) < len(uriPrefix) {
		return false
	}
	for i := 0; i < len(uriPrefix); i++ {
		b := s[i]
		if b >= 'A' && b <= 'Z' {
			b += 'a' - 'A'
		}
		if b != uriPrefix[i] {
			return false
		}
	}
	return true
}

func hexVal(b byte) int {
	switch {
	case b >= '0' && b <= '9':
		return int(b - '0')
	case b >= 'a' && b <= 'f':
		return int(b - 'a' + 10)
	case b >= 'A' && b <= 'F':
		return int(b - 'A' + 10)
	default:
		return -1
	}
}

func digitRow(d int) int {
	switch {
	case d < 1:
		return 0
	case d < 4:
		return 1
	case d < 9:
		return 2
	default:
		return 3
	}
}

// Normalize validates and normalizes a Hexzone code according to SPEC.md
// section 3, returning its canonical lowercase unformatted form.
func Normalize(code string) (string, error) {
	// Skip leading ASCII spaces only.
	start := 0
	for start < len(code) && code[start] == ' ' {
		start++
	}
	rest := code[start:]

	// Strip at most one leading URI scheme or closed-set triangle glyph.
	if hasFoldedURIPrefix(rest) {
		rest = rest[len(uriPrefix):]
	} else if len(rest) > 0 {
		r, size := utf8.DecodeRuneInString(rest)
		if !(r == utf8.RuneError && size == 1) && isTrianglePrefixRune(r) {
			rest = rest[size:]
		}
	}

	// Strip ASCII spaces and hyphens, validate strictly ASCII hex digits,
	// and lowercase in a single pass.
	buf := make([]byte, 0, len(rest))
	for i := 0; i < len(rest); i++ {
		b := rest[i]
		if b == ' ' || b == '-' {
			continue
		}
		if b >= 'A' && b <= 'F' {
			b += 'a' - 'A'
		}
		isDigit := b >= '0' && b <= '9'
		isLowerHex := b >= 'a' && b <= 'f'
		if !isDigit && !isLowerHex {
			return "", fmt.Errorf("%w: unexpected character %q", ErrInvalidCode, b)
		}
		buf = append(buf, b)
	}

	if len(buf) == 0 {
		return "", fmt.Errorf("%w: empty code", ErrInvalidCode)
	}
	if buf[0] < '1' || buf[0] > '8' {
		return "", fmt.Errorf("%w: invalid octant %q", ErrInvalidCode, buf[0])
	}
	return string(buf), nil
}

// IsValid reports whether code is accepted by Normalize.
func IsValid(code string) bool {
	_, err := Normalize(code)
	return err == nil
}

// Format normalizes code and emits the canonical display form using U+25B3
// followed by 5-5-2 grouping and 4-character chunks beyond precision 12.
func Format(code string) (string, error) {
	c, err := Normalize(code)
	if err != nil {
		return "", err
	}

	var b strings.Builder
	b.Grow(len(displaySymbol) + len(c) + len(c)/4)
	b.WriteString(displaySymbol)

	n := len(c)
	// First chunk: [0:5]
	end := min(5, n)
	b.WriteString(c[:end])
	if n <= 5 {
		return b.String(), nil
	}

	// Second chunk: [5:10]
	end = min(10, n)
	b.WriteByte('-')
	b.WriteString(c[5:end])
	if n <= 10 {
		return b.String(), nil
	}

	// Third chunk: [10:12]
	end = min(12, n)
	b.WriteByte('-')
	b.WriteString(c[10:end])
	if n <= 12 {
		return b.String(), nil
	}

	// Remaining chunks: groups of 4 starting at index 12.
	for i := 12; i < n; i += 4 {
		end = min(i+4, n)
		b.WriteByte('-')
		b.WriteString(c[i:end])
	}
	return b.String(), nil
}

// ToURI normalizes code and returns its canonical hexzone:<canonical> URI.
func ToURI(code string) (string, error) {
	c, err := Normalize(code)
	if err != nil {
		return "", err
	}
	return uriPrefix + c, nil
}

// ToInt normalizes code and packs it losslessly into a uint64 (precisions 1..16).
func ToInt(code string) (uint64, error) {
	c, err := Normalize(code)
	if err != nil {
		return 0, err
	}
	if len(c) > 16 {
		return 0, fmt.Errorf("%w: length %d", ErrPrecisionTooLarge, len(c))
	}
	var out uint64
	for i := 0; i < len(c); i++ {
		out = (out << 4) | uint64(hexVal(c[i]))
	}
	return out, nil
}

// FromInt unpacks a uint64 zone ID (precisions 1..16) into its canonical code.
// It rejects 0 and any value whose most significant nonzero hex nibble is 9..f.
func FromInt(n uint64) (string, error) {
	if n == 0 {
		return "", fmt.Errorf("%w: zero is not a valid zone ID", ErrInvalidInteger)
	}
	bitLen := bits.Len64(n)
	nibbles := (bitLen + 3) / 4
	top := (n >> uint((nibbles-1)*4)) & 0xF
	if top < 1 || top > 8 {
		return "", fmt.Errorf("%w: invalid leading nibble %x", ErrInvalidInteger, top)
	}
	return strconv.FormatUint(n, 16), nil
}
