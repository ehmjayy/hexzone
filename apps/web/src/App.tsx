import { Suspense, lazy, useCallback, useEffect, useState } from "react";
import { SiteHeader } from "./components/SiteHeader.tsx";
import { WelcomeModal } from "./components/WelcomeModal.tsx";
import { MapExplorer } from "./pages/MapExplorer.tsx";
import {
  buildFullPath,
  getRouteMeta,
  parseAppRoute,
  type AppRoute,
} from "./routes.ts";
import {
  applyThemeToDocument,
  getInitialTheme,
  getStoredTheme,
  saveThemePreference,
  type ThemeMode,
} from "./theme.ts";
import { serializeHashState } from "./urlState.ts";
import { markWelcomeDismissed, shouldAutoOpenWelcome } from "./welcome.ts";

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
  const [theme, setTheme] = useState<ThemeMode>(getInitialTheme);
  const [hashAnchor, setHashAnchor] = useState<string>(() =>
    initial.route.page !== "explorer" && initial.hash.startsWith("#")
      ? initial.hash.slice(1)
      : "",
  );
  const [savedMapHash, setSavedMapHash] = useState<string>(() =>
    initial.route.page === "explorer" ? initial.hash : "",
  );
  const [welcomeOpen, setWelcomeOpen] = useState<boolean>(() =>
    shouldAutoOpenWelcome({
      page: initial.route.page,
      mapHash: initial.route.page === "explorer" ? initial.hash : "",
    }),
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

  // Synchronize document theme attributes without overwriting system-default behavior.
  useEffect(() => {
    applyThemeToDocument(theme);
  }, [theme]);

  // Follow system theme changes when no explicit preference is saved.
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }
    const mql = window.matchMedia("(prefers-color-scheme: light)");
    const onChange = (ev: MediaQueryListEvent) => {
      if (getStoredTheme() === null) {
        setTheme(ev.matches ? "light" : "dark");
      }
    };
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, []);

  const handleThemeChange = useCallback((nextTheme: ThemeMode) => {
    saveThemePreference(nextTheme);
    setTheme(nextTheme);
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

  const handleOpenAbout = useCallback(() => {
    setWelcomeOpen(true);
  }, []);

  const handleCloseWelcome = useCallback(() => {
    markWelcomeDismissed();
    setWelcomeOpen(false);
  }, []);

  const handleSelectWelcomeExample = useCallback(
    (code: string) => {
      const hash = serializeHashState({ code, proj: "globe", p: code.length });
      markWelcomeDismissed();
      setWelcomeOpen(false);
      if (route.page === "explorer") {
        setSavedMapHash(hash);
        window.location.hash = hash;
      } else {
        handleNavigate("/", hash);
      }
    },
    [handleNavigate, route.page],
  );

  const shellClass =
    route.page === "explorer" ? "app-shell app-shell--map" : "app-shell app-shell--page";

  return (
    <div className={shellClass}>
      <SiteHeader
        route={route}
        baseUrl={BASE_URL}
        theme={theme}
        onThemeChange={handleThemeChange}
        onNavigate={handleNavigate}
        onOpenAbout={handleOpenAbout}
      />

      {route.page === "explorer" && (
        <MapExplorer
          theme={theme}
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

      <WelcomeModal
        open={welcomeOpen}
        route={route}
        baseUrl={BASE_URL}
        onClose={handleCloseWelcome}
        onNavigate={handleNavigate}
        onSelectExample={handleSelectWelcomeExample}
      />
    </div>
  );
}
