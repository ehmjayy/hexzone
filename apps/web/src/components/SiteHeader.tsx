import { type MouseEvent, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { BrandMark } from "./BrandMark.tsx";
import {
  LOCALE_META,
  SUPPORTED_LOCALES,
  type LocaleCode,
} from "../locale.ts";
import {
  GITHUB_REPO_URL,
  buildFullPath,
  type AppRoute,
} from "../routes.ts";
import type { ThemeMode } from "../theme.ts";
import { SPEC_VERSION_TAG } from "../version.ts";

const IS_BETA =
  import.meta.env.VITE_BETA === "true" || import.meta.env.VITE_BETA === "1";

const MENU_PANEL_ID = "site-mobile-menu";
const DESKTOP_NAV_MEDIA_QUERY = "(min-width: 901px)";

interface SiteHeaderProps {
  route: AppRoute;
  baseUrl: string;
  theme: ThemeMode;
  locale: LocaleCode;
  onThemeChange: (theme: ThemeMode) => void;
  onLocaleChange: (locale: LocaleCode) => void;
  onNavigate: (path: string, hash?: string) => void;
  onOpenAbout: () => void;
}

function InfoIcon() {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true">
      <path d="M8 15A7 7 0 1 1 8 1a7 7 0 0 1 0 14m0 1A8 8 0 1 0 8 0a8 8 0 0 0 0 16" />
      <path d="m8.93 6.588-2.29.287-.082.38.45.083c.294.07.352.176.288.469l-.738 3.468c-.194.897.105 1.319.808 1.319.545 0 1.178-.252 1.465-.598l.088-.416c-.2.176-.492.246-.686.246-.275 0-.375-.193-.304-.533zM9 4.5a1 1 0 1 1-2 0 1 1 0 0 1 2 0" />
    </svg>
  );
}

function GlobeIcon() {
  return (
    <svg viewBox="0 0 16 16" width="13" height="13" fill="currentColor" aria-hidden="true">
      <path d="M0 8a8 8 0 1 1 16 0A8 8 0 0 1 0 8m7.5-6.923c-.67.204-1.335.82-1.887 1.855A8 8 0 0 0 5.145 4H7.5zM4.09 4a9.3 9.3 0 0 1 .64-1.539 7 7 0 0 1 .597-.933A7.03 7.03 0 0 0 2.255 4zm-.582 3.5c.03-.877.138-1.718.312-2.5H1.674a7 7 0 0 0-.656 2.5zM4.847 5a12.5 12.5 0 0 0-.338 2.5H7.5V5zM8.5 5v2.5h2.99a12.5 12.5 0 0 0-.337-2.5zM4.51 8.5a12.5 12.5 0 0 0 .337 2.5H7.5V8.5zm3.99 0V11h2.653c.187-.765.306-1.608.338-2.5zM5.145 12q.208.58.468 1.068c.552 1.035 1.218 1.65 1.887 1.855V12zm.182 2.472a7 7 0 0 1-.597-.933A9.3 9.3 0 0 1 4.09 12H2.255a7 7 0 0 0 3.072 2.472M3.82 11a13.7 13.7 0 0 1-.312-2.5h-2.49c.062.89.291 1.733.656 2.5zm6.853 3.472A7 7 0 0 0 13.745 12H11.91a9.3 9.3 0 0 1-.64 1.539 7 7 0 0 1-.597.933M8.5 12v2.923c.67-.204 1.335-.82 1.887-1.855q.26-.487.468-1.068zm3.68-1h2.146c.365-.767.594-1.61.656-2.5h-2.49a13.7 13.7 0 0 1-.312 2.5m2.802-3.5a7 7 0 0 0-.656-2.5H12.18c.174.782.282 1.623.312 2.5zM11.27 2.461c.247.464.462.98.64 1.539h1.835a7 7 0 0 0-3.072-2.472c.218.284.418.598.597.933M10.855 4a8 8 0 0 0-.468-1.068C9.835 1.897 9.17 1.282 8.5 1.077V4z" />
    </svg>
  );
}

