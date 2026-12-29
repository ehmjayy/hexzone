use core::f64::consts::{FRAC_PI_2, PI, SQRT_2};

use crate::codec::{hex_byte, hex_value, normalize_bytes};
use crate::error::HexzoneError;

/// Row index `r = floor(sqrt(digit))` for every subdivision digit `0..=15`.
const DIGIT_ROW: [u8; 16] = [0, 1, 1, 1, 2, 2, 2, 2, 2, 3, 3, 3, 3, 3, 3, 3];

/// Returns `(row, col)` for a lowercase hex subdivision digit byte.
#[inline]
pub(crate) fn digit_rc(byte: u8) -> (u8, u8) {
    let d = hex_value(byte);
    let r = DIGIT_ROW[d as usize];
    (r, d - r * r)
}

/// Returns a zone's spherical orientation parity (`0` north-pointing, `1` south-pointing).
pub(crate) fn parity(bytes: &[u8]) -> u8 {
    let south = u8::from(bytes[0] >= b'5');
    let mut inv_parity = 0u8;
    for &byte in &bytes[1..] {
        let (_, c) = digit_rc(byte);
        inv_parity ^= c & 1;
    }
    south ^ inv_parity
}

fn pole_code(octant_digit: u8, precision: usize) -> String {
    let mut out = String::with_capacity(precision);
    out.push(octant_digit as char);
    for _ in 1..precision {
        out.push('0');
    }
    out
}

fn encode_from_uv(octant: u8, mut u: f64, mut v: f64, precision: usize) -> String {
    let mut out = String::with_capacity(precision);
    out.push((b'0' + octant) as char);

    for _ in 1..precision {
        let big_u = 4.0 * u;
        let big_v = 4.0 * v;
        let r = ((big_u + big_v).floor() as i32).min(3);
        let i = (big_u.floor() as i32).min(3);
        let j = (big_v.floor() as i32).min(r - i);

        let c = if i + j == r {
            u = big_u - f64::from(i);
            v = big_v - f64::from(j);
            2 * i
        } else {
            u = 1.0 - (big_v - f64::from(j));
            v = 1.0 - (big_u - f64::from(i));
            2 * i + 1
        };

        let digit = (r * r + c) as u8;
        out.push(hex_byte(digit) as char);
    }

    out
}

fn decode_local_point(bytes: &[u8], mut u: f64, mut v: f64) -> (f64, f64) {
    for &byte in bytes[1..].iter().rev() {
        let (r, c) = digit_rc(byte);
        let i = c >> 1;
        if c & 1 == 0 {
            let j = r - i;
            u = (f64::from(i) + u) / 4.0;
            v = (f64::from(j) + v) / 4.0;
        } else {
            let j = r - 1 - i;
            let next_u = (f64::from(i) + 1.0 - v) / 4.0;
            let next_v = (f64::from(j) + 1.0 - u) / 4.0;
            u = next_u;
            v = next_v;
        }
    }
    (u, v)
}

fn inverse_lat_lon(octant: u8, u: f64, v: f64) -> (f64, f64) {
    let south = octant >= 5;
    let q = if south { octant - 5 } else { octant - 1 };
    let lon_min = -180.0 + 90.0 * f64::from(q);
    let s = (u + v).min(1.0);
    if s == 0.0 {
        return (if south { -90.0 } else { 90.0 }, 0.0);
    }

    let z_abs = 1.0 - s * s;
    let r = s * (2.0 - s * s).sqrt();
    let lon = (lon_min + 90.0 * (u / s)) + 0.0;
    let lat_abs = z_abs.atan2(r) * (180.0 / PI);
    let lat = (if south { -lat_abs } else { lat_abs }) + 0.0;
    (lat, lon)
}

fn inverse_xyz(octant: u8, u: f64, v: f64) -> (f64, f64, f64) {
    let south = octant >= 5;
    let q = if south { octant - 5 } else { octant - 1 };
    let lon_min = -180.0 + 90.0 * f64::from(q);
    let s = (u + v).min(1.0);
    if s == 0.0 {
        return (0.0, 0.0, if south { -1.0 } else { 1.0 });
    }

    let z_abs = 1.0 - s * s;
    let r = s * (2.0 - s * s).sqrt();
    let lon_deg = lon_min + 90.0 * (u / s);
    let lon_rad = lon_deg * (PI / 180.0);
    let x = r * lon_rad.cos() + 0.0;
    let y = r * lon_rad.sin() + 0.0;
    let z = (if south { -z_abs } else { z_abs }) + 0.0;
    (x, y, z)
}

