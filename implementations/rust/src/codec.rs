use crate::error::HexzoneError;

const URI_SCHEME: &str = "hexzone:";
const DISPLAY_TRIANGLE: char = '\u{25B3}';
const HEX_LOWER: &[u8; 16] = b"0123456789abcdef";

const TRIANGLE_PREFIXES: [char; 16] = [
    '\u{25B3}', // WHITE UP-POINTING TRIANGLE
    '\u{0394}', // GREEK CAPITAL LETTER DELTA
    '\u{2206}', // INCREMENT
    '\u{25B2}', // BLACK UP-POINTING TRIANGLE
    '\u{25B5}', // WHITE UP-POINTING SMALL TRIANGLE
    '\u{25B4}', // BLACK UP-POINTING SMALL TRIANGLE
    '\u{25BD}', // WHITE DOWN-POINTING TRIANGLE
    '\u{25BC}', // BLACK DOWN-POINTING TRIANGLE
    '\u{25BF}', // WHITE DOWN-POINTING SMALL TRIANGLE
    '\u{25BE}', // BLACK DOWN-POINTING SMALL TRIANGLE
    '\u{25C1}', // WHITE LEFT-POINTING TRIANGLE
    '\u{25C0}', // BLACK LEFT-POINTING TRIANGLE
    '\u{25B7}', // WHITE RIGHT-POINTING TRIANGLE
    '\u{25B6}', // BLACK RIGHT-POINTING TRIANGLE
    '\u{25EC}', // WHITE UP-POINTING TRIANGLE WITH DOT
    '\u{27C1}', // WHITE TRIANGLE CONTAINING SMALL WHITE TRIANGLE
];

/// Converts a validated lowercase hex ASCII byte into its numeric value `0..=15`.
#[inline]
pub(crate) fn hex_value(byte: u8) -> u8 {
    match byte {
        b'0'..=b'9' => byte - b'0',
        b'a'..=b'f' => byte - b'a' + 10,
        _ => unreachable!("canonical code contains only lowercase hex digits"),
    }
}

/// Converts a numeric digit `0..=15` into its lowercase ASCII hex byte.
#[inline]
pub(crate) fn hex_byte(digit: u8) -> u8 {
    HEX_LOWER[digit as usize]
}

/// Normalizes and validates a Hexzone code into canonical lowercase ASCII bytes.
pub(crate) fn normalize_bytes(code: &str) -> Result<Vec<u8>, HexzoneError> {
    // Strip leading ASCII spaces only (tabs, newlines, and Unicode spaces are rejected)
    let mut rest = code.trim_start_matches(' ');
    if rest.is_empty() {
        return Err(HexzoneError::InvalidCode("empty input"));
    }

    // Strip at most one leading prefix: case-insensitive "hexzone:" or a closed-set triangle glyph
    let raw = rest.as_bytes();
    if raw.len() >= URI_SCHEME.len()
        && raw[..URI_SCHEME.len()].eq_ignore_ascii_case(URI_SCHEME.as_bytes())
    {
        rest = &rest[URI_SCHEME.len()..];
    } else if let Some(first) = rest.chars().next() {
        if TRIANGLE_PREFIXES.contains(&first) {
            rest = &rest[first.len_utf8()..];
        }
    }

    let mut out = Vec::with_capacity(rest.len());
    for byte in rest.bytes() {
        if byte == b' ' || byte == b'-' {
            continue;
        }
        if out.is_empty() {
            if (b'1'..=b'8').contains(&byte) {
                out.push(byte);
            } else {
                return Err(HexzoneError::InvalidCode("octant must be ASCII 1-8"));
            }
        } else if byte.is_ascii_hexdigit() {
            out.push(byte.to_ascii_lowercase());
        } else {
            return Err(HexzoneError::InvalidCode("unexpected character in code"));
        }
    }

    if out.is_empty() {
        return Err(HexzoneError::InvalidCode("missing octant digit"));
    }

    Ok(out)
}

