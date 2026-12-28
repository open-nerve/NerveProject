/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useMemo } from "react";
import { cn } from "@nerve/utils";

/** What a line of a text is drawn as, and the editor's classes for it, which say its height. */
const HEADING = "editor-heading-block";
const LINES = {
  p: "editor-paragraph-block",
  pre: "my-2 p-4 whitespace-pre-wrap",
  h1: HEADING,
  h2: HEADING,
  h3: HEADING,
  h4: HEADING,
  h5: HEADING,
  h6: HEADING,
} as const;
const BLOCKS = [...Object.keys(LINES), "li", "td", "th", "summary"].join();

type Line = { as: keyof typeof LINES; text: string };

/** The lines of a stored text, of its blocks that hold no other: read in a document that loads and runs nothing. */
function linesOf(html: string | undefined): Line[] {
  const { body } = new DOMParser().parseFromString(html ?? "", "text/html");
  const lines = [...body.querySelectorAll(BLOCKS)]
    .filter((block) => !block.querySelector(BLOCKS))
    .map(({ localName, textContent }) => ({
      as: localName in LINES ? (localName as Line["as"]) : "p",
      text: textContent ?? "",
    }));
  return lines.length ? lines : [{ as: "p", text: "" }];
}

type Props = {
  html: string | undefined;
  /** The editor's own frame's. */
  className?: string;
  fontSize?: string;
};

/**
 * The room a stored text takes, kept free while its editor is still being loaded, so that what is under it stays where it
 * is: its lines, unseen, in the editor's styles, which the page has. An image's height nobody knows before it is there.
 */
export function TextRoom({ html, className, fontSize = "large-font" }: Props) {
  const lines = useMemo(() => linesOf(html), [html]);
  return (
    <div aria-hidden className={cn("editor-container line-spacing-regular invisible", fontSize, className)}>
      <div className="tiptap ProseMirror prose-brand max-w-full prose">
        {lines.map(({ as: Tag, text }, index) => (
          // oxlint-disable-next-line react/no-array-index-key -- the lines of one text, which have no names
          <Tag key={index} className={LINES[Tag]}>
            {Tag === "pre" ? <code>{text}</code> : text || "\u00a0"}
          </Tag>
        ))}
      </div>
    </div>
  );
}
