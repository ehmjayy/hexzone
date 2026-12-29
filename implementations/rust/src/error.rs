use core::fmt;

/// Error returned when a Hexzone input fails validation.
#[non_exhaustive]
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub enum HexzoneError {
    /// Input code failed normalization or syntax validation.
    InvalidCode(&'static str),
    /// Precision must be an integer greater than or equal to 1.
    InvalidPrecision(usize),
    /// Latitude must be finite and within `[-90, 90]`.
    InvalidLatitude,
    /// Longitude must be finite and within `[-180, 180]`.
    InvalidLongitude,
    /// Cartesian vector components must be finite and not all zero.
    InvalidVector(&'static str),
    /// Segment count per edge must be greater than or equal to 1.
    InvalidSegments(usize),
    /// Normalized code exceeds the 16-digit `u64` packing limit.
    CodeTooLong(usize),
    /// Integer cannot represent a valid precision `1..=16` Hexzone code.
    InvalidInteger(u64),
}

impl fmt::Display for HexzoneError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::InvalidCode(reason) => write!(f, "invalid Hexzone code: {reason}"),
            Self::InvalidPrecision(p) => write!(f, "precision must be >= 1, got {p}"),
            Self::InvalidLatitude => write!(f, "latitude must be finite and within [-90, 90]"),
            Self::InvalidLongitude => write!(f, "longitude must be finite and within [-180, 180]"),
            Self::InvalidVector(reason) => write!(f, "invalid Cartesian vector: {reason}"),
            Self::InvalidSegments(n) => write!(f, "segments_per_edge must be >= 1, got {n}"),
            Self::CodeTooLong(len) => {
                write!(f, "code length {len} exceeds maximum of 16 for u64 packing")
            }
            Self::InvalidInteger(n) => {
                write!(f, "integer {n} is not a valid Hexzone u64 identifier")
            }
        }
    }
}

impl core::error::Error for HexzoneError {}