/// Normalizes and validates a Hexzone code string, returning the canonical lowercase form.
///
/// Accepts optional leading ASCII spaces, a single `hexzone:` URI prefix (case-insensitive)
/// or one Unicode triangle symbol from the specification's closed set, and ASCII space or
/// hyphen separators. All other characters are rejected.
#[must_use = "this returns a Result containing the normalized code"]
pub fn normalize(code: &str) -> Result<String, HexzoneError> {
    let bytes = normalize_bytes(code)?;
    // Every byte pushed by normalize_bytes is guaranteed to be ASCII
    Ok(String::from_utf8(bytes).expect("canonical Hexzone bytes are valid ASCII"))
}

/// Returns `true` if `code` passes [`normalize`], and `false` otherwise.
#[must_use]
pub fn is_valid(code: &str) -> bool {
    normalize_bytes(code).is_ok()
}

/// Formats a Hexzone code for human display using `△` and `5-5-2` grouping, then `-4` chunks.
#[must_use = "this returns a Result containing the formatted code"]
pub fn format(code: &str) -> Result<String, HexzoneError> {
    let bytes = normalize_bytes(code)?;
    let len = bytes.len();
    let extra_groups = len.saturating_sub(12).div_ceil(4);
    let mut out = String::with_capacity(DISPLAY_TRIANGLE.len_utf8() + len + 3 + extra_groups);
    out.push(DISPLAY_TRIANGLE);

    let push_slice = |target: &mut String, start: usize, end: usize| {
        if start < end {
            if target.len() > DISPLAY_TRIANGLE.len_utf8() {
                target.push('-');
            }
            for &b in &bytes[start..end] {
                target.push(b as char);
            }
        }
    };

    push_slice(&mut out, 0, len.min(5));
    push_slice(&mut out, 5.min(len), len.min(10));
    push_slice(&mut out, 10.min(len), len.min(12));

    let mut pos = 12;
    while pos < len {
        let end = (pos + 4).min(len);
        push_slice(&mut out, pos, end);
        pos = end;
    }

    Ok(out)
}

/// Returns the canonical `hexzone:<canonical>` URI representation of `code`.
#[must_use = "this returns a Result containing the URI string"]
pub fn to_uri(code: &str) -> Result<String, HexzoneError> {
    let bytes = normalize_bytes(code)?;
    let mut out = String::with_capacity(URI_SCHEME.len() + bytes.len());
    out.push_str(URI_SCHEME);
    for byte in bytes {
        out.push(byte as char);
    }
    Ok(out)
}

/// Packs a normalized precision `1..=16` Hexzone code into a compact `u64` identifier.
#[must_use = "this returns a Result containing the packed integer"]
pub fn to_int(code: &str) -> Result<u64, HexzoneError> {
    let bytes = normalize_bytes(code)?;
    if bytes.len() > 16 {
        return Err(HexzoneError::CodeTooLong(bytes.len()));
    }
    let mut acc = 0u64;
    for byte in bytes {
        acc = (acc << 4) | u64::from(hex_value(byte));
    }
    Ok(acc)
}

/// Unpacks a compact `u64` identifier into its canonical lowercase Hexzone code.
///
/// Rejects `0` and any integer whose most significant nonzero hex nibble is outside `1..=8`.
#[must_use = "this returns a Result containing the unpacked code"]
pub fn from_int(value: u64) -> Result<String, HexzoneError> {
    if value == 0 {
        return Err(HexzoneError::InvalidInteger(value));
    }
    let bit_len = 64 - value.leading_zeros();
    let nibbles = bit_len.div_ceil(4);
    let top_nibble = (value >> ((nibbles - 1) * 4)) & 0x0f;
    if !(1..=8).contains(&top_nibble) {
        return Err(HexzoneError::InvalidInteger(value));
    }
    let mut out = String::with_capacity(nibbles as usize);
    for shift in (0..nibbles).rev() {
        let digit = ((value >> (shift * 4)) & 0x0f) as u8;
        out.push(hex_byte(digit) as char);
    }
    Ok(out)
}
