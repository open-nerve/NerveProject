/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { createElement, useMemo, type ReactNode } from "react";
import { cn } from "@nerve/utils";

/** The blocks a text is drawn in, with the editor's classes for each, which say its height. */
const HEADING = "editor-heading-block";
const CLASSES: Record<string, string | undefined> = {
  p: "editor-paragraph-block",
  h1: HEADING,
  h2: HEADING,
  h3: HEADING,
  h4: HEADING,
  h5: HEADING,
  h6: HEADING,
  pre: "my-2 p-4 whitespace-pre-wrap",
  ul: "list-disc pl-7 space-y-(--list-spacing-y)",
  ol: "list-decimal pl-7 space-y-(--list-spacing-y)",
  li: "not-prose space-y-2",
  blockquote: undefined,
  table: undefined,
  tbody: undefined,
  tr: undefined,
  th: undefined,
  td: undefined,
};
const BLOCKS = Object.keys(CLASSES).join();
const NOTHING = "\u00a0";

/** What is in element: its blocks, or, of one that has none, its words. */
function contentOf(element: Element): ReactNode {
  const blocks = [...element.children].filter((child) => child.matches(BLOCKS) || child.querySelector(BLOCKS));
  return blocks.length ? blocks.map(blockOf) : element.textContent || NOTHING;
}
/** A block as the editor draws it, of its words alone; what holds blocks and is none, a callout say, as a frame. */
function blockOf(element: Element, key: number): ReactNode {
  const { localName: tag } = element;
  if (element instanceof HTMLTableElement) return tableOf(element, key);
  const block = createElement(
    tag in CLASSES ? tag : "div",
    {
      key,
      className: CLASSES[tag],
      ...(element instanceof HTMLTableCellElement ? { colSpan: element.colSpan, rowSpan: element.rowSpan } : {}),
    },
    contentOf(element)
  );
  // the editor's has a frame of its own, which keeps its margin at the end of the text
  return tag === "pre" ? <div key={key}>{block}</div> : block;
}
/** A table in the editor's frame, its columns as wide as the cells of its first row are stored to be. */
function tableOf(table: HTMLTableElement, key: number): ReactNode {
  const widths = [...(table.rows[0]?.cells ?? [])].flatMap((cell) => {
    const given = cell.getAttribute("colwidth")?.split(",") ?? [];
    return Array.from({ length: cell.colSpan }, (_, column) => Number.parseInt(given[column] ?? "", 10) || 0);
  });
  const width = widths.every(Boolean) ? widths.reduce((sum, column) => sum + column, 0) : undefined;
  return (
    <div key={key} className="table-wrapper">
      <table style={{ width }}>
        <colgroup>
          {widths.map((column, place) => (
            // oxlint-disable-next-line react/no-array-index-key -- the columns of one table, which have no names
            <col key={place} style={{ width: column || undefined }} />
          ))}
        </colgroup>
        {contentOf(table)}
      </table>
    </div>
  );
}

type Props = {
  html: string | undefined;
  /** The editor's own frame's. */
  className?: string;
  fontSize?: string;
};

/**
 * The room a stored text takes, kept free while its editor is still being loaded, so that what is under it stays where it
 * is: its blocks, unseen, in the editor's styles, which the page has. It is read in a document that loads and runs
 * nothing. An image's height nobody knows before it is there.
 */
export function TextRoom({ html, className, fontSize = "large-font" }: Props) {
  const content = useMemo(() => {
    const { body } = new DOMParser().parseFromString(html ?? "", "text/html");
    return body.querySelector(BLOCKS) ? contentOf(body) : <p className={CLASSES.p}>{contentOf(body)}</p>;
  }, [html]);
  return (
    <div aria-hidden className={cn("editor-container line-spacing-regular invisible", fontSize, className)}>
      <div className="tiptap ProseMirror prose-brand max-w-full prose">{content}</div>
    </div>
  );
}
