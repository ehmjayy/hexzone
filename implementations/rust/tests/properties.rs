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
    assert_eq!(SPEC_VERSION, "0.1.2");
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
