use hexzone::{
    all_neighbors, boundary, boundary_xyz, bounds, bounds_xyz, children, decode, edge_neighbors,
    encode, format, from_int, from_lat_lon, from_xyz, is_valid, normalize, parent, to_int,
    to_lat_lon, to_uri, to_xyz, vertex_neighbors, SPEC_VERSION,
};

fn sub(a: (f64, f64, f64), b: (f64, f64, f64)) -> (f64, f64, f64) {
    (a.0 - b.0, a.1 - b.1, a.2 - b.2)
}

fn cross(a: (f64, f64, f64), b: (f64, f64, f64)) -> (f64, f64, f64) {
    (
        a.1 * b.2 - a.2 * b.1,
        a.2 * b.0 - a.0 * b.2,
        a.0 * b.1 - a.1 * b.0,
    )
}

fn dot(a: (f64, f64, f64), b: (f64, f64, f64)) -> f64 {
    a.0 * b.0 + a.1 * b.1 + a.2 * b.2
}

#[test]
fn spec_version_is_populated() {
    assert_eq!(SPEC_VERSION, "1.0.0-rc.1");
}

#[test]
fn outward_ccw_normals_across_octants_and_depths() {
    for oct in 1..=8u8 {
        let root = oct.to_string();
        let mut codes = vec![root.clone()];
        for digit in b"0123456789abcdef" {
            let mut c = root.clone();
            c.push(*digit as char);
            codes.push(c);
        }
        codes.push(format!("{root}0f9a2b"));
        codes.push(format!("{root}55aa3c1d2e4f"));

        for code in codes {
            let [v0, v1, v2] = bounds_xyz(&code).unwrap();
            let centroid = to_xyz(&code).unwrap();
            let normal = cross(sub(v1, v0), sub(v2, v0));
            assert!(
                dot(normal, centroid) > 0.0,
                "expected outward CCW winding for {code}"
            );

            // n = 1 boundary must match bounds identically
            assert_eq!(boundary(&code, 1).unwrap(), bounds(&code).unwrap().to_vec());
            assert_eq!(
                boundary_xyz(&code, 1).unwrap(),
                bounds_xyz(&code).unwrap().to_vec()
            );
        }
    }
}

#[test]
fn u64_round_trip_and_boundaries() {
    let cases: &[(u64, &str)] = &[
        (0x1, "1"),
        (0x8, "8"),
        (0x001f_ffff_ffff_ffff, "1fffffffffffff"),
        (0x0020_0000_0000_0000, "20000000000000"),
        (0x1000_0000_0000_0000, "1000000000000000"),
        (0x8fff_ffff_ffff_ffff, "8fffffffffffffff"),
    ];
    for &(id, code) in cases {
        assert_eq!(from_int(id).unwrap(), code);
        assert_eq!(to_int(code).unwrap(), id);
    }

    assert!(from_int(0).is_err());
    for top in 9u64..=0xf {
        assert!(from_int(top).is_err());
        assert!(from_int(top << 60).is_err());
    }
    assert!(to_int("10000000000000000").is_err());
}

#[test]
fn neighbor_symmetry_and_counts() {
    for oct in 1..=8u8 {
        let code = oct.to_string();
        assert_eq!(parent(&code).unwrap(), None);
        assert_eq!(vertex_neighbors(&code).unwrap().len(), 3);
        assert_eq!(all_neighbors(&code).unwrap().len(), 6);
        assert_eq!(children(&code).unwrap().len(), 16);
    }

    let interior = "3a5c";
    assert_eq!(vertex_neighbors(interior).unwrap().len(), 9);
    assert_eq!(all_neighbors(interior).unwrap().len(), 12);

    for e in edge_neighbors(interior).unwrap() {
        assert!(
            edge_neighbors(&e).unwrap().contains(&interior.to_string()),
            "edge neighbor {e} must point back to {interior}"
        );
    }

    let corner = "1000";
    assert_eq!(vertex_neighbors(corner).unwrap().len(), 7);
    assert_eq!(all_neighbors(corner).unwrap().len(), 10);
}

