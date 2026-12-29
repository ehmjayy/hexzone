"""Hexzone v1 reference Python implementation (standard library only)."""

from __future__ import annotations

from ._codec import format, from_int, is_valid, normalize, to_int, to_uri
from ._geometry import (
    boundary,
    boundary_xyz,
    bounds,
    bounds_xyz,
    decode,
    encode,
    from_lat_lon,
    from_xyz,
    to_lat_lon,
    to_xyz,
)
from ._neighbors import (
    all_neighbors,
    children,
    edge_neighbors,
    parent,
    vertex_neighbors,
)

__version__ = "1.0.0rc1"  # x-release-please-version
SPEC_VERSION = "1.0.0-rc.1"

__all__ = [
    "SPEC_VERSION",
    "__version__",
    "all_neighbors",
    "boundary",
    "boundary_xyz",
    "bounds",
    "bounds_xyz",
    "children",
    "decode",
    "edge_neighbors",
    "encode",
    "format",
    "from_int",
    "from_lat_lon",
    "from_xyz",
    "is_valid",
    "normalize",
    "parent",
    "to_int",
    "to_lat_lon",
    "to_uri",
    "to_xyz",
    "vertex_neighbors",
]