fn bounds_uv(bytes: &[u8]) -> (u8, [(f64, f64); 3]) {
    let octant = bytes[0] - b'0';
    let a = decode_local_point(bytes, 0.0, 0.0);
    let w = decode_local_point(bytes, 0.0, 1.0);
    let e = decode_local_point(bytes, 1.0, 0.0);
    let corners = if parity(bytes) == 0 {
        [a, w, e]
    } else {
        [a, e, w]
    };
    (octant, corners)
}

fn boundary_uv(
    bytes: &[u8],
    segments_per_edge: usize,
) -> Result<(u8, Vec<(f64, f64)>), HexzoneError> {
    if segments_per_edge < 1 {
        return Err(HexzoneError::InvalidSegments(segments_per_edge));
    }
    let (octant, [v0, v1, v2]) = bounds_uv(bytes);
    let n = segments_per_edge;
    let capacity = n.checked_mul(3).ok_or(HexzoneError::InvalidSegments(n))?;
    let nf = n as f64;
    let mut out = Vec::with_capacity(capacity);

    for (a, b) in [(v0, v1), (v1, v2), (v2, v0)] {
        out.push(a);
        for k in 1..n {
            let kf = k as f64;
            let nkf = (n - k) as f64;
            out.push(((nkf * a.0 + kf * b.0) / nf, (nkf * a.1 + kf * b.1) / nf));
        }
    }

    Ok((octant, out))
}

/// Encodes spherical `(lat, lon)` coordinates in degrees into a canonical Hexzone code.
#[must_use = "this returns a Result containing the encoded Hexzone code"]
pub fn from_lat_lon(lat: f64, lon: f64, precision: usize) -> Result<String, HexzoneError> {
    if precision < 1 {
        return Err(HexzoneError::InvalidPrecision(precision));
    }
    if !lat.is_finite() || !(-90.0..=90.0).contains(&lat) {
        return Err(HexzoneError::InvalidLatitude);
    }
    if !lon.is_finite() || !(-180.0..=180.0).contains(&lon) {
        return Err(HexzoneError::InvalidLongitude);
    }

    let lon = if lon == 180.0 { -180.0 } else { lon };
    if lat.abs() == 90.0 {
        return Ok(pole_code(if lat > 0.0 { b'1' } else { b'5' }, precision));
    }

    let (q, lon_min) = if lon < -90.0 {
        (0u8, -180.0)
    } else if lon < 0.0 {
        (1u8, -90.0)
    } else if lon < 90.0 {
        (2u8, 0.0)
    } else {
        (3u8, 90.0)
    };
    let octant = if lat < 0.0 { 5 } else { 1 } + q;
    let t = (lon - lon_min) / 90.0;
    let s = SQRT_2 * ((90.0 - lat.abs()) * (PI / 360.0)).sin();
    Ok(encode_from_uv(octant, s * t, s * (1.0 - t), precision))
}

/// Alias for [`from_lat_lon`].
#[must_use = "this returns a Result containing the encoded Hexzone code"]
pub fn encode(lat: f64, lon: f64, precision: usize) -> Result<String, HexzoneError> {
    from_lat_lon(lat, lon, precision)
}

/// Decodes a Hexzone code to its deterministic centroid `(lat, lon)` in degrees.
///
/// Returned latitudes lie in `[-90, 90]` and longitudes lie in `[-180, 180)`.
#[must_use = "this returns a Result containing the decoded (lat, lon) centroid"]
pub fn to_lat_lon(code: &str) -> Result<(f64, f64), HexzoneError> {
    let bytes = normalize_bytes(code)?;
    let octant = bytes[0] - b'0';
    let (u, v) = decode_local_point(&bytes, 1.0 / 3.0, 1.0 / 3.0);
    Ok(inverse_lat_lon(octant, u, v))
}

/// Alias for [`to_lat_lon`].
#[must_use = "this returns a Result containing the decoded (lat, lon) centroid"]
pub fn decode(code: &str) -> Result<(f64, f64), HexzoneError> {
    to_lat_lon(code)
}