#[test]
fn iterative_neighbors_handle_deep_codes() {
    let depth = 20_000usize;
    let mut west_edge = String::with_capacity(depth);
    west_edge.push('1');
    for _ in 1..depth {
        west_edge.push('0');
    }
    let [w, e, b] = edge_neighbors(&west_edge).unwrap();
    assert_eq!(w.len(), depth);
    assert_eq!(e.len(), depth);
    assert_eq!(b.len(), depth);
    assert!(w.starts_with('4'));
    assert!(w.ends_with('0'));

    let mut base_edge = String::with_capacity(depth);
    base_edge.push('3');
    for _ in 1..depth {
        base_edge.push('f');
    }
    let [_, _, across_equator] = edge_neighbors(&base_edge).unwrap();
    assert!(across_equator.starts_with('7'));
    assert_eq!(across_equator.len(), depth);
}

#[test]
fn encode_decode_and_formatting_helpers() {
    let code = encode(37.7749, -122.4194, 12).unwrap();
    assert_eq!(code, from_lat_lon(37.7749, -122.4194, 12).unwrap());
    assert_eq!(decode(&code).unwrap(), to_lat_lon(&code).unwrap());

    let (x, y, z) = to_xyz(&code).unwrap();
    assert_eq!(from_xyz(x, y, z, 12).unwrap(), code);

    let pretty = format(&code).unwrap();
    assert!(pretty.starts_with('\u{25B3}'));
    assert_eq!(normalize(&pretty).unwrap(), code);
    assert!(is_valid(&pretty));

    let uri = to_uri(&pretty).unwrap();
    assert_eq!(uri, format!("hexzone:{code}"));
    assert_eq!(normalize(&uri.to_uppercase()).unwrap(), code);

    // Reject duplicate prefixes and URI sub-components
    assert!(!is_valid("hexzone:△1a"));
    assert!(!is_valid("hexzone://1a"));
    assert!(!is_valid("hexzone:1a?x=1"));
    assert!(!is_valid("hexzone:1a#frag"));
    assert!(!is_valid("1a_2b"));
    assert!(!is_valid("1a\t2b"));
}

/// Deterministic xorshift64* PRNG so property tests remain dependency-free and reproducible.
struct Rng(u64);

impl Rng {
    fn next_u64(&mut self) -> u64 {
        let mut x = self.0;
        x ^= x >> 12;
        x ^= x << 25;
        x ^= x >> 27;
        self.0 = x;
        x.wrapping_mul(0x2545_f491_4f6c_dd1d)
    }

    fn next_f64(&mut self) -> f64 {
        (self.next_u64() >> 11) as f64 / ((1u64 << 53) as f64)
    }

    fn random_code(&mut self, precision: usize) -> String {
        const HEX: &[u8; 16] = b"0123456789abcdef";
        let mut out = String::with_capacity(precision);
        out.push((b'1' + (self.next_u64() % 8) as u8) as char);
        for _ in 1..precision {
            out.push(HEX[(self.next_u64() % 16) as usize] as char);
        }
        out
    }
}

#[test]
fn fr4_prefix_containment_and_fr5_monotonic_precision() {
    let mut rng = Rng(0x1234_5678_9abc_def0);
    for _ in 0..200 {
        let lat = -89.9 + rng.next_f64() * 179.8;
        let lon = -180.0 + rng.next_f64() * 360.0;
        let full = from_lat_lon(lat, lon, 16).unwrap();
        let mut prev_err = f64::INFINITY;
        for p in 1..=16 {
            let prefix = from_lat_lon(lat, lon, p).unwrap();
            assert_eq!(
                prefix,
                full[..p],
                "FR-4 prefix mismatch at p={p} for ({lat}, {lon})"
            );
            let (clat, clon) = to_lat_lon(&prefix).unwrap();
            let err = (clat - lat).hypot((clon - lon) * lat.to_radians().cos().max(0.05));
            assert!(
                p == 1 || err <= prev_err + 1e-1 || err <= 1e-6,
                "FR-5 error sanity failed at p={p}: prev={prev_err}, cur={err}"
            );
            prev_err = err;
        }
    }
}

