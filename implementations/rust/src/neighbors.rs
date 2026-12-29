use std::collections::BTreeSet;

use crate::codec::{hex_byte, normalize_bytes};
use crate::error::HexzoneError;
use crate::geometry::{digit_rc, parity};

#[inline]
fn bytes_to_ascii_string(bytes: Vec<u8>) -> String {
    String::from_utf8(bytes).expect("canonical Hexzone bytes are valid ASCII")
}

/// Computes the neighbor across `edge` (`0 = west`, `1 = east`, `2 = base`) iteratively.
fn neighbor_bytes(code: &[u8], edge: u8) -> Vec<u8> {
    let len = code.len();
    let mut out = code.to_vec();

    // Prefix lengths where every subdivision digit lies on the octant west/east edge.
    // Checking idx <= west_end replaces the recursive "all(c_k == 0 for k in parent[1:])" check.
    let mut west_end = 1usize;
    if edge == 0 {
        while west_end < len {
            let (_, c) = digit_rc(code[west_end]);
            if c != 0 {
                break;
            }
            west_end += 1;
        }
    }

    let mut east_end = 1usize;
    if edge == 1 {
        while east_end < len {
            let (r, c) = digit_rc(code[east_end]);
            if c != 2 * r {
                break;
            }
            east_end += 1;
        }
    }

    let mut idx = len - 1;
    loop {
        if idx == 0 {
            let oct = out[0] - b'0';
            let next_oct = match edge {
                0 => {
                    if oct == 1 {
                        4
                    } else if oct == 5 {
                        8
                    } else {
                        oct - 1
                    }
                }
                1 => {
                    if oct == 4 {
                        1
                    } else if oct == 8 {
                        5
                    } else {
                        oct + 1
                    }
                }
                _ => {
                    if oct <= 4 {
                        oct + 4
                    } else {
                        oct - 4
                    }
                }
            };
            out[0] = b'0' + next_oct;
            return out;
        }

        let (r, c) = digit_rc(out[idx]);
        let d = r * r + c;

        match edge {
            0 => {
                if c > 0 {
                    out[idx] = hex_byte(d - 1);
                    return out;
                }
                let nr = if idx <= west_end { r } else { 3 - r };
                out[idx] = hex_byte(nr * nr + 2 * nr);
                idx -= 1;
            }
            1 => {
                if c < 2 * r {
                    out[idx] = hex_byte(d + 1);
                    return out;
                }
                let nr = if idx <= east_end { r } else { 3 - r };
                out[idx] = hex_byte(nr * nr);
                idx -= 1;
            }
            _ => {
                if c & 1 == 0 {
                    if r < 3 {
                        out[idx] = hex_byte((r + 1) * (r + 1) + c + 1);
                        return out;
                    }
                    // Base edge across parents keeps the same digit and climbs to the parent.
                    idx -= 1;
                } else {
                    out[idx] = hex_byte((r - 1) * (r - 1) + c - 1);
                    return out;
                }
            }
        }
    }
}

#[inline]
fn ccw_edges(code: &[u8]) -> [u8; 3] {
    if parity(code) == 0 {
        [0, 2, 1]
    } else {
        [1, 2, 0]
    }
}

fn collect_all_neighbors(code: &[u8]) -> BTreeSet<Vec<u8>> {
    const ENTERED: [u8; 3] = [1, 0, 2];
    let mut all_set = BTreeSet::new();

    for start_edge in 0u8..3u8 {
        let mut curr = code.to_vec();
        let mut out_edge = start_edge;
        loop {
            let nxt = neighbor_bytes(&curr, out_edge);
            if nxt.as_slice() == code {
                break;
            }
            let entered = ENTERED[out_edge as usize];
            let ring = ccw_edges(&nxt);
            let pos = if ring[0] == entered {
                0
            } else if ring[1] == entered {
                1
            } else {
                2
            };
            all_set.insert(nxt.clone());
            curr = nxt;
            out_edge = ring[(pos + 1) % 3];
        }
    }

    all_set
}

/// Returns the parent zone code, or `None` for precision-1 octants.
#[must_use = "this returns a Result containing the optional parent code"]
pub fn parent(code: &str) -> Result<Option<String>, HexzoneError> {
    let bytes = normalize_bytes(code)?;
    if bytes.len() == 1 {
        return Ok(None);
    }
    let mut parent_bytes = bytes;
    parent_bytes.pop();
    Ok(Some(bytes_to_ascii_string(parent_bytes)))
}

/// Returns the 16 child zone codes in ascending `0..=f` order.
#[must_use = "this returns a Result containing the 16 child codes"]
pub fn children(code: &str) -> Result<[String; 16], HexzoneError> {
    let bytes = normalize_bytes(code)?;
    Ok(core::array::from_fn(|d| {
        let mut out = String::with_capacity(bytes.len() + 1);
        for &b in &bytes {
            out.push(b as char);
        }
        out.push(hex_byte(d as u8) as char);
        out
    }))
}

/// Returns the 3 edge-adjacent neighbor codes in local `[west, east, base]` order.
#[must_use = "this returns a Result containing the edge neighbors"]
pub fn edge_neighbors(code: &str) -> Result<[String; 3], HexzoneError> {
    let bytes = normalize_bytes(code)?;
    Ok([
        bytes_to_ascii_string(neighbor_bytes(&bytes, 0)),
        bytes_to_ascii_string(neighbor_bytes(&bytes, 1)),
        bytes_to_ascii_string(neighbor_bytes(&bytes, 2)),
    ])
}

/// Returns vertex-only neighbor codes (excluding edge neighbors), lexicographically sorted.
#[must_use = "this returns a Result containing the vertex neighbors"]
pub fn vertex_neighbors(code: &str) -> Result<Vec<String>, HexzoneError> {
    let bytes = normalize_bytes(code)?;
    let edges = [
        neighbor_bytes(&bytes, 0),
        neighbor_bytes(&bytes, 1),
        neighbor_bytes(&bytes, 2),
    ];
    let mut all_set = collect_all_neighbors(&bytes);
    for edge in &edges {
        all_set.remove(edge);
    }
    Ok(all_set.into_iter().map(bytes_to_ascii_string).collect())
}

/// Returns the union of edge and vertex neighbor codes, lexicographically sorted.
#[must_use = "this returns a Result containing all neighbors"]
pub fn all_neighbors(code: &str) -> Result<Vec<String>, HexzoneError> {
    let bytes = normalize_bytes(code)?;
    Ok(collect_all_neighbors(&bytes)
        .into_iter()
        .map(bytes_to_ascii_string)
        .collect())
}
