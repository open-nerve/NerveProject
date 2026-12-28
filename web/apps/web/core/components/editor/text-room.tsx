/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { createElement, useMemo, type ReactNode } from "react";
import { cn } from "@nerve/utils";

/**
 * What the editor draws of a stored text, with its classes, which say how high each is. LINES hold words. What holds
 * blocks holds words only in a paragraph, which the editor puts them in.
 */
const HEADING = "editor-heading-block";
const LINES: Record<string, string | undefined> = {
  p: "editor-paragraph-block",
  h1: HEADING,
  h2: HEADING,
  h3: HEADING,
  h4: HEADING,
  h5: HEADING,
  h6: HEADING,
};
const FRAMES: Record<string, string | undefined> = {
  ul: "list-disc pl-7 space-y-(--list-spacing-y)",
  ol: "list-decimal pl-7 space-y-(--list-spacing-y)",
  li: "not-prose space-y-2",
  blockquote: undefined,
};
const TASKS = '[data-type="taskList"]';
const RULE = 'hr, [data-type="horizontalRule"]';
const CALLOUT = '[data-block-type="callout-component"]';
const BLOCKS = [...Object.keys(LINES), ...Object.keys(FRAMES), "pre, table", RULE, CALLOUT].join();
/** How wide the editor makes a column of a cell that says no width, and what it takes each column to be at the least. */
const [COLUMN, LEAST] = [150, 100];

/** An element of a text, whose blocks and words have no names to tell them apart by. */
const drawn = (tag: string, props: object, children: ReactNode[]) => createElement(tag, props, ...children);

/** The words in the nodes, and the breaks of their lines; of none, a line all the same. */
function wordsOf(nodes: Node[]): ReactNode[] {
  const words = nodes.flatMap((node): ReactNode[] => {
    if (node instanceof HTMLBRElement) return [createElement("br")];
    return node instanceof Element && node.querySelector("br") ? wordsOf([...node.childNodes]) : [node.textContent];
  });
  return words.some(Boolean) ? words : ["\u00a0"];
}
const paragraphOf = (nodes: Node[]) => drawn("p", { className: LINES.p }, wordsOf(nodes));

/** What is in a frame: its blocks, and a paragraph of the words beside them. */
function blocksOf(frame: Element): ReactNode[] {
  const blocks: ReactNode[] = [];
  let loose: Node[] = [];
  const endLine = () => {
    if (loose.some((node) => node.textContent?.trim())) blocks.push(paragraphOf(loose));
    loose = [];
  };
  for (const node of frame.childNodes) {
    if (node instanceof Element && (node.matches(BLOCKS) || node.querySelector(BLOCKS))) {
      endLine();
      blocks.push(blockOf(node));
    } else loose.push(node);
  }
  endLine();
  return blocks.length ? blocks : [paragraphOf([])];
}

function blockOf(element: Element): ReactNode {
  const { localName: tag } = element;
  if (element instanceof HTMLTableElement) return tableOf(element);
  if (tag in LINES) return drawn(tag, { className: LINES[tag] }, wordsOf([...element.childNodes]));
  if (tag === "pre")
    return (
      <div>
        <pre className="my-2 p-4">
          <code className="block whitespace-pre-wrap">{element.textContent}</code>
        </pre>
      </div>
    );
  if (element.matches(RULE))
    return (
      <div data-type="horizontalRule" className="py-4">
        <div />
      </div>
    );
  if (element.matches(TASKS))
    return drawn(
      "ul",
      { "data-type": "taskList", className: "not-prose pl-2 space-y-2" },
      [...element.children].map(taskOf)
    );
  // beside its picture, which is as high as a callout is at the least
  if (element.matches(CALLOUT)) return drawn("div", { className: "my-2 min-h-16 p-4 pl-16" }, blocksOf(element));
  return drawn(tag in FRAMES ? tag : "div", { className: FRAMES[tag] }, blocksOf(element));
}

/** An item of a list of tasks: what it says is beside its box, which takes no height. */
const taskOf = (task: Element) =>
  drawn("li", { className: "relative" }, [drawn("div", {}, blocksOf(task.querySelector(":scope > div") ?? task))]);

/** A table in the editor's frame, all its rows in one part, its columns as wide as the cells of its first row say. */
function tableOf({ rows: [...rows] }: HTMLTableElement): ReactNode {
  const widths = [...(rows[0]?.cells ?? [])].flatMap((cell) => {
    const given = cell.getAttribute("colwidth")?.split(",") ?? [COLUMN];
    return Array.from({ length: cell.colSpan }, (_, column) => Number(given[column]) || undefined);
  });
  const width = widths.reduce<number>((sum, column) => sum + (column ?? LEAST), 0);
  const columns = widths.map((column) => createElement("col", { style: { width: column } }));
  return (
    <div className="table-wrapper">
      <table style={widths.includes(undefined) ? { minWidth: width } : { width }}>
        {drawn("colgroup", {}, columns)}
        {drawn("tbody", {}, rows.map(rowOf))}
      </table>
    </div>
  );
}
const rowOf = ({ cells: [...cells] }: HTMLTableRowElement) => drawn("tr", {}, cells.map(cellOf));
const cellOf = (cell: HTMLTableCellElement) =>
  drawn(cell.localName, { colSpan: cell.colSpan, rowSpan: cell.rowSpan }, blocksOf(cell));

function readText(html: string | undefined): ReactNode[] {
  const { body } = new DOMParser().parseFromString(html ?? "", "text/html");
  for (const unread of body.querySelectorAll("script, style")) unread.remove();
  return blocksOf(body);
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
  const blocks = useMemo(() => readText(html), [html]);
  return (
    <div aria-hidden className={cn("editor-container line-spacing-regular invisible w-full", fontSize, className)}>
      {/* a space after a full last line takes one of its own: the editor says so in styles that come with it */}
      {drawn("div", { className: "tiptap ProseMirror prose-brand max-w-full prose whitespace-break-spaces!" }, blocks)}
    </div>
  );
}