#[test]
fn randomized_centroid_round_trips_p1_to_p16() {
    let mut rng = Rng(0xfeed_face_cafe_babe);
    for p in 1..=16 {
        for _ in 0..20 {
            let code = rng.random_code(p);
            let (lat, lon) = to_lat_lon(&code).unwrap();
            assert_eq!(
                from_lat_lon(lat, lon, p).unwrap(),
                code,
                "lat/lon centroid round-trip failed for {code}"
            );
            let (x, y, z) = to_xyz(&code).unwrap();
            assert!(((x * x + y * y + z * z).sqrt() - 1.0).abs() <= 1e-14);
            assert_eq!(
                from_xyz(x, y, z, p).unwrap(),
                code,
                "xyz centroid round-trip failed for {code}"
            );
        }
    }
}

#[test]
fn exhaustive_p2_neighbor_degrees_and_reciprocity() {
    let mut corner_count = 0usize;
    let mut interior_count = 0usize;
    for oct in 1..=8u8 {
        let root = oct.to_string();
        for code in children(&root).unwrap() {
            let edges = edge_neighbors(&code).unwrap();
            let verts = vertex_neighbors(&code).unwrap();
            let all = all_neighbors(&code).unwrap();
            if code.ends_with('0') || code.ends_with('9') || code.ends_with('f') {
                assert_eq!(verts.len(), 7, "corner {code}");
                assert_eq!(all.len(), 10, "corner {code}");
                corner_count += 1;
            } else {
                assert_eq!(verts.len(), 9, "interior {code}");
                assert_eq!(all.len(), 12, "interior {code}");
                interior_count += 1;
            }
            for nb in &edges {
                assert!(edge_neighbors(nb).unwrap().contains(&code));
            }
            for nb in &verts {
                assert!(vertex_neighbors(nb).unwrap().contains(&code));
            }
            for nb in &all {
                assert!(all_neighbors(nb).unwrap().contains(&code));
            }
        }
    }
    assert_eq!(corner_count, 24);
    assert_eq!(interior_count, 104);
}

#[test]
fn high_precision_and_overflow_guards() {
    for p in [17usize, 20, 24] {
        let code = from_lat_lon(37.7749, -122.4194, p).unwrap();
        assert_eq!(code.len(), p);
        assert!(is_valid(&code));
        let (lat, lon) = to_lat_lon(&code).unwrap();
        assert!((lat - 37.7749).abs() < 1e-6);
        assert!((lon - (-122.4194)).abs() < 1e-6);
        let (x, y, z) = to_xyz(&code).unwrap();
        assert!(((x * x + y * y + z * z).sqrt() - 1.0).abs() <= 1e-14);
        assert_eq!(from_xyz(x, y, z, p).unwrap().len(), p);
    }

    assert!(boundary("1", usize::MAX).is_err());
    assert!(boundary_xyz("1", usize::MAX).is_err());
    assert!(boundary("1", (usize::MAX / 3) + 1).is_err());
    assert!(boundary_xyz("1", (usize::MAX / 3) + 1).is_err());
}

#[test]
fn error_implements_hash_and_boundary_stress() {
    use std::collections::HashSet;
    let mut set = HashSet::new();
    set.insert(hexzone::from_lat_lon(91.0, 0.0, 4).unwrap_err());
    set.insert(hexzone::from_lat_lon(0.0, 181.0, 4).unwrap_err());
    assert_eq!(set.len(), 2);

    let boundary_lons = [-180.0f64, -90.0, 0.0, 90.0, 180.0];
    for lon in boundary_lons {
        for delta in [-1e-15f64, -1e-12, 0.0, 1e-12, 1e-15] {
            let l = (lon + delta).clamp(-180.0, 180.0);
            for lat in [-90.0, -45.0, 0.0, 45.0, 90.0] {
                let code = from_lat_lon(lat, l, 16).unwrap();
                assert_eq!(code.len(), 16);
                assert!(is_valid(&code));
            }
        }
    }

    let scales = [
        f64::MIN_POSITIVE,
        1e-300,
        1e-150,
        1.0,
        1e150,
        1e300,
        f64::MAX / 2.0,
    ];
    for s in scales {
        let code = from_xyz(s, -s, s, 12).unwrap();
        assert_eq!(code.len(), 12);
        assert!(is_valid(&code));
        assert_eq!(from_xyz(0.0, 0.0, s, 8).unwrap(), "10000000");
        assert_eq!(from_xyz(0.0, 0.0, -s, 8).unwrap(), "50000000");
    }
}
