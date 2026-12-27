import { type MouseEvent } from "react";
import { BrandMark } from "./BrandMark.tsx";
import {
  GITHUB_REPO_URL,
  buildFullPath,
  type AppRoute,
} from "../routes.ts";
import type { ThemeMode } from "../theme.ts";

const IS_BETA =
  import.meta.env.VITE_BETA === "true" || import.meta.env.VITE_BETA === "1";

interface SiteHeaderProps {
  route: AppRoute;
  baseUrl: string;
  theme: ThemeMode;
  onThemeChange: (theme: ThemeMode) => void;
  onNavigate: (path: string, hash?: string) => void;
  onOpenAbout: () => void;
}

export function SiteHeader({
  route,
  baseUrl,
  theme,
  onThemeChange,
  onNavigate,
  onOpenAbout,
}: SiteHeaderProps) {
  const handleLinkClick = (ev: MouseEvent<HTMLAnchorElement>, path: string) => {
    if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey || ev.button !== 0) {
      return;
    }
    ev.preventDefault();
    onNavigate(path);
  };

  const explorerHref = buildFullPath("/", baseUrl);
  const docsHref = buildFullPath("/docs", baseUrl);
  const specHref = buildFullPath("/docs/spec", baseUrl);
  const resourcesHref = buildFullPath("/resources", baseUrl);

  const isExplorer = route.page === "explorer";
  const isSpec = route.page === "docs" && route.docId === "spec";
  const isDocs = route.page === "docs" && route.docId !== "spec";
  const isResources = route.page === "resources";

  return (
    <header className="site-header">
      <div className="site-header-inner">
        <a
          href={explorerHref}
          className="site-brand"
          onClick={(ev) => handleLinkClick(ev, "/")}
          aria-label="Hexzone home — Interactive Explorer"
        >
          <BrandMark className="site-brand-mark" />
          <span className="site-brand-title">Hexzone</span>
          <span className="site-version-pill mono">v0.1.0</span>
          {IS_BETA && <span className="site-beta-pill mono">BETA</span>}
        </a>

        <nav className="site-nav" aria-label="Primary navigation">
          <a
            href={explorerHref}
            className={`site-nav-link${isExplorer ? " active" : ""}`}
            aria-current={isExplorer ? "page" : undefined}
            onClick={(ev) => handleLinkClick(ev, "/")}
          >
            Explorer
          </a>
          <a
            href={docsHref}
            className={`site-nav-link${isDocs ? " active" : ""}`}
            aria-current={isDocs ? "page" : undefined}
            onClick={(ev) => handleLinkClick(ev, "/docs")}
          >
            Docs
          </a>
          <a
            href={specHref}
            className={`site-nav-link${isSpec ? " active" : ""}`}
            aria-current={isSpec ? "page" : undefined}
            onClick={(ev) => handleLinkClick(ev, "/docs/spec")}
          >
            Spec
          </a>
          <a
            href={resourcesHref}
            className={`site-nav-link${isResources ? " active" : ""}`}
            aria-current={isResources ? "page" : undefined}
            onClick={(ev) => handleLinkClick(ev, "/resources")}
          >
            Resources
          </a>
        </nav>

        <div className="site-header-actions">
          <button
            type="button"
            className="site-about-btn"
            aria-label="What is Hexzone?"
            title="What is Hexzone?"
            onClick={onOpenAbout}
          >
            <svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true">
              <path d="M8 15A7 7 0 1 1 8 1a7 7 0 0 1 0 14m0 1A8 8 0 1 0 8 0a8 8 0 0 0 0 16" />
              <path d="m8.93 6.588-2.29.287-.082.38.45.083c.294.07.352.176.288.469l-.738 3.468c-.194.897.105 1.319.808 1.319.545 0 1.178-.252 1.465-.598l.088-.416c-.2.176-.492.246-.686.246-.275 0-.375-.193-.304-.533zM9 4.5a1 1 0 1 1-2 0 1 1 0 0 1 2 0" />
            </svg>
            <span className="site-about-label">What is Hexzone?</span>
          </button>
          <div className="theme-toggle" role="group" aria-label="Color theme">
            <button
              type="button"
              className={`theme-toggle-btn${theme === "dark" ? " active" : ""}`}
              aria-pressed={theme === "dark"}
              aria-label="Dark theme"
              title="Dark theme"
              onClick={() => onThemeChange("dark")}
            >
              <svg viewBox="0 0 16 16" width="13" height="13" fill="currentColor" aria-hidden="true">
                <path d="M6 .278a.77.77 0 0 1 .08.858 7.2 7.2 0 0 0-.878 3.46c0 4.021 3.278 7.277 7.318 7.277q.792-.001 1.533-.16a.79.79 0 0 1 .81.316.73.73 0 0 1-.031.893A8.35 8.35 0 0 1 8.344 16C3.734 16 0 12.286 0 7.71 0 4.266 2.114 1.312 5.124.06A.75.75 0 0 1 6 .278" />
              </svg>
              <span className="theme-toggle-label">Dark</span>
            </button>
            <button
              type="button"
              className={`theme-toggle-btn${theme === "light" ? " active" : ""}`}
              aria-pressed={theme === "light"}
              aria-label="Light theme"
              title="Light theme"
              onClick={() => onThemeChange("light")}
            >
              <svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true">
                <path d="M8 11a3 3 0 1 1 0-6 3 3 0 0 1 0 6m0 1a4 4 0 1 0 0-8 4 4 0 0 0 0 8M8 0a.5.5 0 0 1 .5.5v2a.5.5 0 0 1-1 0v-2A.5.5 0 0 1 8 0m0 13a.5.5 0 0 1 .5.5v2a.5.5 0 0 1-1 0v-2A.5.5 0 0 1 8 13m8-5a.5.5 0 0 1-.5.5h-2a.5.5 0 0 1 0-1h2a.5.5 0 0 1 .5.5M3 8a.5.5 0 0 1-.5.5h-2a.5.5 0 0 1 0-1h2A.5.5 0 0 1 3 8m10.657-5.657a.5.5 0 0 1 0 .707l-1.414 1.415a.5.5 0 1 1-.707-.708l1.414-1.414a.5.5 0 0 1 .707 0m-9.193 9.193a.5.5 0 0 1 0 .707L3.05 13.657a.5.5 0 0 1-.707-.707l1.414-1.414a.5.5 0 0 1 .707 0m9.193 2.121a.5.5 0 0 1-.707 0l-1.414-1.414a.5.5 0 0 1 .707-.707l1.414 1.414a.5.5 0 0 1 0 .707M4.464 4.465a.5.5 0 0 1-.707 0L2.343 3.05a.5.5 0 1 1 .707-.707l1.414 1.414a.5.5 0 0 1 0 .708" />
              </svg>
              <span className="theme-toggle-label">Light</span>
            </button>
          </div>
          <a
            href={GITHUB_REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="site-github-link"
            aria-label="Hexzone on GitHub (opens in a new tab)"
          >
            <svg viewBox="0 0 16 16" width="15" height="15" fill="currentColor" aria-hidden="true">
              <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
            </svg>
            <span className="site-github-label">GitHub</span>
          </a>
        </div>
      </div>
    </header>
  );
}
