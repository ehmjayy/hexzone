import { type MouseEvent, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import conceptsMarkdown from "../../../../docs/CONCEPTS.md?raw";
import specMarkdown from "../../../../SPEC.md?raw";
import comparisonsMarkdown from "../../../../docs/COMPARISONS.md?raw";
import requirementsMarkdown from "../../../../REQUIREMENTS.md?raw";
import {
  getCachedLocalizedDoc,
  hasLocalizedDoc,
  loadLocalizedDoc,
} from "../docLoader.ts";
import { getLocaleDir, type LocaleCode } from "../locale.ts";
import { parseMarkdown } from "../markdownParser.ts";
import { MarkdownView } from "../components/MarkdownView.tsx";
import {
  DOC_ROUTES,
  GITHUB_BLOB_BASE,
  buildFullPath,
  type DocId,
} from "../routes.ts";

interface DocsPageProps {
  docId: DocId;
  hashAnchor: string;
  baseUrl: string;
  locale: LocaleCode;
  onNavigate: (path: string, hash?: string) => void;
}

const DOC_SOURCES: Record<DocId, string> = {
  concepts: conceptsMarkdown,
  spec: specMarkdown,
  comparisons: comparisonsMarkdown,
  requirements: requirementsMarkdown,
};

export function DocsPage({ docId, hashAnchor, baseUrl, locale, onNavigate }: DocsPageProps) {
  const { t } = useTranslation();
  const isRtl = getLocaleDir(locale) === "rtl";
  const forwardArrow = isRtl ? "←" : "→";
  const backArrow = isRtl ? "→" : "←";

  const currentIdx = Math.max(
    0,
    DOC_ROUTES.findIndex((doc) => doc.id === docId),
  );
  const currentDoc = DOC_ROUTES[currentIdx];
  const prevDoc = currentIdx > 0 ? DOC_ROUTES[currentIdx - 1] : null;
  const nextDoc = currentIdx < DOC_ROUTES.length - 1 ? DOC_ROUTES[currentIdx + 1] : null;

  const isLocalizedAvailable = hasLocalizedDoc(locale, docId);
  const [localizedMarkdown, setLocalizedMarkdown] = useState<string | null>(() =>
    getCachedLocalizedDoc(locale, docId),
  );

  useEffect(() => {
    if (!isLocalizedAvailable) {
      setLocalizedMarkdown(null);
      return;
    }
    const cached = getCachedLocalizedDoc(locale, docId);
    if (cached !== null) {
      setLocalizedMarkdown(cached);
      return;
    }
    let cancelled = false;
    void loadLocalizedDoc(locale, docId).then((content) => {
      if (!cancelled) {
        setLocalizedMarkdown(content);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [locale, docId, isLocalizedAvailable]);

  const showingTranslation = locale !== "en" && localizedMarkdown !== null;
  const activeMarkdown = showingTranslation ? localizedMarkdown : DOC_SOURCES[docId];
  const contentLang = showingTranslation ? locale : "en";
  const contentDir = showingTranslation ? getLocaleDir(locale) : "ltr";

  const parsed = useMemo(() => parseMarkdown(activeMarkdown), [activeMarkdown]);

  const tocItems = useMemo(
    () => parsed.toc.filter((entry) => entry.level === 2 || entry.level === 3),
    [parsed],
  );

  useEffect(() => {
    if (!hashAnchor) {
      window.scrollTo({ top: 0, behavior: "auto" });
      return;
    }
    const timer = window.requestAnimationFrame(() => {
      const target = document.getElementById(hashAnchor);
      if (target) {
        target.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    });
    return () => window.cancelAnimationFrame(timer);
  }, [docId, hashAnchor, parsed]);

  const handleNavClick = (ev: MouseEvent<HTMLAnchorElement>, path: string) => {
    if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey || ev.button !== 0) {
      return;
    }
    ev.preventDefault();
    onNavigate(path);
  };

  return (
    <main className="page-shell">
      <div className="page-layout">
        <aside className="page-sidebar" aria-label={t("docs.navAria")}>
          <div className="sidebar-section">
            <div className="sidebar-kicker">{t("docs.kicker")}</div>
            <nav className="sidebar-nav">
              {DOC_ROUTES.map((doc) => {
                const active = doc.id === docId;
                return (
                  <a
                    key={doc.id}
                    href={buildFullPath(doc.path, baseUrl)}
                    className={`sidebar-link${active ? " active" : ""}`}
                    aria-current={active ? "page" : undefined}
                    onClick={(ev) => handleNavClick(ev, doc.path)}
                  >
                    <span className="sidebar-link-title">{t(`docs.items.${doc.id}.shortTitle`)}</span>
                    <span className="sidebar-badge mono">{t(`docs.items.${doc.id}.badge`)}</span>
                  </a>
                );
              })}
            </nav>
          </div>

          <div className="sidebar-cta-card">
            <div className="sidebar-cta-title">{t("docs.ctaTitle")}</div>
            <p className="sidebar-cta-text">{t("docs.ctaBody")}</p>
            <a
              href={buildFullPath("/", baseUrl)}
              className="sidebar-cta-btn"
              onClick={(ev) => handleNavClick(ev, "/")}
            >
              {t("docs.ctaButton")} {forwardArrow}
            </a>
          </div>
        </aside>

        <article className="page-article">
          <div className="article-meta-bar">
            <div className="article-breadcrumbs">
              <span className="article-badge mono">{t(`docs.items.${currentDoc.id}.badge`)}</span>
              <span className="article-repo-path mono">{currentDoc.repoPath}</span>
            </div>
            <a
              href={`${GITHUB_BLOB_BASE}/${currentDoc.repoPath}`}
              target="_blank"
              rel="noopener noreferrer"
              className="article-source-link"
            >
              {t("docs.viewSource")}
            </a>
          </div>

          {locale !== "en" && (
            <div className="doc-locale-notice" role="note">
              {showingTranslation
                ? t("common.translatedDocNotice")
                : t("common.englishOnlyNotice")}
            </div>
          )}

          <div lang={contentLang} dir={contentDir}>
            <MarkdownView
              blocks={parsed.blocks}
              sourceRepoPath={currentDoc.repoPath}
              baseUrl={baseUrl}
              onNavigate={onNavigate}
            />
          </div>

          <nav className="doc-pager" aria-label={t("docs.pagerAria")}>
            {prevDoc ? (
              <a
                href={buildFullPath(prevDoc.path, baseUrl)}
                className="doc-pager-card"
                onClick={(ev) => handleNavClick(ev, prevDoc.path)}
              >
                <span className="doc-pager-dir">
                  {backArrow} {t("docs.previous")}
                </span>
                <span className="doc-pager-title">{t(`docs.items.${prevDoc.id}.title`)}</span>
              </a>
            ) : (
              <div />
            )}
            {nextDoc && (
              <a
                href={buildFullPath(nextDoc.path, baseUrl)}
                className="doc-pager-card doc-pager-next"
                onClick={(ev) => handleNavClick(ev, nextDoc.path)}
              >
                <span className="doc-pager-dir">
                  {t("docs.next")} {forwardArrow}
                </span>
                <span className="doc-pager-title">{t(`docs.items.${nextDoc.id}.title`)}</span>
              </a>
            )}
          </nav>
        </article>

        {tocItems.length > 0 && (
          <aside className="page-toc" aria-label={t("docs.tocAria")}>
            <div className="toc-title">{t("docs.tocTitle")}</div>
            <ul className="toc-list" lang={contentLang} dir={contentDir}>
              {tocItems.map((entry) => (
                <li
                  key={entry.id}
                  className={`toc-item${entry.level === 3 ? " toc-item-sub" : ""}`}
                >
                  <a
                    href={`#${entry.id}`}
                    className="toc-link"
                    onClick={(ev) => {
                      ev.preventDefault();
                      const target = document.getElementById(entry.id);
                      if (target) {
                        target.scrollIntoView({ behavior: "smooth", block: "start" });
                      }
                      window.history.replaceState(null, "", `#${entry.id}`);
                    }}
                  >
                    {entry.text}
                  </a>
                </li>
              ))}
            </ul>
          </aside>
        )}
      </div>
    </main>
  );
}
