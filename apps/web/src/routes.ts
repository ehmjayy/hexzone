/**
 * Pure, framework-free routing and cross-document link resolution for the Hexzone website.
 */

import { SPEC_VERSION_TAG } from "./version.ts";

export type DocId = "concepts" | "spec" | "comparisons" | "requirements";
export type ResourceSectionId =
  | "overview"
  | "ts"
  | "python"
  | "rust"
  | "go"
  | "kotlin"
  | "test-vectors";

export type AppRoute =
  | { page: "explorer" }
  | { page: "docs"; docId: DocId }
  | { page: "resources"; section: ResourceSectionId };

export interface RouteMeta {
  path: string;
  title: string;
  description: string;
}

export const GITHUB_REPO_URL = "https://github.com/ehmjayy/hexzone";
export const GITHUB_BLOB_BASE = `${GITHUB_REPO_URL}/blob/main`;
export const GITHUB_TREE_BASE = `${GITHUB_REPO_URL}/tree/main`;

export const DOC_ROUTES: ReadonlyArray<{
  id: DocId;
  path: string;
  title: string;
  shortTitle: string;
  badge: string;
  repoPath: string;
  description: string;
}> = [
  {
    id: "concepts",
    path: "/docs",
    title: "Concepts & Visual Guide",
    shortTitle: "Concepts",
    badge: "Guide",
    repoPath: "docs/CONCEPTS.md",
    description:
      "Intuitive walkthrough of Hexzone's 8 spherical octants, 4×4 triangular subdivision, vertical mirror, progressive zoom, and 5-5-2 grouping.",
  },
  {
    id: "spec",
    path: "/docs/spec",
    title: `Hexzone Specification (${SPEC_VERSION_TAG})`,
    shortTitle: "Specification",
    badge: SPEC_VERSION_TAG,
    repoPath: "SPEC.md",
    description:
      `Normative ${SPEC_VERSION_TAG} mathematical specification covering octant geometry, Collignon equal-area projection, encoding format, conversions, bounds, and neighbors.`,
  },
  {
    id: "comparisons",
    path: "/docs/comparisons",
    title: "Prior Art & Comparisons",
    shortTitle: "Comparisons",
    badge: "Analysis",
    repoPath: "docs/COMPARISONS.md",
    description:
      "Comparison of Hexzone against HTM, QTM, S2, H3, Geohash, Plus Codes, and what3words, plus Earth scale estimates by precision.",
  },
  {
    id: "requirements",
    path: "/docs/requirements",
    title: "Requirements & Decisions Log",
    shortTitle: "Requirements",
    badge: "RFC 2119",
    repoPath: "REQUIREMENTS.md",
    description:
      "Functional and non-functional requirements (FR-1..FR-15, NFR-1..NFR-6), verification criteria, and all 11 resolved design decisions.",
  },
];

export const RESOURCE_ROUTES: ReadonlyArray<{
  id: ResourceSectionId;
  path: string;
  title: string;
  shortTitle: string;
  badge: string;
  repoPath: string | null;
  description: string;
}> = [
  {
    id: "overview",
    path: "/resources",
    title: "Developer Resources & Tools",
    shortTitle: "Overview & Tools",
    badge: "Hub",
    repoPath: null,
    description:
      "Interactive Hexzone code converter, Earth precision scale table, official implementations, and canonical test vectors.",
  },
  {
    id: "ts",
    path: "/resources/ts",
    title: "TypeScript SDK",
    shortTitle: "TypeScript SDK",
    badge: "Browser & Node",
    repoPath: "implementations/ts/README.md",
    description:
      `Zero-dependency, browser-safe TypeScript implementation of the Hexzone ${SPEC_VERSION_TAG} specification.`,
  },
  {
    id: "python",
    path: "/resources/python",
    title: "Python Reference",
    shortTitle: "Python Reference",
    badge: "Python 3.10+",
    repoPath: "implementations/python/README.md",
    description:
      "Zero-dependency Python standard library reference implementation passing 39/39 unit tests and all canonical vectors.",
  },
  {
    id: "rust",
    path: "/resources/rust",
    title: "Rust SDK",
    shortTitle: "Rust SDK",
    badge: "Zero-dep",
    repoPath: "implementations/rust/README.md",
    description:
      "Zero-dependency pure Rust implementation with native f64 math, u64 packing, iterative neighbor walks, and typed Result errors.",
  },
  {
    id: "go",
    path: "/resources/go",
    title: "Go SDK",
    shortTitle: "Go SDK",
    badge: "Stdlib only",
    repoPath: "implementations/go/README.md",
    description:
      "Zero-dependency Go standard library implementation using float64, uint64, explicit error returns, and iterative neighbor traversal.",
  },
  {
    id: "kotlin",
    path: "/resources/kotlin",
    title: "Kotlin (JVM) SDK",
    shortTitle: "Kotlin (JVM)",
    badge: "JVM 17+",
    repoPath: "implementations/kotlin/README.md",
    description:
      "Zero-dependency Kotlin (JVM) implementation with ULong packing and Java unsigned long interop helpers.",
  },
  {
    id: "test-vectors",
    path: "/resources/test-vectors",
    title: "Canonical Test Vectors",
    shortTitle: "Test Vectors",
    badge: "Schema 1.0",
    repoPath: "test-vectors/README.md",
    description:
      "Language-agnostic JSON test vectors and independent Node.js cross-language verifier (7,354 checks).",
  },
];

