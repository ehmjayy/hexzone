/**
 * Zero-dependency Markdown parser producing a structured AST and Table of Contents.
 *
 * Supports headings (with GitHub-compatible anchor slugs), paragraphs, blockquotes,
 * fenced code blocks, GFM tables, ordered/unordered lists, horizontal rules,
 * inline formatting (bold, italic, code, strikethrough, math), and links.
 */

export type InlineNode =
  | { type: "text"; value: string }
  | { type: "code"; value: string }
  | { type: "math"; value: string }
  | { type: "strong"; children: InlineNode[] }
  | { type: "em"; children: InlineNode[] }
  | { type: "del"; children: InlineNode[] }
  | { type: "link"; href: string; children: InlineNode[] };

export type TableAlign = "left" | "center" | "right" | null;

export interface ListItem {
  children: BlockNode[];
}

export type BlockNode =
  | { type: "heading"; level: 1 | 2 | 3 | 4 | 5 | 6; id: string; children: InlineNode[]; text: string }
  | { type: "paragraph"; children: InlineNode[] }
  | { type: "code"; lang: string; value: string }
  | { type: "blockquote"; children: BlockNode[] }
  | { type: "list"; ordered: boolean; start: number; items: ListItem[] }
  | { type: "table"; headers: InlineNode[][]; alignments: TableAlign[]; rows: InlineNode[][][] }
  | { type: "hr" };

export interface TocEntry {
  level: 1 | 2 | 3 | 4 | 5 | 6;
  id: string;
  text: string;
}

export interface ParsedMarkdown {
  blocks: BlockNode[];
  toc: TocEntry[];
  title: string | null;
}

/**
 * Generates GitHub-compatible heading anchor slugs:
 * lowercases, strips non-[a-z0-9 _-] characters, and converts spaces to '-'.
 */
export function slugifyHeading(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\p{L}\p{N} _-]/gu, "")
    .replace(/ /g, "-");
}

function stripInlineSyntax(nodes: InlineNode[]): string {
  let out = "";
  for (const node of nodes) {
    if (node.type === "text" || node.type === "code" || node.type === "math") {
      out += node.value;
    } else {
      out += stripInlineSyntax(node.children);
    }
  }
  return out;
}

