import { type MouseEvent, useEffect, useMemo } from "react";
import conceptsMarkdown from "../../../../docs/CONCEPTS.md?raw";
import specMarkdown from "../../../../SPEC.md?raw";
import comparisonsMarkdown from "../../../../docs/COMPARISONS.md?raw";
import requirementsMarkdown from "../../../../REQUIREMENTS.md?raw";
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
  onNavigate: (path: string, hash?: string) => void;
}

const DOC_SOURCES: Record<DocId, string> = {
  concepts: conceptsMarkdown,
  spec: specMarkdown,
  comparisons: comparisonsMarkdown,
  requirements: requirementsMarkdown,
};

export function DocsPage({ docId, hashAnchor, baseUrl, onNavigate }: DocsPageProps) {
  const currentIdx = Math.max(
    0,
    DOC_ROUTES.findIndex((doc) => doc.id === docId),
  );
  const currentDoc = DOC_ROUTES[currentIdx];
  const prevDoc = currentIdx > 0 ? DOC_ROUTES[currentIdx - 1] : null;
  const nextDoc = currentIdx < DOC_ROUTES.length - 1 ? DOC_ROUTES[currentIdx + 1] : null;

  const parsed = useMemo(() => parseMarkdown(DOC_SOURCES[docId]), [docId]);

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
  }, [docId, hashAnchor]);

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
        <aside className="page-sidebar" aria-label="Documentation navigation">
          <div className="sidebar-section">
            <div className="sidebar-kicker">Documentation</div>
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
                    <span className="sidebar-link-title">{doc.shortTitle}</span>
                    <span className="sidebar-badge mono">{doc.badge}</span>
                  </a>
                );
              })}
            </nav>
          </div>

          <div className="sidebar-cta-card">
            <div className="sidebar-cta-title">Interactive Globe</div>
            <p className="sidebar-cta-text">
              Explore live octants, sub-triangles, and neighbor edges on the 3D map.
            </p>
            <a
              href={buildFullPath("/", baseUrl)}
              className="sidebar-cta-btn"
              onClick={(ev) => handleNavClick(ev, "/")}
            >
              Open Explorer →
            </a>
          </div>
        </aside>

        <article className="page-article">
          <div className="article-meta-bar">
            <div className="article-breadcrumbs">
              <span className="article-badge mono">{currentDoc.badge}</span>
              <span className="article-repo-path mono">{currentDoc.repoPath}</span>
            </div>
            <a
              href={`${GITHUB_BLOB_BASE}/${currentDoc.repoPath}`}
              target="_blank"
              rel="noopener noreferrer"
              className="article-source-link"
            >
              View source on GitHub ↗
            </a>
          </div>

          <MarkdownView
            blocks={parsed.blocks}
            sourceRepoPath={currentDoc.repoPath}
            baseUrl={baseUrl}
            onNavigate={onNavigate}
          />

          <nav className="doc-pager" aria-label="Document pagination">
            {prevDoc ? (
              <a
                href={buildFullPath(prevDoc.path, baseUrl)}
                className="doc-pager-card"
                onClick={(ev) => handleNavClick(ev, prevDoc.path)}
              >
                <span className="doc-pager-dir">← Previous</span>
                <span className="doc-pager-title">{prevDoc.title}</span>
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
                <span className="doc-pager-dir">Next →</span>
                <span className="doc-pager-title">{nextDoc.title}</span>
              </a>
            )}
          </nav>
        </article>

        {tocItems.length > 0 && (
          <aside className="page-toc" aria-label="On this page">
            <div className="toc-title">On this page</div>
            <ul className="toc-list">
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
