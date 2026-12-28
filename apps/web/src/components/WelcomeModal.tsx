import { type MouseEvent, useEffect, useRef } from "react";
import { Trans, useTranslation } from "react-i18next";
import { BrandMark } from "./BrandMark.tsx";
import { GITHUB_REPO_URL, buildFullPath, type AppRoute } from "../routes.ts";

interface WelcomeModalProps {
  open: boolean;
  route: AppRoute;
  baseUrl: string;
  onClose: () => void;
  onNavigate: (path: string, hash?: string) => void;
  onSelectExample: (code: string) => void;
}

// Captain James T. Kirk statue area in Railroad Park, Riverside, Iowa
const EXAMPLE_CODE = "1832cadbaf0a";
const EXAMPLE_FORMATTED = "\u25b31832c-adbaf-0a";

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(", ");

export function WelcomeModal({
  open,
  route,
  baseUrl,
  onClose,
  onNavigate,
  onSelectExample,
}: WelcomeModalProps) {
  const { t } = useTranslation();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const primaryBtnRef = useRef<HTMLButtonElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;

    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const rafId = window.requestAnimationFrame(() => {
      primaryBtnRef.current?.focus();
    });

    const handleKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        ev.preventDefault();
        onCloseRef.current();
        return;
      }

      if (ev.key !== "Tab") return;
      const dialog = dialogRef.current;
      if (!dialog) return;

      const focusables = Array.from(
        dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
      );
      if (focusables.length === 0) return;

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;

      if (ev.shiftKey) {
        if (active === first || !dialog.contains(active)) {
          ev.preventDefault();
          last.focus();
        }
      } else if (active === last || !dialog.contains(active)) {
        ev.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      window.cancelAnimationFrame(rafId);
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = prevOverflow;
      if (previouslyFocused && previouslyFocused.isConnected) {
        previouslyFocused.focus();
      }
    };
  }, [open]);

  if (!open) {
    return null;
  }

  const isExplorer = route.page === "explorer";
  const docsHref = buildFullPath("/docs", baseUrl);
  const comparisonsHref = buildFullPath("/docs/comparisons", baseUrl);

  const handleBackdropClick = (ev: MouseEvent<HTMLDivElement>) => {
    if (ev.target === ev.currentTarget) {
      onClose();
    }
  };

  const handleDocLinkClick = (ev: MouseEvent<HTMLAnchorElement>, path: string) => {
    if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey || ev.button !== 0) {
      return;
    }
    ev.preventDefault();
    onClose();
    onNavigate(path);
  };

  const handlePrimaryClick = () => {
    onClose();
    if (!isExplorer) {
      onNavigate("/");
    }
  };

  return (
    <div className="welcome-backdrop" onMouseDown={handleBackdropClick}>
      <div
        ref={dialogRef}
        className="welcome-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="welcome-dialog-title"
        aria-describedby="welcome-dialog-description"
      >
        <div className="welcome-header">
          <div className="welcome-title-group">
            <BrandMark className="welcome-brand-mark" />
            <div>
              <div className="welcome-title-row">
                <h2 id="welcome-dialog-title" className="welcome-title">
                  {t("welcome.title")}
                </h2>
              </div>
              <p className="welcome-subtitle">{t("welcome.subtitle")}</p>
            </div>
          </div>

          <button
            type="button"
            className="welcome-close-btn"
            aria-label={t("welcome.closeAria")}
            onClick={onClose}
          >
            <svg viewBox="0 0 16 16" width="14" height="14" fill="none" aria-hidden="true">
              <path
                d="M3.5 3.5l9 9M12.5 3.5l-9 9"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </div>

        <p id="welcome-dialog-description" className="welcome-lead">
          <Trans
            i18nKey="welcome.lead"
            values={{ example: EXAMPLE_FORMATTED }}
            components={{
              chip: (
                <button
                  type="button"
                  className="welcome-example-chip mono"
                  onClick={() => onSelectExample(EXAMPLE_CODE)}
                />
              ),
            }}
          />
        </p>

        <div className="welcome-sections">
          <div className="welcome-section">
            <h3 className="welcome-section-title">{t("welcome.whyTitle")}</h3>
            <p className="welcome-section-text">{t("welcome.whyBody")}</p>
          </div>

          <div className="welcome-section">
            <h3 className="welcome-section-title">{t("welcome.compareTitle")}</h3>
            <p className="welcome-section-text">
              <Trans i18nKey="welcome.compareBody" components={{ strong: <strong /> }} />
            </p>
          </div>

          <div className="welcome-section">
            <h3 className="welcome-section-title">{t("welcome.greatForTitle")}</h3>
            <ul className="welcome-chips" aria-label={t("welcome.useCasesAria")}>
              <li className="welcome-chip">{t("welcome.useCases.sharing")}</li>
              <li className="welcome-chip">{t("welcome.useCases.analytics")}</li>
              <li className="welcome-chip">{t("welcome.useCases.offline")}</li>
              <li className="welcome-chip">{t("welcome.useCases.gis")}</li>
              <li className="welcome-chip">{t("welcome.useCases.planets")}</li>
            </ul>
          </div>
        </div>

        <div className="welcome-actions">
          <button
            ref={primaryBtnRef}
            type="button"
            className="welcome-btn-primary"
            onClick={handlePrimaryClick}
          >
            {isExplorer ? t("welcome.exploreMap") : t("welcome.openExplorer")}
          </button>
          <a
            href={docsHref}
            className="welcome-btn-secondary"
            onClick={(ev) => handleDocLinkClick(ev, "/docs")}
          >
            {t("welcome.howItWorks")}
          </a>
          <a
            href={comparisonsHref}
            className="welcome-btn-secondary"
            onClick={(ev) => handleDocLinkClick(ev, "/docs/comparisons")}
          >
            {t("welcome.comparisons")}
          </a>
        </div>

        <div className="welcome-footer">
          <span className="welcome-tip">{t("welcome.tip")}</span>
          <a
            href={GITHUB_REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="welcome-footer-link"
          >
            {t("welcome.footerLink")}
          </a>
        </div>
      </div>
    </div>
  );
}