export function parseInline(text: string): InlineNode[] {
  const nodes: InlineNode[] = [];
  let i = 0;

  const pushText = (chunk: string) => {
    if (!chunk) return;
    const prev = nodes[nodes.length - 1];
    if (prev && prev.type === "text") {
      prev.value += chunk;
    } else {
      nodes.push({ type: "text", value: chunk });
    }
  };

  while (i < text.length) {
    // Escaped ASCII punctuation
    if (text[i] === "\\" && i + 1 < text.length && /[\\`*_{}[\]()#+\-.!|~$]/.test(text[i + 1])) {
      pushText(text[i + 1]);
      i += 2;
      continue;
    }

    // Inline code span
    if (text[i] === "`") {
      let ticks = 0;
      while (i + ticks < text.length && text[i + ticks] === "`") ticks++;
      const fence = "`".repeat(ticks);
      const closeIdx = text.indexOf(fence, i + ticks);
      if (closeIdx !== -1) {
        const raw = text.slice(i + ticks, closeIdx).replace(/\r?\n/g, " ");
        nodes.push({ type: "code", value: raw });
        i = closeIdx + ticks;
        continue;
      }
      pushText(fence);
      i += ticks;
      continue;
    }

    // HTML comments (e.g. <!-- x-release-please-version -->) are hidden in rendered output
    if (text.startsWith("<!--", i)) {
      const closeIdx = text.indexOf("-->", i + 4);
      if (closeIdx !== -1) {
        i = closeIdx + 3;
        continue;
      }
    }

    // Inline math $...$ (single dollar, non-space-padded, non-numeric currency)
    if (
      text[i] === "$" &&
      text[i + 1] !== "$" &&
      text[i + 1] !== " " &&
      i + 1 < text.length
    ) {
      let end = i + 1;
      let found = -1;
      while (end < text.length) {
        if (text[end] === "\\" && end + 1 < text.length) {
          end += 2;
          continue;
        }
        if (text[end] === "$") {
          if (text[end - 1] !== " ") {
            found = end;
          }
          break;
        }
        end++;
      }
      if (found > i + 1) {
        const mathContent = text.slice(i + 1, found);
        // Only treat as math if it isn't purely a currency amount like $5
        if (!/^\d+(?:[.,]\d+)?$/.test(mathContent)) {
          nodes.push({ type: "math", value: mathContent });
          i = found + 1;
          continue;
        }
      }
    }

    // Markdown link [label](href)
    if (text[i] === "[") {
      const closeBracket = findMatchingBracket(text, i);
      if (closeBracket !== -1 && text[closeBracket + 1] === "(") {
        const closeParen = findMatchingParen(text, closeBracket + 1);
        if (closeParen !== -1) {
          const label = text.slice(i + 1, closeBracket);
          const rawHref = text.slice(closeBracket + 2, closeParen).trim();
          const href = rawHref.split(/\s+/)[0] ?? "";
          nodes.push({
            type: "link",
            href,
            children: parseInline(label),
          });
          i = closeParen + 1;
          continue;
        }
      }
    }

    // Strikethrough ~~...~~
    if (text.startsWith("~~", i)) {
      const closeIdx = text.indexOf("~~", i + 2);
      if (closeIdx > i + 2) {
        nodes.push({
          type: "del",
          children: parseInline(text.slice(i + 2, closeIdx)),
        });
        i = closeIdx + 2;
        continue;
      }
    }

    // Bold **...** or __...__
    if (text.startsWith("**", i) || text.startsWith("__", i)) {
      const marker = text.slice(i, i + 2);
      const closeIdx = text.indexOf(marker, i + 2);
      if (closeIdx > i + 2 && text[i + 2] !== " ") {
        nodes.push({
          type: "strong",
          children: parseInline(text.slice(i + 2, closeIdx)),
        });
        i = closeIdx + 2;
        continue;
      }
    }

    // Italic *...* or _..._
    if ((text[i] === "*" || text[i] === "_") && text[i + 1] !== text[i]) {
      const marker = text[i];
      // For underscore, avoid splitting snake_case identifiers like `from_lat_lon`
      const prevChar = i > 0 ? text[i - 1] : " ";
      const validStart = marker === "*" || !/[a-zA-Z0-9]/.test(prevChar);
      if (validStart && text[i + 1] !== " ") {
        let closeIdx = i + 1;
        while (closeIdx < text.length) {
          if (text[closeIdx] === "\\" && closeIdx + 1 < text.length) {
            closeIdx += 2;
            continue;
          }
          if (text[closeIdx] === "`") {
            const nextTick = text.indexOf("`", closeIdx + 1);
            if (nextTick !== -1) {
              closeIdx = nextTick + 1;
              continue;
            }
          }
          if (text[closeIdx] === marker && text[closeIdx - 1] !== " ") {
            const afterChar = closeIdx + 1 < text.length ? text[closeIdx + 1] : " ";
            if (marker === "*" || !/[a-zA-Z0-9]/.test(afterChar)) {
              break;
            }
          }
          closeIdx++;
        }
        if (closeIdx < text.length && text[closeIdx] === marker && closeIdx > i + 1) {
          nodes.push({
            type: "em",
            children: parseInline(text.slice(i + 1, closeIdx)),
          });
          i = closeIdx + 1;
          continue;
        }
      }
    }

    pushText(text[i]);
    i++;
  }

  return nodes;
}

function findMatchingBracket(text: string, openIdx: number): number {
  let depth = 0;
  for (let i = openIdx; i < text.length; i++) {
    if (text[i] === "\\" && i + 1 < text.length) {
      i++;
      continue;
    }
    if (text[i] === "[") depth++;
    else if (text[i] === "]") {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function findMatchingParen(text: string, openIdx: number): number {
  let depth = 0;
  for (let i = openIdx; i < text.length; i++) {
    if (text[i] === "\\" && i + 1 < text.length) {
      i++;
      continue;
    }
    if (text[i] === "(") depth++;
    else if (text[i] === ")") {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function splitTableRow(line: string): string[] {
  let trimmed = line.trim();
  if (trimmed.startsWith("|")) trimmed = trimmed.slice(1);
  if (trimmed.endsWith("|")) trimmed = trimmed.slice(0, -1);

  const cells: string[] = [];
  let current = "";
  let inCode = false;

  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (ch === "\\" && i + 1 < trimmed.length && trimmed[i + 1] === "|") {
      current += "|";
      i++;
      continue;
    }
    if (ch === "`") {
      inCode = !inCode;
      current += ch;
      continue;
    }
    if (ch === "|" && !inCode) {
      cells.push(current.trim());
      current = "";
      continue;
    }
    current += ch;
  }
  cells.push(current.trim());
  return cells;
}

function parseTableDelimiter(line: string): TableAlign[] | null {
  if (!line.includes("|")) return null;
  const cells = splitTableRow(line);
  if (cells.length === 0) return null;

  const alignments: TableAlign[] = [];
  for (const cell of cells) {
    if (!/^:?-{3,}:?$/.test(cell)) {
      return null;
    }
    const left = cell.startsWith(":");
    const right = cell.endsWith(":");
    if (left && right) alignments.push("center");
    else if (right) alignments.push("right");
    else if (left) alignments.push("left");
    else alignments.push(null);
  }
  return alignments;
}

function isHorizontalRule(line: string): boolean {
  return /^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/.test(line);
}

function matchListMarker(line: string): {
  indent: number;
  ordered: boolean;
  start: number;
  content: string;
} | null {
  const ulMatch = line.match(/^(\s*)[-*+]\s+(.*)$/);
  if (ulMatch) {
    return {
      indent: ulMatch[1].length,
      ordered: false,
      start: 1,
      content: ulMatch[2],
    };
  }
  const olMatch = line.match(/^(\s*)(\d+)\.\s+(.*)$/);
  if (olMatch) {
    return {
      indent: olMatch[1].length,
      ordered: true,
      start: Number(olMatch[2]),
      content: olMatch[3],
    };
  }
  return null;
}

interface SlugState {
  counts: Map<string, number>;
  toc: TocEntry[];
}

function parseBlocks(lines: string[], slugState: SlugState, collectToc: boolean): BlockNode[] {
  const blocks: BlockNode[] = [];
  let idx = 0;

  while (idx < lines.length) {
    const line = lines[idx];

    // Blank line
    if (!line.trim()) {
      idx++;
      continue;
    }

    // Fenced code block (``` or ~~~)
    const fenceMatch = line.match(/^\s{0,3}(```+|~~~+)\s*([^\s`]*)\s*$/);
    if (fenceMatch) {
      const fence = fenceMatch[1];
      const lang = fenceMatch[2] || "text";
      const codeLines: string[] = [];
      idx++;
      while (idx < lines.length) {
        if (lines[idx].trimStart().startsWith(fence) && lines[idx].trim() === fence) {
          idx++;
          break;
        }
        codeLines.push(lines[idx]);
        idx++;
      }
      blocks.push({
        type: "code",
        lang,
        value: codeLines.join("\n"),
      });
      continue;
    }

    // Heading (#..######)
    const headingMatch = line.match(/^\s{0,3}(#{1,6})\s+(.+?)\s*#*$/);
    if (headingMatch) {
      const level = headingMatch[1].length as 1 | 2 | 3 | 4 | 5 | 6;
      const rawText = headingMatch[2].trim();
      const children = parseInline(rawText);
      const plainText = stripInlineSyntax(children).trim();
      const baseSlug = slugifyHeading(plainText) || "section";
      const seen = slugState.counts.get(baseSlug) ?? 0;
      slugState.counts.set(baseSlug, seen + 1);
      const id = seen === 0 ? baseSlug : `${baseSlug}-${seen}`;

      if (collectToc) {
        slugState.toc.push({ level, id, text: plainText });
      }

      blocks.push({
        type: "heading",
        level,
        id,
        children,
        text: plainText,
      });
      idx++;
      continue;
    }

    // Horizontal rule
    if (isHorizontalRule(line)) {
      blocks.push({ type: "hr" });
      idx++;
      continue;
    }

    // Blockquote
    if (/^\s{0,3}>\s?/.test(line)) {
      const quoteLines: string[] = [];
      while (idx < lines.length && (/^\s{0,3}>\s?/.test(lines[idx]) || (lines[idx].trim() !== "" && quoteLines.length > 0 && !/^\s{0,3}(#{1,6}\s|```|~~~|[-*_]{3,})/.test(lines[idx]) && !matchListMarker(lines[idx])))) {
        if (/^\s{0,3}>\s?/.test(lines[idx])) {
          quoteLines.push(lines[idx].replace(/^\s{0,3}>\s?/, ""));
        } else {
          quoteLines.push(lines[idx]);
        }
        idx++;
      }
      blocks.push({
        type: "blockquote",
        children: parseBlocks(quoteLines, slugState, false),
      });
      continue;
    }

    // GFM Table
    if (line.includes("|") && idx + 1 < lines.length) {
      const alignments = parseTableDelimiter(lines[idx + 1]);
      if (alignments) {
        const headerCells = splitTableRow(line);
        if (headerCells.length === alignments.length) {
          const headers = headerCells.map((c) => parseInline(c));
          const rows: InlineNode[][][] = [];
          idx += 2;
          while (idx < lines.length && lines[idx].trim() && lines[idx].includes("|")) {
            const rowCells = splitTableRow(lines[idx]);
            const normalizedCells = alignments.map((_, colIdx) =>
              parseInline(rowCells[colIdx] ?? ""),
            );
            rows.push(normalizedCells);
            idx++;
          }
          blocks.push({
            type: "table",
            headers,
            alignments,
            rows,
          });
          continue;
        }
      }
    }

    // List (ordered or unordered)
    const firstMarker = matchListMarker(line);
    if (firstMarker) {
      const ordered = firstMarker.ordered;
      const start = firstMarker.start;
      const baseIndent = firstMarker.indent;
      const items: ListItem[] = [];

      while (idx < lines.length) {
        const marker = matchListMarker(lines[idx]);
        if (!marker || marker.indent < baseIndent) break;
        if (marker.indent === baseIndent && marker.ordered !== ordered) break;

        if (marker.indent === baseIndent) {
          const itemLines: string[] = [marker.content];
          idx++;
          while (idx < lines.length) {
            const nextLine = lines[idx];
            if (!nextLine.trim()) {
              // Peek ahead to see if another indented line or list item follows
              if (idx + 1 < lines.length) {
                const afterBlank = lines[idx + 1];
                const afterMarker = matchListMarker(afterBlank);
                if (afterMarker && afterMarker.indent > baseIndent) {
                  itemLines.push("");
                  idx++;
                  continue;
                }
                if (!afterMarker && /^\s{2,}\S/.test(afterBlank)) {
                  itemLines.push("");
                  idx++;
                  continue;
                }
              }
              break;
            }
            const nextMarker = matchListMarker(nextLine);
            if (nextMarker && nextMarker.indent <= baseIndent) {
              break;
            }
            if (nextMarker && nextMarker.indent > baseIndent) {
              itemLines.push(nextLine.slice(Math.min(nextLine.length, baseIndent + 2)));
              idx++;
              continue;
            }
            if (/^\s{2,}/.test(nextLine)) {
              itemLines.push(nextLine.replace(/^\s{2}/, ""));
              idx++;
              continue;
            }
            // Lazy continuation of the current item paragraph
            itemLines.push(nextLine.trimStart());
            idx++;
          }

          items.push({
            children: parseBlocks(itemLines, slugState, false),
          });
        } else {
          break;
        }
      }

      blocks.push({
        type: "list",
        ordered,
        start,
        items,
      });
      continue;
    }

    // Paragraph: collect contiguous non-blank lines until another block starter
    const paraLines: string[] = [line];
    idx++;
    while (idx < lines.length) {
      const next = lines[idx];
      if (!next.trim()) break;
      if (/^\s{0,3}(#{1,6}\s|```|~~~|>\s?)/.test(next)) break;
      if (isHorizontalRule(next)) break;
      if (matchListMarker(next)) break;
      if (next.includes("|") && idx + 1 < lines.length && parseTableDelimiter(lines[idx + 1])) break;
      paraLines.push(next);
      idx++;
    }
    blocks.push({
      type: "paragraph",
      children: parseInline(paraLines.join(" ").trim()),
    });
  }

  return blocks;
}

export function parseMarkdown(markdown: string): ParsedMarkdown {
  const normalized = markdown.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const lines = normalized.split("\n");
  const slugState: SlugState = {
    counts: new Map<string, number>(),
    toc: [],
  };
  const blocks = parseBlocks(lines, slugState, true);
  const titleHeading = blocks.find(
    (b): b is Extract<BlockNode, { type: "heading" }> => b.type === "heading" && b.level === 1,
  );
  return {
    blocks,
    toc: slugState.toc,
    title: titleHeading ? titleHeading.text : null,
  };
}