function ChevronDownIcon() {
  return (
    <svg viewBox="0 0 12 12" width="10" height="10" fill="none" aria-hidden="true">
      <path
        d="M2.5 4.5 6 8l3.5-3.5"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function MoonIcon() {
  return (
    <svg viewBox="0 0 16 16" width="13" height="13" fill="currentColor" aria-hidden="true">
      <path d="M6 .278a.77.77 0 0 1 .08.858 7.2 7.2 0 0 0-.878 3.46c0 4.021 3.278 7.277 7.318 7.277q.792-.001 1.533-.16a.79.79 0 0 1 .81.316.73.73 0 0 1-.031.893A8.35 8.35 0 0 1 8.344 16C3.734 16 0 12.286 0 7.71 0 4.266 2.114 1.312 5.124.06A.75.75 0 0 1 6 .278" />
    </svg>
  );
}

function SunIcon() {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true">
      <path d="M8 11a3 3 0 1 1 0-6 3 3 0 0 1 0 6m0 1a4 4 0 1 0 0-8 4 4 0 0 0 0 8M8 0a.5.5 0 0 1 .5.5v2a.5.5 0 0 1-1 0v-2A.5.5 0 0 1 8 0m0 13a.5.5 0 0 1 .5.5v2a.5.5 0 0 1-1 0v-2A.5.5 0 0 1 8 13m8-5a.5.5 0 0 1-.5.5h-2a.5.5 0 0 1 0-1h2a.5.5 0 0 1 .5.5M3 8a.5.5 0 0 1-.5.5h-2a.5.5 0 0 1 0-1h2A.5.5 0 0 1 3 8m10.657-5.657a.5.5 0 0 1 0 .707l-1.414 1.415a.5.5 0 1 1-.707-.708l1.414-1.414a.5.5 0 0 1 .707 0m-9.193 9.193a.5.5 0 0 1 0 .707L3.05 13.657a.5.5 0 0 1-.707-.707l1.414-1.414a.5.5 0 0 1 .707 0m9.193 2.121a.5.5 0 0 1-.707 0l-1.414-1.414a.5.5 0 0 1 .707-.707l1.414 1.414a.5.5 0 0 1 0 .707M4.464 4.465a.5.5 0 0 1-.707 0L2.343 3.05a.5.5 0 1 1 .707-.707l1.414 1.414a.5.5 0 0 1 0 .708" />
    </svg>
  );
}

function GitHubIcon() {
  return (
    <svg viewBox="0 0 16 16" width="15" height="15" fill="currentColor" aria-hidden="true">
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
    </svg>
  );
}

export function SiteHeader({
  route,
  baseUrl,
  theme,
  locale,
  onThemeChange,
  onLocaleChange,
  onNavigate,
  onOpenAbout,
}: SiteHeaderProps) {
  const { t } = useTranslation();
  const [menuOpen, setMenuOpen] = useState(false);
  const headerRef = useRef<HTMLElement | null>(null);
  const menuBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;

    const handleKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        setMenuOpen(false);
        menuBtnRef.current?.focus();
      }
    };

    const handlePointerDown = (ev: PointerEvent) => {
      if (headerRef.current && ev.target instanceof Node && !headerRef.current.contains(ev.target)) {
        setMenuOpen(false);
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("pointerdown", handlePointerDown);

    let cleanupMedia: (() => void) | undefined;
    if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
      const mql = window.matchMedia(DESKTOP_NAV_MEDIA_QUERY);
      const handleMediaChange = (ev: MediaQueryListEvent) => {
        if (ev.matches) {
          setMenuOpen(false);
        }
      };
      mql.addEventListener("change", handleMediaChange);
      cleanupMedia = () => mql.removeEventListener("change", handleMediaChange);
    }

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("pointerdown", handlePointerDown);
      cleanupMedia?.();
    };
  }, [menuOpen]);

  const handleLinkClick = (ev: MouseEvent<HTMLAnchorElement>, path: string) => {
    if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey || ev.button !== 0) {
      return;
    }
    ev.preventDefault();
    setMenuOpen(false);
    onNavigate(path);
  };

  const handleOpenAbout = () => {
    setMenuOpen(false);
    onOpenAbout();
  };

  const explorerHref = buildFullPath("/", baseUrl);
  const navItems = [
    {
      path: "/",
      href: explorerHref,
      label: t("header.explorer"),
      active: route.page === "explorer",
    },
    {
      path: "/docs",
      href: buildFullPath("/docs", baseUrl),
      label: t("header.docs"),
      active: route.page === "docs" && route.docId !== "spec",
    },
    {
      path: "/docs/spec",
      href: buildFullPath("/docs/spec", baseUrl),
      label: t("header.spec"),
      active: route.page === "docs" && route.docId === "spec",
    },
    {
      path: "/resources",
      href: buildFullPath("/resources", baseUrl),
      label: t("header.resources"),
      active: route.page === "resources",
    },
  ];

  const menuToggleLabel = menuOpen ? t("header.menuCloseAria") : t("header.menuOpenAria");

  return (
    <>
      <header ref={headerRef} className="site-header">
        <div className="site-header-inner">
          <a
            href={explorerHref}
            className="site-brand"
            onClick={(ev) => handleLinkClick(ev, "/")}
            aria-label={t("header.brandAria")}
          >
            <BrandMark className="site-brand-mark" />
            <span className="site-brand-title">Hexzone</span>
            <span className="site-version-pill mono">{SPEC_VERSION_TAG}</span>
            {IS_BETA && <span className="site-beta-pill mono">BETA</span>}
          </a>

          <nav className="site-nav" aria-label={t("header.navAria")}>
            {navItems.map((item) => (
              <a
                key={item.path}
                href={item.href}
                className={`site-nav-link${item.active ? " active" : ""}`}
                aria-current={item.active ? "page" : undefined}
                onClick={(ev) => handleLinkClick(ev, item.path)}
              >
                {item.label}
              </a>
            ))}
          </nav>

          <div className="site-header-actions">
            <button
              type="button"
              className="site-about-btn"
              aria-label={t("header.about")}
              title={t("header.about")}
              onClick={handleOpenAbout}
            >
              <InfoIcon />
              <span className="site-about-label">{t("header.about")}</span>
            </button>

            <label
              className="site-locale-wrap site-desktop-only"
              title={`${t("header.languageAria")}: ${LOCALE_META[locale].nativeLabel}`}
            >
              <GlobeIcon />
              <span className="site-locale-code mono" aria-hidden="true">
                {LOCALE_META[locale].shortLabel}
              </span>
              <ChevronDownIcon />
              <select
                className="site-locale-select"
                aria-label={t("header.languageAria")}
                value={locale}
                onChange={(ev) => onLocaleChange(ev.target.value as LocaleCode)}
              >
                {SUPPORTED_LOCALES.map((code) => (
                  <option key={code} value={code}>
                    {LOCALE_META[code].nativeLabel}
                  </option>
                ))}
              </select>
            </label>

            <div className="theme-toggle site-desktop-only" role="group" aria-label={t("header.themeGroupAria")}>
              <button
                type="button"
                className={`theme-toggle-btn${theme === "dark" ? " active" : ""}`}
                aria-pressed={theme === "dark"}
                aria-label={t("header.darkThemeAria")}
                title={t("header.darkThemeAria")}
                onClick={() => onThemeChange("dark")}
              >
                <MoonIcon />
                <span className="theme-toggle-label">{t("header.darkTheme")}</span>
              </button>
              <button
                type="button"
                className={`theme-toggle-btn${theme === "light" ? " active" : ""}`}
                aria-pressed={theme === "light"}
                aria-label={t("header.lightThemeAria")}
                title={t("header.lightThemeAria")}
                onClick={() => onThemeChange("light")}
              >
                <SunIcon />
                <span className="theme-toggle-label">{t("header.lightTheme")}</span>
              </button>
            </div>

            <a
              href={GITHUB_REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="site-github-link site-desktop-only"
              aria-label={t("header.githubAria")}
              title={t("header.githubAria")}
            >
              <GitHubIcon />
              <span className="site-github-label">{t("common.github")}</span>
            </a>

            <button
              ref={menuBtnRef}
              type="button"
              className={`site-menu-toggle${menuOpen ? " open" : ""}`}
              aria-expanded={menuOpen}
              aria-controls={MENU_PANEL_ID}
              aria-label={menuToggleLabel}
              title={menuToggleLabel}
              onClick={() => setMenuOpen((prev) => !prev)}
            >
              {menuOpen ? (
                <svg viewBox="0 0 16 16" width="16" height="16" fill="none" aria-hidden="true">
                  <path
                    d="M3.5 3.5l9 9M12.5 3.5l-9 9"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                  />
                </svg>
              ) : (
                <svg viewBox="0 0 16 16" width="16" height="16" fill="none" aria-hidden="true">
                  <path
                    d="M2.5 4h11M2.5 8h11M2.5 12h11"
                    stroke="currentColor"
                    strokeWidth="1.7"
                    strokeLinecap="round"
                  />
                </svg>
              )}
            </button>
          </div>
        </div>

        {menuOpen && (
          <div id={MENU_PANEL_ID} className="site-menu-panel">
            <nav className="site-mobile-nav" aria-label={t("header.navAria")}>
              {navItems.map((item) => (
                <a
                  key={item.path}
                  href={item.href}
                  className={`site-mobile-nav-link${item.active ? " active" : ""}`}
                  aria-current={item.active ? "page" : undefined}
                  onClick={(ev) => handleLinkClick(ev, item.path)}
                >
                  {item.label}
                </a>
              ))}
            </nav>

            <div className="site-menu-divider" />

            <div className="site-menu-actions">
              <div className="site-menu-theme-row">
                <span className="site-menu-locale-label">{t("header.themeGroupAria")}</span>
                <div className="theme-toggle site-menu-theme-toggle" role="group" aria-label={t("header.themeGroupAria")}>
                  <button
                    type="button"
                    className={`theme-toggle-btn${theme === "dark" ? " active" : ""}`}
                    aria-pressed={theme === "dark"}
                    aria-label={t("header.darkThemeAria")}
                    onClick={() => onThemeChange("dark")}
                  >
                    <MoonIcon />
                    <span>{t("header.darkTheme")}</span>
                  </button>
                  <button
                    type="button"
                    className={`theme-toggle-btn${theme === "light" ? " active" : ""}`}
                    aria-pressed={theme === "light"}
                    aria-label={t("header.lightThemeAria")}
                    onClick={() => onThemeChange("light")}
                  >
                    <SunIcon />
                    <span>{t("header.lightTheme")}</span>
                  </button>
                </div>
              </div>

              <label className="site-menu-locale">
                <GlobeIcon />
                <span className="site-menu-locale-label">{t("header.languageAria")}</span>
                <select
                  className="site-menu-locale-select"
                  aria-label={t("header.languageAria")}
                  value={locale}
                  onChange={(ev) => onLocaleChange(ev.target.value as LocaleCode)}
                >
                  {SUPPORTED_LOCALES.map((code) => (
                    <option key={code} value={code}>
                      {LOCALE_META[code].nativeLabel}
                    </option>
                  ))}
                </select>
                <ChevronDownIcon />
              </label>

              <a
                href={GITHUB_REPO_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="site-menu-action-btn"
                onClick={() => setMenuOpen(false)}
              >
                <GitHubIcon />
                <span>{t("common.github")}</span>
                <span className="site-menu-ext" aria-hidden="true">↗</span>
              </a>
            </div>
          </div>
        )}
      </header>

      {menuOpen && (
        <div
          className="site-menu-backdrop"
          aria-hidden="true"
          onClick={() => setMenuOpen(false)}
        />
      )}
    </>
  );
}