export const STATIC_ROUTE_META: ReadonlyArray<RouteMeta> = [
  {
    path: "/",
    title: "Hexzone: Interactive Spherical Grid Explorer & Specification",
    description:
      `Interactive 3D globe and 2D map explorer, formal ${SPEC_VERSION_TAG} specification, SDKs, and canonical test vectors for the Hexzone base-16 spherical coordinate system.`,
  },
  ...DOC_ROUTES.map((doc) => ({
    path: doc.path,
    title: `${doc.title} | Hexzone Docs`,
    description: doc.description,
  })),
  {
    path: "/docs/concepts",
    title: "Concepts & Visual Guide | Hexzone Docs",
    description: DOC_ROUTES[0].description,
  },
  ...RESOURCE_ROUTES.map((res) => ({
    path: res.path,
    title: `${res.title} | Hexzone Resources`,
    description: res.description,
  })),
];

export function normalizeBasePath(baseUrl = "/"): string {
  const trimmed = baseUrl.trim();
  if (!trimmed || trimmed === "/") return "/";
  const withLeading = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  return withLeading.endsWith("/") ? withLeading : `${withLeading}/`;
}

export function stripBasePath(pathname: string, baseUrl = "/"): string {
  const base = normalizeBasePath(baseUrl);
  let clean = pathname || "/";
  if (base !== "/" && clean.startsWith(base)) {
    clean = `/${clean.slice(base.length)}`;
  } else if (base !== "/" && clean === base.slice(0, -1)) {
    clean = "/";
  }
  if (!clean.startsWith("/")) clean = `/${clean}`;
  if (clean.length > 1 && clean.endsWith("/")) {
    clean = clean.slice(0, -1);
  }
  return clean;
}

export function parseAppRoute(pathname: string, baseUrl = "/"): AppRoute {
  const routePath = stripBasePath(pathname, baseUrl);

  if (routePath === "/docs" || routePath === "/docs/concepts") {
    return { page: "docs", docId: "concepts" };
  }
  if (routePath === "/docs/spec") {
    return { page: "docs", docId: "spec" };
  }
  if (routePath === "/docs/comparisons") {
    return { page: "docs", docId: "comparisons" };
  }
  if (routePath === "/docs/requirements") {
    return { page: "docs", docId: "requirements" };
  }

  if (routePath === "/resources") {
    return { page: "resources", section: "overview" };
  }
  if (routePath === "/resources/ts") {
    return { page: "resources", section: "ts" };
  }
  if (routePath === "/resources/python") {
    return { page: "resources", section: "python" };
  }
  if (routePath === "/resources/rust") {
    return { page: "resources", section: "rust" };
  }
  if (routePath === "/resources/go") {
    return { page: "resources", section: "go" };
  }
  if (routePath === "/resources/kotlin") {
    return { page: "resources", section: "kotlin" };
  }
  if (routePath === "/resources/test-vectors") {
    return { page: "resources", section: "test-vectors" };
  }

  return { page: "explorer" };
}