/// Encodes a nonzero finite 3D Cartesian vector `(x, y, z)` into a canonical Hexzone code.
#[must_use = "this returns a Result containing the encoded Hexzone code"]
pub fn from_xyz(x: f64, y: f64, z: f64, precision: usize) -> Result<String, HexzoneError> {
    if precision < 1 {
        return Err(HexzoneError::InvalidPrecision(precision));
    }
    if !x.is_finite() || !y.is_finite() || !z.is_finite() {
        return Err(HexzoneError::InvalidVector("components must be finite"));
    }
    if x == 0.0 && y == 0.0 && z == 0.0 {
        return Err(HexzoneError::InvalidVector("zero vector is not allowed"));
    }
    if x == 0.0 && y == 0.0 {
        return Ok(pole_code(if z > 0.0 { b'1' } else { b'5' }, precision));
    }

    let (q, t) = if x < 0.0 && y <= 0.0 {
        (0u8, y.abs().atan2(x.abs()) / FRAC_PI_2)
    } else if x >= 0.0 && y < 0.0 {
        (1u8, x.abs().atan2(y.abs()) / FRAC_PI_2)
    } else if x > 0.0 && y >= 0.0 {
        (2u8, y.abs().atan2(x.abs()) / FRAC_PI_2)
    } else {
        (3u8, x.abs().atan2(y.abs()) / FRAC_PI_2)
    };

    let octant = if z < 0.0 { 5 } else { 1 } + q;
    let m = x.abs().max(y.abs()).max(z.abs());
    let (xp, yp, zp) = (x / m, y / m, z / m);
    let r_xy = xp.hypot(yp);
    let norm = r_xy.hypot(zp);
    let s = (r_xy / norm) / (1.0 + (zp.abs() / norm)).sqrt();
    Ok(encode_from_uv(octant, s * t, s * (1.0 - t), precision))
}

/// Decodes a Hexzone code to its deterministic centroid unit-sphere vector `(x, y, z)`.
#[must_use = "this returns a Result containing the decoded (x, y, z) centroid"]
pub fn to_xyz(code: &str) -> Result<(f64, f64, f64), HexzoneError> {
    let bytes = normalize_bytes(code)?;
    let octant = bytes[0] - b'0';
    let (u, v) = decode_local_point(&bytes, 1.0 / 3.0, 1.0 / 3.0);
    Ok(inverse_xyz(octant, u, v))
}

/// Returns the 3 corner vertices of a zone as `(lat, lon)` degrees, unclosed,
/// counter-clockwise viewed from outside, starting at the local apex.
///
/// Longitudes lie in the closed interval `[-180, 180]`.
#[must_use = "this returns a Result containing the zone corner coordinates"]
pub fn bounds(code: &str) -> Result<[(f64, f64); 3], HexzoneError> {
    let bytes = normalize_bytes(code)?;
    let (octant, [v0, v1, v2]) = bounds_uv(&bytes);
    Ok([
        inverse_lat_lon(octant, v0.0, v0.1),
        inverse_lat_lon(octant, v1.0, v1.1),
        inverse_lat_lon(octant, v2.0, v2.1),
    ])
}

/// Returns the 3 corner vertices of a zone as unit-sphere `(x, y, z)` vectors,
/// unclosed, counter-clockwise viewed from outside, starting at the local apex.
#[must_use = "this returns a Result containing the zone corner vectors"]
pub fn bounds_xyz(code: &str) -> Result<[(f64, f64, f64); 3], HexzoneError> {
    let bytes = normalize_bytes(code)?;
    let (octant, [v0, v1, v2]) = bounds_uv(&bytes);
    Ok([
        inverse_xyz(octant, v0.0, v0.1),
        inverse_xyz(octant, v1.0, v1.1),
        inverse_xyz(octant, v2.0, v2.1),
    ])
}

/// Returns `3 * segments_per_edge` unclosed `(lat, lon)` boundary vertices sampled
/// linearly in octant `(u, v)` space, counter-clockwise starting at the local apex.
#[must_use = "this returns a Result containing the sampled boundary coordinates"]
pub fn boundary(code: &str, segments_per_edge: usize) -> Result<Vec<(f64, f64)>, HexzoneError> {
    let bytes = normalize_bytes(code)?;
    let (octant, points) = boundary_uv(&bytes, segments_per_edge)?;
    Ok(points
        .into_iter()
        .map(|(u, v)| inverse_lat_lon(octant, u, v))
        .collect())
}

/// Returns `3 * segments_per_edge` unclosed unit-sphere `(x, y, z)` boundary vertices
/// sampled linearly in octant `(u, v)` space, counter-clockwise starting at the local apex.
#[must_use = "this returns a Result containing the sampled boundary vectors"]
pub fn boundary_xyz(
    code: &str,
    segments_per_edge: usize,
) -> Result<Vec<(f64, f64, f64)>, HexzoneError> {
    let bytes = normalize_bytes(code)?;
    let (octant, points) = boundary_uv(&bytes, segments_per_edge)?;
    Ok(points
        .into_iter()
        .map(|(u, v)| inverse_xyz(octant, u, v))
        .collect())
}
