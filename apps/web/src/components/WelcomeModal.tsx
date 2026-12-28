import { type MouseEvent, useEffect, useRef } from "react";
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

const EXAMPLE_CODE = "175bc875c73f";
const EXAMPLE_FORMATTED = "\u25b3 175bc-875c7-3f";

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
                  What is Hexzone?
                </h2>
              </div>
              <p className="welcome-subtitle">An open, simple grid for naming any place on a globe</p>
            </div>
          </div>

          <button
            type="button"
            className="welcome-close-btn"
            aria-label="Close introduction"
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
          Hexzone turns any spot on Earth (or any planet) into one short code. Start wide, then add
          characters to zoom in from a hemisphere down to a doorway. Try{" "}
          <button
            type="button"
            className="welcome-example-chip mono"
            onClick={() => onSelectExample(EXAMPLE_CODE)}
          >
            {EXAMPLE_FORMATTED}
          </button>
          .
        </p>

        <div className="welcome-sections">
          <div className="welcome-section">
            <h3 className="welcome-section-title">Why it exists</h3>
            <p className="welcome-section-text">
              Traditional map grids warp near the poles and date line, while modern global indexes
              often need heavy libraries or closed word lists. Hexzone pairs even, pole-safe zones
              with simple open math and short, grouped codes built for everyday use: easy to read,
              remember, share, and pick a zone at any size.
            </p>
          </div>

          <div className="welcome-section">
            <h3 className="welcome-section-title">How it compares</h3>
            <p className="welcome-section-text">
              Like <strong>HTM</strong> and <strong>QTM</strong>, it divides a sphere into nested
              triangles, using shorter hex codes. It's lighter to build than{" "}
              <strong>S2</strong> or <strong>H3</strong>, stays consistent at the poles unlike{" "}
              <strong>Geohash</strong> or <strong>Plus Codes</strong>, and unlike{" "}
              <strong>what3words</strong>, it is open, language-free, and zooms smoothly.
            </p>
          </div>

          <div className="welcome-section">
            <h3 className="welcome-section-title">Great for</h3>
            <ul className="welcome-chips" aria-label="Common use cases">
              <li className="welcome-chip">Sharing locations</li>
              <li className="welcome-chip">Spatial indexing &amp; analytics</li>
              <li className="welcome-chip">Offline &amp; embedded apps</li>
              <li className="welcome-chip">Mapping &amp; GIS</li>
              <li className="welcome-chip">Planets &amp; 3D globes</li>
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
            {isExplorer ? "Explore the map" : "Open Explorer"}
          </button>
          <a
            href={docsHref}
            className="welcome-btn-secondary"
            onClick={(ev) => handleDocLinkClick(ev, "/docs")}
          >
            How it works
          </a>
          <a
            href={comparisonsHref}
            className="welcome-btn-secondary"
            onClick={(ev) => handleDocLinkClick(ev, "/docs/comparisons")}
          >
            Comparisons
          </a>
        </div>

        <div className="welcome-footer">
          <span className="welcome-tip">
            Click any triangle, zoom in to subdivide, or search a code or place.
          </span>
          <a
            href={GITHUB_REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="welcome-footer-link"
          >
            Apache-2.0 · GitHub ↗
          </a>
        </div>
      </div>
    </div>
  );
}
