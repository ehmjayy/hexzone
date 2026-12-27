import { Suspense, lazy, useCallback, useEffect, useState } from "react";
import { SiteHeader } from "./components/SiteHeader.tsx";
import { MapExplorer } from "./pages/MapExplorer.tsx";
import {
  buildFullPath,
  getRouteMeta,
  parseAppRoute,
  type AppRoute,
} from "./routes.ts";

const DocsPage = lazy(async () => {
  const mod = await import("./pages/DocsPage.tsx");
  return { default: mod.DocsPage };
});

const ResourcesPage = lazy(async () => {
  const mod = await import("./pages/ResourcesPage.tsx");
  return { default: mod.ResourcesPage };
});

const BASE_URL = import.meta.env.BASE_URL ?? "/";

function getCurrentLocationState(): {
  route: AppRoute;
  hash: string;
} {
  return {
    route: parseAppRoute(window.location.pathname, BASE_URL),
    hash: window.location.hash,
  };
}

export function App() {
  const initial = getCurrentLocationState();
  const [route, setRoute] = useState<AppRoute>(initial.route);
  const [hashAnchor, setHashAnchor] = useState<string>(() =>
    initial.route.page !== "explorer" && initial.hash.startsWith("#")
      ? initial.hash.slice(1)
      : "",
  );
  const [savedMapHash, setSavedMapHash] = useState<string>(() =>
    initial.route.page === "explorer" ? initial.hash : "",
  );

  // Sync browser history back/forward navigation.
  useEffect(() => {
    const onPopState = () => {
      const next = getCurrentLocationState();
      setRoute(next.route);
      if (next.route.page === "explorer") {
        setSavedMapHash(next.hash);
        setHashAnchor("");
      } else {
        setHashAnchor(next.hash.startsWith("#") ? next.hash.slice(1) : "");
      }
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  // Keep <title> and meta description updated per route.
  useEffect(() => {
    const meta = getRouteMeta(route);
    document.title = meta.title;
    const descEl = document.querySelector('meta[name="description"]');
    if (descEl) {
      descEl.setAttribute("content", meta.description);
    }
  }, [route]);

  const handleNavigate = useCallback(
    (path: string, hash?: string) => {
      const nextRoute = parseAppRoute(path, "/");
      const fullPath = buildFullPath(path, BASE_URL);

      let targetHash = "";
      if (hash) {
        targetHash = hash.startsWith("#") ? hash : `#${hash}`;
        if (nextRoute.page === "explorer") {
          setSavedMapHash(targetHash);
        }
      } else if (nextRoute.page === "explorer" && savedMapHash) {
        targetHash = savedMapHash;
      }

      const nextUrl = `${fullPath}${targetHash}`;
      const currentUrl = `${window.location.pathname}${window.location.hash}`;
      if (currentUrl !== nextUrl) {
        window.history.pushState(null, "", nextUrl);
      }

      setRoute(nextRoute);
      setHashAnchor(
        nextRoute.page !== "explorer" && targetHash.startsWith("#")
          ? targetHash.slice(1)
          : "",
      );
    },
    [savedMapHash],
  );

  const handleMapHashChange = useCallback((nextHash: string) => {
    setSavedMapHash(nextHash);
  }, []);

  const shellClass =
    route.page === "explorer" ? "app-shell app-shell--map" : "app-shell app-shell--page";

  return (
    <div className={shellClass}>
      <SiteHeader route={route} baseUrl={BASE_URL} onNavigate={handleNavigate} />

      {route.page === "explorer" && (
        <MapExplorer
          initialMapHash={savedMapHash}
          onMapHashChange={handleMapHashChange}
        />
      )}

      {route.page === "docs" && (
        <Suspense fallback={<div className="page-loading">Loading documentation…</div>}>
          <DocsPage
            docId={route.docId}
            hashAnchor={hashAnchor}
            baseUrl={BASE_URL}
            onNavigate={handleNavigate}
          />
        </Suspense>
      )}

      {route.page === "resources" && (
        <Suspense fallback={<div className="page-loading">Loading resources…</div>}>
          <ResourcesPage
            section={route.section}
            hashAnchor={hashAnchor}
            baseUrl={BASE_URL}
            onNavigate={handleNavigate}
          />
        </Suspense>
      )}
    </div>
  );
}
