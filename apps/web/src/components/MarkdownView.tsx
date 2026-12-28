import { Fragment, type MouseEvent, type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import type { BlockNode, InlineNode } from "../markdownParser.ts";
import { buildFullPath, resolveDocLink } from "../routes.ts";

interface MarkdownViewProps {
  blocks: BlockNode[];
  sourceRepoPath: string;
  baseUrl: string;
  onNavigate: (path: string, hash?: string) => void;
}

function CodeBlock({ lang, value }: { lang: string; value: string }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      // Ignore clipboard failures in restricted contexts.
    }
  };

  return (
    <div className="md-code-block">
      <div className="md-code-toolbar">
        <span className="md-code-lang mono">{lang}</span>
        <button type="button" className="md-copy-btn" onClick={() => void handleCopy()}>
          {copied ? t("common.copied") : t("common.copy")}
        </button>
      </div>
      <pre className="md-pre">
        <code className="mono">{value}</code>
      </pre>
    </div>
  );
}

export function MarkdownView({
  blocks,
  sourceRepoPath,
  baseUrl,
  onNavigate,
}: MarkdownViewProps) {
  const { t } = useTranslation();
  const handleLinkClick = (ev: MouseEvent<HTMLAnchorElement>, href: string) => {
    const resolved = resolveDocLink(href, sourceRepoPath);
    if (resolved.kind === "external") return;
    if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey || ev.button !== 0) {
      return;
    }
    ev.preventDefault();
    if (resolved.kind === "anchor") {
      if (resolved.hash) {
        const el = document.getElementById(resolved.hash);
        if (el) {
          el.scrollIntoView({ behavior: "smooth", block: "start" });
        }
        window.history.replaceState(null, "", `#${resolved.hash}`);
      }
      return;
    }
    onNavigate(resolved.path, resolved.hash || undefined);
  };

  const renderInline = (nodes: InlineNode[], keyPrefix: string): ReactNode[] =>
    nodes.map((node, idx) => {
      const key = `${keyPrefix}-${idx}`;
      switch (node.type) {
        case "text":
          return <Fragment key={key}>{node.value}</Fragment>;
        case "code":
          return (
            <code key={key} className="md-inline-code mono">
              {node.value}
            </code>
          );
        case "math":
          return (
            <span key={key} className="md-math mono">
              {node.value}
            </span>
          );
        case "strong":
          return <strong key={key}>{renderInline(node.children, key)}</strong>;
        case "em":
          return <em key={key}>{renderInline(node.children, key)}</em>;
        case "del":
          return <del key={key}>{renderInline(node.children, key)}</del>;
        case "link": {
          const resolved = resolveDocLink(node.href, sourceRepoPath);
          if (resolved.kind === "external") {
            return (
              <a
                key={key}
                href={resolved.url}
                target="_blank"
                rel="noopener noreferrer"
                className="md-link md-link-external"
              >
                {renderInline(node.children, key)}
              </a>
            );
          }
          const href =
            resolved.kind === "anchor"
              ? `#${resolved.hash}`
              : `${buildFullPath(resolved.path, baseUrl)}${resolved.hash ? `#${resolved.hash}` : ""}`;
          return (
            <a
              key={key}
              href={href}
              className="md-link"
              onClick={(ev) => handleLinkClick(ev, node.href)}
            >
              {renderInline(node.children, key)}
            </a>
          );
        }
      }
    });

  const renderBlocks = (items: BlockNode[], keyPrefix: string): ReactNode[] =>
    items.map((block, idx) => {
      const key = `${keyPrefix}-${idx}`;
      switch (block.type) {
        case "heading": {
          const Tag = `h${block.level}` as const;
          return (
            <Tag key={key} id={block.id} className={`md-heading md-h${block.level}`}>
              <a
                href={`#${block.id}`}
                className="md-anchor"
                aria-label={t("markdown.linkToHeading", { heading: block.text })}
                onClick={(ev) => handleLinkClick(ev, `#${block.id}`)}
              >
                #
              </a>
              <span>{renderInline(block.children, key)}</span>
            </Tag>
          );
        }
        case "paragraph":
          return (
            <p key={key} className="md-p">
              {renderInline(block.children, key)}
            </p>
          );
        case "code":
          return <CodeBlock key={key} lang={block.lang} value={block.value} />;
        case "blockquote":
          return (
            <blockquote key={key} className="md-blockquote">
              {renderBlocks(block.children, key)}
            </blockquote>
          );
        case "hr":
          return <hr key={key} className="md-hr" />;
        case "list": {
          const ListTag = block.ordered ? "ol" : "ul";
          return (
            <ListTag
              key={key}
              className={block.ordered ? "md-ol" : "md-ul"}
              start={block.ordered && block.start !== 1 ? block.start : undefined}
            >
              {block.items.map((item, itemIdx) => (
                <li key={`${key}-li-${itemIdx}`} className="md-li">
                  {renderBlocks(item.children, `${key}-li-${itemIdx}`)}
                </li>
              ))}
            </ListTag>
          );
        }
        case "table":
          return (
            <div key={key} className="md-table-wrap">
              <table className="md-table">
                <thead>
                  <tr>
                    {block.headers.map((cell, cIdx) => (
                      <th
                        key={`${key}-th-${cIdx}`}
                        style={
                          block.alignments[cIdx]
                            ? { textAlign: block.alignments[cIdx] ?? undefined }
                            : undefined
                        }
                      >
                        {renderInline(cell, `${key}-th-${cIdx}`)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {block.rows.map((row, rIdx) => (
                    <tr key={`${key}-tr-${rIdx}`}>
                      {row.map((cell, cIdx) => (
                        <td
                          key={`${key}-td-${rIdx}-${cIdx}`}
                          style={
                            block.alignments[cIdx]
                              ? { textAlign: block.alignments[cIdx] ?? undefined }
                              : undefined
                          }
                        >
                          {renderInline(cell, `${key}-td-${rIdx}-${cIdx}`)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
      }
    });

  return <div className="md-content">{renderBlocks(blocks, "md")}</div>;
}
