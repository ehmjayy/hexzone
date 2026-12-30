mod support;

use std::collections::BTreeSet;
use std::fs;
use std::path::PathBuf;

use support::Json;

fn is_semver(value: &str) -> bool {
    let (core, pre) = match value.split_once('-') {
        Some((c, p)) => (c, Some(p)),
        None => (value, None),
    };
    let mut parts = core.split('.');
    let valid_core = parts.clone().count() == 3
        && parts.all(|part| !part.is_empty() && part.bytes().all(|b| b.is_ascii_digit()));
    let valid_pre = match pre {
        None => true,
        Some(p) => {
            !p.is_empty()
                && p.bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b == b'.' || b == b'-')
        }
    };
    valid_core && valid_pre
}

fn assert_vector_header(data: &Json, name: &str) {
    assert_eq!(
        data.get("schema_version").as_str(),
        "1.0",
        "{name}: unexpected schema_version"
    );
    let spec_version = data.get("spec_version").as_str();
    assert!(
        is_semver(spec_version),
        "{name}: spec_version is not valid semver: {spec_version:?}"
    );
}

fn load_vector(name: &str) -> Json {
    let mut path = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    path.push("..");
    path.push("..");
    path.push("test-vectors");
    path.push(name);
    let content = fs::read_to_string(&path)
        .unwrap_or_else(|e| panic!("failed to read {}: {e}", path.display()));
    let data =
        Json::parse(&content).unwrap_or_else(|e| panic!("failed to parse {}: {e}", path.display()));
    assert_vector_header(&data, name);
    data
}

fn assert_non_negative_zero(val: f64, label: &str) {
    if val == 0.0 {
        assert!(val.is_sign_positive(), "{label}: expected +0.0, got -0.0");
    }
}

fn assert_lat_lon_close(
    got: (f64, f64),
    expected: (f64, f64),
    tol: f64,
    no_neg_zero: bool,
    max_lat: &mut f64,
    max_lon: &mut f64,
    label: &str,
) {
    let dlat = (got.0 - expected.0).abs();
    let dlon = (got.1 - expected.1).abs();
    *max_lat = max_lat.max(dlat);
    *max_lon = max_lon.max(dlon);
    assert!(
        dlat <= tol,
        "{label}: lat delta {dlat:e} exceeds {tol:e} (got {}, expected {})",
        got.0,
        expected.0
    );
    assert!(
        dlon <= tol,
        "{label}: lon delta {dlon:e} exceeds {tol:e} (got {}, expected {})",
        got.1,
        expected.1
    );
    if no_neg_zero {
        assert_non_negative_zero(got.0, &format!("{label}.lat"));
        assert_non_negative_zero(got.1, &format!("{label}.lon"));
    }
}

fn assert_xyz_close(
    got: (f64, f64, f64),
    expected: (f64, f64, f64),
    tol: f64,
    no_neg_zero: bool,
    max_xyz: &mut f64,
    label: &str,
) {
    let dx = (got.0 - expected.0).abs();
    let dy = (got.1 - expected.1).abs();
    let dz = (got.2 - expected.2).abs();
    let d = dx.max(dy).max(dz);
    *max_xyz = max_xyz.max(d);
    assert!(
        d <= tol,
        "{label}: xyz delta {d:e} exceeds {tol:e} (got {got:?}, expected {expected:?})"
    );
    if no_neg_zero {
        assert_non_negative_zero(got.0, &format!("{label}.x"));
        assert_non_negative_zero(got.1, &format!("{label}.y"));
        assert_non_negative_zero(got.2, &format!("{label}.z"));
    }
}

fn pair_from_json(node: &Json) -> (f64, f64) {
    let arr = node.as_array();
    (arr[0].as_f64(), arr[1].as_f64())
}

fn triple_from_json(node: &Json) -> (f64, f64, f64) {
    let arr = node.as_array();
    (arr[0].as_f64(), arr[1].as_f64(), arr[2].as_f64())
}

fn no_neg_zero_flag(node: &Json) -> bool {
    node.as_object()
        .get("assert_no_negative_zero")
        .map(Json::as_bool)
        .unwrap_or(false)
}