export function routeToPath(route: AppRoute): string {
  if (route.page === "explorer") return "/";
  if (route.page === "docs") {
    return DOC_ROUTES.find((d) => d.id === route.docId)?.path ?? "/docs";
  }
  return RESOURCE_ROUTES.find((r) => r.id === route.section)?.path ?? "/resources";
}

export function buildFullPath(routePath: string, baseUrl = "/"): string {
  const base = normalizeBasePath(baseUrl);
  const normalizedRoute = routePath.startsWith("/") ? routePath : `/${routePath}`;
  if (base === "/") return normalizedRoute;
  if (normalizedRoute === "/") return base;
  return `${base.slice(0, -1)}${normalizedRoute}`;
}

export function getRouteMeta(route: AppRoute): RouteMeta {
  const path = routeToPath(route);
  return (
    STATIC_ROUTE_META.find((m) => m.path === path) ??
    STATIC_ROUTE_META[0]
  );
}

const REPO_DOC_TO_SITE_PATH: Record<string, string> = {
  "SPEC.md": "/docs/spec",
  "REQUIREMENTS.md": "/docs/requirements",
  "docs/CONCEPTS.md": "/docs",
  "docs/COMPARISONS.md": "/docs/comparisons",
  "docs/comparisons.md": "/docs/comparisons",
  "implementations/ts/README.md": "/resources/ts",
  "implementations/python/README.md": "/resources/python",
  "implementations/rust/README.md": "/resources/rust",
  "implementations/go/README.md": "/resources/go",
  "implementations/kotlin/README.md": "/resources/kotlin",
  "test-vectors/README.md": "/resources/test-vectors",
  "README.md": "/docs",
};

function resolveRelativeRepoPath(baseRepoPath: string, relativePath: string): string {
  const cleanRel = relativePath.replace(/\\/g, "/");
  const baseParts = baseRepoPath.split("/").slice(0, -1);
  const relParts = cleanRel.split("/");

  for (const part of relParts) {
    if (!part || part === ".") continue;
    if (part === "..") {
      baseParts.pop();
    } else {
      baseParts.push(part);
    }
  }
  return baseParts.join("/");
}

export type ResolvedLink =
  | { kind: "internal"; path: string; hash: string }
  | { kind: "anchor"; hash: string }
  | { kind: "external"; url: string };

/**
 * Resolves links found inside repository Markdown documents into either in-app routes,
 * same-page section anchors, or canonical GitHub URLs.
 */
export function resolveDocLink(href: string, sourceRepoPath: string): ResolvedLink {
  const trimmed = href.trim();
  if (!trimmed) {
    return { kind: "anchor", hash: "" };
  }

  if (trimmed.startsWith("#")) {
    return { kind: "anchor", hash: trimmed.slice(1) };
  }

  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith("mailto:")) {
    return { kind: "external", url: trimmed };
  }

  const hashIdx = trimmed.indexOf("#");
  const pathPart = hashIdx >= 0 ? trimmed.slice(0, hashIdx) : trimmed;
  const hashPart = hashIdx >= 0 ? trimmed.slice(hashIdx + 1) : "";

  const resolvedRepoPath = resolveRelativeRepoPath(sourceRepoPath, pathPart);

  // Exact match to a rendered documentation or resource page.
  if (REPO_DOC_TO_SITE_PATH[resolvedRepoPath]) {
    return {
      kind: "internal",
      path: REPO_DOC_TO_SITE_PATH[resolvedRepoPath],
      hash: hashPart,
    };
  }

  // Directory links like `implementations/python/` or `test-vectors/`
  const withoutSlash = resolvedRepoPath.replace(/\/+$/, "");
  if (REPO_DOC_TO_SITE_PATH[`${withoutSlash}/README.md`]) {
    return {
      kind: "internal",
      path: REPO_DOC_TO_SITE_PATH[`${withoutSlash}/README.md`],
      hash: hashPart,
    };
  }

  const suffix = hashPart ? `#${hashPart}` : "";
  const isDirectory = pathPart.endsWith("/");
  const baseUrl = isDirectory ? GITHUB_TREE_BASE : GITHUB_BLOB_BASE;
  return {
    kind: "external",
    url: `${baseUrl}/${withoutSlash}${suffix}`,
  };
}
