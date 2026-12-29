//! Hexzone: a hierarchical, base-16 spherical zoning system.
//!
//! This crate implements the Hexzone specification ([`SPEC_VERSION`]) directly
//! using only the Rust standard library (`std`-only, zero runtime dependencies),
//! native IEEE 754 `f64` math, and exact `u64` compact integer packing for
//! precisions `1..=16`.

#![forbid(unsafe_code)]
#![deny(missing_docs)]

mod codec;
mod error;
mod geometry;
mod neighbors;

pub use codec::{format, from_int, is_valid, normalize, to_int, to_uri};
pub use error::HexzoneError;
pub use geometry::{
    boundary, boundary_xyz, bounds, bounds_xyz, decode, encode, from_lat_lon, from_xyz, to_lat_lon,
    to_xyz,
};
pub use neighbors::{all_neighbors, children, edge_neighbors, parent, vertex_neighbors};

/// Normative Hexzone specification version implemented by this crate.
pub const SPEC_VERSION: &str = "1.0.0-rc.1";