#[test]
fn canonical_coordinates() {
    let data = load_vector("coordinates.json");
    let tolerances = data.get("tolerances");
    let lat_lon_tol = tolerances.get("lat_lon_deg").as_f64();
    let xyz_tol = tolerances.get("xyz").as_f64();
    let mut precisions_ll = BTreeSet::new();
    let mut precisions_xyz = BTreeSet::new();

    for case in data.get("from_lat_lon").as_array() {
        let lat = case.get("lat").as_f64();
        let lon = case.get("lon").as_f64();
        let p = case.get("precision").as_usize_strict().unwrap();
        let expected = case.get("expected").as_str();
        let desc = case.get("description").as_str();
        precisions_ll.insert(p);

        let got = hexzone::from_lat_lon(lat, lon, p)
            .unwrap_or_else(|e| panic!("from_lat_lon failed on '{desc}': {e}"));
        assert_eq!(got, expected, "from_lat_lon mismatch on '{desc}'");
        assert_eq!(
            hexzone::encode(lat, lon, p).unwrap(),
            expected,
            "encode alias mismatch on '{desc}'"
        );
    }

    for case in data.get("from_xyz").as_array() {
        let x = case.get("x").as_f64();
        let y = case.get("y").as_f64();
        let z = case.get("z").as_f64();
        let p = case.get("precision").as_usize_strict().unwrap();
        let expected = case.get("expected").as_str();
        let desc = case.get("description").as_str();
        precisions_xyz.insert(p);

        let got = hexzone::from_xyz(x, y, z, p)
            .unwrap_or_else(|e| panic!("from_xyz failed on '{desc}': {e}"));
        assert_eq!(got, expected, "from_xyz mismatch on '{desc}'");
    }

    let expected_precisions: BTreeSet<usize> = (1..=16).collect();
    assert!(expected_precisions.is_subset(&precisions_ll));
    assert!(expected_precisions.is_subset(&precisions_xyz));

    let mut max_lat = 0.0f64;
    let mut max_lon = 0.0f64;
    for case in data.get("to_lat_lon").as_array() {
        let code = case.get("code").as_str();
        let expected = pair_from_json(case.get("expected"));
        let desc = case.get("description").as_str();
        let got = hexzone::to_lat_lon(code)
            .unwrap_or_else(|e| panic!("to_lat_lon failed on '{desc}': {e}"));
        assert_lat_lon_close(
            got,
            expected,
            lat_lon_tol,
            no_neg_zero_flag(case),
            &mut max_lat,
            &mut max_lon,
            desc,
        );
        assert_eq!(
            hexzone::decode(code).unwrap(),
            got,
            "decode alias mismatch on '{desc}'"
        );
    }

    let mut max_xyz = 0.0f64;
    for case in data.get("to_xyz").as_array() {
        let code = case.get("code").as_str();
        let expected = triple_from_json(case.get("expected"));
        let desc = case.get("description").as_str();
        let got =
            hexzone::to_xyz(code).unwrap_or_else(|e| panic!("to_xyz failed on '{desc}': {e}"));
        assert_xyz_close(
            got,
            expected,
            xyz_tol,
            no_neg_zero_flag(case),
            &mut max_xyz,
            desc,
        );
    }

    eprintln!("coordinates.json max deltas: lat={max_lat:.3e} lon={max_lon:.3e} xyz={max_xyz:.3e}");
}

#[test]
fn canonical_geometry() {
    let data = load_vector("geometry.json");
    let tolerances = data.get("tolerances");
    let lat_lon_tol = tolerances.get("lat_lon_deg").as_f64();
    let xyz_tol = tolerances.get("xyz").as_f64();
    let mut max_lat = 0.0f64;
    let mut max_lon = 0.0f64;
    let mut max_xyz = 0.0f64;

    for case in data.get("bounds").as_array() {
        let code = case.get("code").as_str();
        let expected = case.get("expected").as_array();
        let desc = case.get("description").as_str();
        let got =
            hexzone::bounds(code).unwrap_or_else(|e| panic!("bounds failed on '{desc}': {e}"));
        for (idx, exp) in expected.iter().enumerate() {
            assert_lat_lon_close(
                got[idx],
                pair_from_json(exp),
                lat_lon_tol,
                no_neg_zero_flag(case),
                &mut max_lat,
                &mut max_lon,
                &format!("{desc}[{idx}]"),
            );
        }
    }

    for case in data.get("bounds_xyz").as_array() {
        let code = case.get("code").as_str();
        let expected = case.get("expected").as_array();
        let desc = case.get("description").as_str();
        let got = hexzone::bounds_xyz(code)
            .unwrap_or_else(|e| panic!("bounds_xyz failed on '{desc}': {e}"));
        for (idx, exp) in expected.iter().enumerate() {
            assert_xyz_close(
                got[idx],
                triple_from_json(exp),
                xyz_tol,
                no_neg_zero_flag(case),
                &mut max_xyz,
                &format!("{desc}[{idx}]"),
            );
        }
    }

    for case in data.get("boundary").as_array() {
        let code = case.get("code").as_str();
        let n = case.get("segments_per_edge").as_usize_strict().unwrap();
        let expected = case.get("expected").as_array();
        let desc = case.get("description").as_str();
        let got = hexzone::boundary(code, n)
            .unwrap_or_else(|e| panic!("boundary failed on '{desc}': {e}"));
        assert_eq!(
            got.len(),
            expected.len(),
            "boundary length mismatch on '{desc}'"
        );
        for (idx, exp) in expected.iter().enumerate() {
            assert_lat_lon_close(
                got[idx],
                pair_from_json(exp),
                lat_lon_tol,
                no_neg_zero_flag(case),
                &mut max_lat,
                &mut max_lon,
                &format!("{desc}[{idx}]"),
            );
        }
    }

    for case in data.get("boundary_xyz").as_array() {
        let code = case.get("code").as_str();
        let n = case.get("segments_per_edge").as_usize_strict().unwrap();
        let expected = case.get("expected").as_array();
        let desc = case.get("description").as_str();
        let got = hexzone::boundary_xyz(code, n)
            .unwrap_or_else(|e| panic!("boundary_xyz failed on '{desc}': {e}"));
        assert_eq!(
            got.len(),
            expected.len(),
            "boundary_xyz length mismatch on '{desc}'"
        );
        for (idx, exp) in expected.iter().enumerate() {
            assert_xyz_close(
                got[idx],
                triple_from_json(exp),
                xyz_tol,
                no_neg_zero_flag(case),
                &mut max_xyz,
                &format!("{desc}[{idx}]"),
            );
        }
    }

    for pair in data.get("shared_edge_pairs").as_array() {
        let a = pair.get("a").as_str();
        let b = pair.get("b").as_str();
        let n = pair.get("segments_per_edge").as_usize_strict().unwrap();
        let desc = pair.get("description").as_str();
        let ring_a = hexzone::boundary_xyz(a, n).unwrap();
        let ring_b = hexzone::boundary_xyz(b, n).unwrap();

        let mut matches = 0usize;
        for ea in 0..3 {
            for eb in 0..3 {
                let mut ok = true;
                for k in 0..=n {
                    let pa = ring_a[(ea * n + k) % (3 * n)];
                    let pb = ring_b[(eb * n + (n - k)) % (3 * n)];
                    if (pa.0 - pb.0).abs() > xyz_tol
                        || (pa.1 - pb.1).abs() > xyz_tol
                        || (pa.2 - pb.2).abs() > xyz_tol
                    {
                        ok = false;
                        break;
                    }
                }
                if ok {
                    matches += 1;
                }
            }
        }
        assert_eq!(
            matches, 1,
            "shared edge opposite-direction symmetry mismatch on '{desc}' ({a} vs {b})"
        );
    }

    eprintln!("geometry.json max deltas: lat={max_lat:.3e} lon={max_lon:.3e} xyz={max_xyz:.3e}");
}

#[test]
fn canonical_neighbors() {
    let data = load_vector("neighbors.json");

    for case in data.get("parent").as_array() {
        let code = case.get("code").as_str();
        let desc = case.get("description").as_str();
        let expected = match case.get("expected") {
            Json::Null => None,
            Json::String(s) => Some(s.as_str()),
            other => panic!("unexpected parent expected value on '{desc}': {other:?}"),
        };
        let got =
            hexzone::parent(code).unwrap_or_else(|e| panic!("parent failed on '{desc}': {e}"));
        assert_eq!(got.as_deref(), expected, "parent mismatch on '{desc}'");
    }

    for case in data.get("children").as_array() {
        let code = case.get("code").as_str();
        let desc = case.get("description").as_str();
        let expected: Vec<&str> = case
            .get("expected")
            .as_array()
            .iter()
            .map(Json::as_str)
            .collect();
        let got =
            hexzone::children(code).unwrap_or_else(|e| panic!("children failed on '{desc}': {e}"));
        let got_refs: Vec<&str> = got.iter().map(String::as_str).collect();
        assert_eq!(got_refs, expected, "children mismatch on '{desc}'");
    }

    for case in data.get("neighbors").as_array() {
        let code = case.get("code").as_str();
        let desc = case.get("description").as_str();
        let exp_edge: Vec<&str> = case
            .get("edge_neighbors")
            .as_array()
            .iter()
            .map(Json::as_str)
            .collect();
        let exp_vert: Vec<&str> = case
            .get("vertex_neighbors")
            .as_array()
            .iter()
            .map(Json::as_str)
            .collect();
        let exp_all: Vec<&str> = case
            .get("all_neighbors")
            .as_array()
            .iter()
            .map(Json::as_str)
            .collect();

        let got_edge = hexzone::edge_neighbors(code)
            .unwrap_or_else(|e| panic!("edge_neighbors failed on '{desc}': {e}"));
        let got_vert = hexzone::vertex_neighbors(code)
            .unwrap_or_else(|e| panic!("vertex_neighbors failed on '{desc}': {e}"));
        let got_all = hexzone::all_neighbors(code)
            .unwrap_or_else(|e| panic!("all_neighbors failed on '{desc}': {e}"));

        let edge_refs: Vec<&str> = got_edge.iter().map(String::as_str).collect();
        let vert_refs: Vec<&str> = got_vert.iter().map(String::as_str).collect();
        let all_refs: Vec<&str> = got_all.iter().map(String::as_str).collect();

        assert_eq!(edge_refs, exp_edge, "edge_neighbors mismatch on '{desc}'");
        assert_eq!(vert_refs, exp_vert, "vertex_neighbors mismatch on '{desc}'");
        assert_eq!(all_refs, exp_all, "all_neighbors mismatch on '{desc}'");
    }
}

#[test]
fn canonical_codec() {
    let data = load_vector("codec.json");
    let mut precisions_to_int = BTreeSet::new();
    let mut precisions_from_int = BTreeSet::new();

    for case in data.get("normalize").as_array() {
        let input = case.get("input").as_str();
        let expected = case.get("expected").as_str();
        let desc = case.get("description").as_str();
        assert_eq!(
            hexzone::normalize(input).unwrap(),
            expected,
            "normalize mismatch on '{desc}'"
        );
    }

    for case in data.get("is_valid").as_array() {
        let desc = case.get("description").as_str();
        let expected = case.get("expected").as_bool();
        if let Json::String(input) = case.get("input") {
            assert_eq!(
                hexzone::is_valid(input),
                expected,
                "is_valid mismatch on '{desc}'"
            );
        } else {
            // Non-string JSON inputs are statically prevented by Rust's &str parameter type
            assert!(!expected, "non-string input must be invalid on '{desc}'");
        }
    }

    for case in data.get("format").as_array() {
        let input = case.get("input").as_str();
        let expected = case.get("expected").as_str();
        let desc = case.get("description").as_str();
        assert_eq!(
            hexzone::format(input).unwrap(),
            expected,
            "format mismatch on '{desc}'"
        );
    }

    for case in data.get("to_uri").as_array() {
        let input = case.get("input").as_str();
        let expected = case.get("expected").as_str();
        let desc = case.get("description").as_str();
        assert_eq!(
            hexzone::to_uri(input).unwrap(),
            expected,
            "to_uri mismatch on '{desc}'"
        );
    }

    for case in data.get("to_int").as_array() {
        let code = case.get("code").as_str();
        let p = case.get("precision").as_usize_strict().unwrap();
        let expected: u64 = case.get("expected").as_str().parse().unwrap();
        let desc = case.get("description").as_str();
        precisions_to_int.insert(p);
        assert_eq!(
            hexzone::to_int(code).unwrap(),
            expected,
            "to_int mismatch on '{desc}'"
        );
    }

    for case in data.get("from_int").as_array() {
        let input: u64 = case.get("input").as_str().parse().unwrap();
        let p = case.get("precision").as_usize_strict().unwrap();
        let expected = case.get("expected").as_str();
        let desc = case.get("description").as_str();
        precisions_from_int.insert(p);
        assert_eq!(
            hexzone::from_int(input).unwrap(),
            expected,
            "from_int mismatch on '{desc}'"
        );
    }

    let expected_precisions: BTreeSet<usize> = (1..=16).collect();
    assert!(expected_precisions.is_subset(&precisions_to_int));
    assert!(expected_precisions.is_subset(&precisions_from_int));
}

#[test]
fn canonical_invalid() {
    let data = load_vector("invalid.json");

    for case in data.get("from_lat_lon").as_array() {
        let desc = case.get("description").as_str();
        let (Some(p), Some(lat), Some(lon)) = (
            case.get("precision").as_usize_strict(),
            case.get("lat").try_as_f64(),
            case.get("lon").try_as_f64(),
        ) else {
            // Non-numeric coordinates or non-usize precisions are rejected at compile time in Rust
            continue;
        };
        assert!(
            hexzone::from_lat_lon(lat, lon, p).is_err(),
            "from_lat_lon should reject '{desc}'"
        );
        assert!(
            hexzone::encode(lat, lon, p).is_err(),
            "encode should reject '{desc}'"
        );
    }

    for case in data.get("from_xyz").as_array() {
        let desc = case.get("description").as_str();
        let (Some(p), Some(x), Some(y), Some(z)) = (
            case.get("precision").as_usize_strict(),
            case.get("x").try_as_f64(),
            case.get("y").try_as_f64(),
            case.get("z").try_as_f64(),
        ) else {
            continue;
        };
        assert!(
            hexzone::from_xyz(x, y, z, p).is_err(),
            "from_xyz should reject '{desc}'"
        );
    }

    for case in data.get("boundary_segments").as_array() {
        let desc = case.get("description").as_str();
        let code = case.get("code").as_str();
        let Some(n) = case.get("segments_per_edge").as_usize_strict() else {
            continue;
        };
        assert!(
            hexzone::boundary(code, n).is_err(),
            "boundary should reject '{desc}'"
        );
        assert!(
            hexzone::boundary_xyz(code, n).is_err(),
            "boundary_xyz should reject '{desc}'"
        );
    }

    let apis: Vec<&str> = data
        .get("code_accepting_apis")
        .as_array()
        .iter()
        .map(Json::as_str)
        .collect();
    assert_eq!(
        apis.len(),
        16,
        "expected 16 code-accepting APIs in invalid.json"
    );

    for case in data.get("code_inputs").as_array() {
        let desc = case.get("description").as_str();
        let Json::String(code) = case.get("code") else {
            continue;
        };
        assert!(!hexzone::is_valid(code), "is_valid should reject '{desc}'");
        for api in &apis {
            let rejected = match *api {
                "to_lat_lon" => hexzone::to_lat_lon(code).is_err(),
                "decode" => hexzone::decode(code).is_err(),
                "to_xyz" => hexzone::to_xyz(code).is_err(),
                "bounds" => hexzone::bounds(code).is_err(),
                "bounds_xyz" => hexzone::bounds_xyz(code).is_err(),
                "boundary" => hexzone::boundary(code, 1).is_err(),
                "boundary_xyz" => hexzone::boundary_xyz(code, 1).is_err(),
                "parent" => hexzone::parent(code).is_err(),
                "children" => hexzone::children(code).is_err(),
                "edge_neighbors" => hexzone::edge_neighbors(code).is_err(),
                "vertex_neighbors" => hexzone::vertex_neighbors(code).is_err(),
                "all_neighbors" => hexzone::all_neighbors(code).is_err(),
                "format" => hexzone::format(code).is_err(),
                "to_uri" => hexzone::to_uri(code).is_err(),
                "normalize" => hexzone::normalize(code).is_err(),
                "to_int" => hexzone::to_int(code).is_err(),
                other => panic!("unhandled API '{other}' in invalid.json"),
            };
            assert!(rejected, "{api} should reject '{desc}'");
        }
    }

    for case in data.get("to_int").as_array() {
        let code = case.get("code").as_str();
        let desc = case.get("description").as_str();
        assert!(
            hexzone::to_int(code).is_err(),
            "to_int should reject '{desc}'"
        );
    }

    for case in data.get("from_int").as_array() {
        let desc = case.get("description").as_str();
        let Some(value) = case.get("input").as_u64_strict() else {
            // Non-u64 values (negatives, >= 2^64, floats, bools, strings) cannot fit in Rust u64
            continue;
        };
        assert!(
            hexzone::from_int(value).is_err(),
            "from_int should reject '{desc}' ({value:#x})"
        );
    }
}
