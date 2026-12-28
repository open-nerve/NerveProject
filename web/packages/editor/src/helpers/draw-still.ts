/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { getSchema } from "@tiptap/core";
import type { DOMOutputSpec, Node as ProseMirrorNode } from "@tiptap/pm/model";
// constants
import { COLORS_LIST } from "@/constants/common";
import { CORE_EXTENSIONS } from "@/constants/extension";
// extensions
import { CALLOUT_CLASS, CALLOUT_CONTENT_CLASS } from "@/extensions/callout/block";
import { CODE_BLOCK_CLASS, CODE_BLOCK_CONTENT_CLASS } from "@/extensions/code/code-block-node-view";
import { CoreEditorExtensions } from "@/extensions/extensions";
import { inItsLink } from "@/extensions/image/image-link";
import { IMAGE_NODE_CLASS } from "@/extensions/custom-image/components/node-view";
import type { TCustomImageAttributes } from "@/extensions/custom-image/types";
import { getImageFrameClass, getKnownImageSize, IMAGE_PLACE_CLASS } from "@/extensions/custom-image/utils";
import { MENTION_CLASS } from "@/extensions/mentions/mention-node-view";
import { EMentionComponentAttributeNames } from "@/extensions/mentions/types";
import type { TMentionComponentAttributes } from "@/extensions/mentions/types";
import { CELL_MIN_WIDTH, TableView } from "@/extensions/table/table/table-view";
import { taskName } from "@/extensions/task-list";
// types
import type { TCallbackMentionComponentProps } from "@/types";
// local imports
import { readStoredHTML } from "./stored-html";
import { writeElement } from "./write-html";

/** What an editor shows of a document, without an editor. */
export type StillDrawing = {
  nodes: ChildNode[];
  /** The mentions, and the elements that React is to draw them in. */
  mentions: { element: HTMLElement; mention: TCallbackMentionComponentProps }[];
  /** Whether it lacks something that is seen, and that only an editor draws: an image, or the colours of code. */
  isPartial: boolean;
};

const EMPTY_EDITOR = {
  disabledExtensions: [],
  editable: false,
  enableHistory: false,
  getEditorMetaData: () => ({ file_assets: [], user_mentions: [] }),
  mentionHandler: { getMentionedEntityDetails: () => undefined, renderComponent: () => null },
};

/**
 * Draws the nodes that have a view in an editor as that does, in elements of the same size. Such a view is within an
 * element of its own, whose margins are those that count beside other blocks.
 */
export const drawnViews = (
  drawing: Omit<StillDrawing, "nodes">,
  unavailable: string
): Record<string, (node: ProseMirrorNode) => DOMOutputSpec> => ({
  [CORE_EXTENSIONS.MENTION]: ({ attrs }) => {
    const mention = attrs as TMentionComponentAttributes;
    const element = document.createElement("div");
    element.className = MENTION_CLASS;
    element.style.whiteSpace = "normal";
    drawing.mentions.push({
      element,
      mention: {
        entity_identifier: mention[EMentionComponentAttributeNames.ENTITY_IDENTIFIER] ?? "",
        entity_name: mention[EMentionComponentAttributeNames.ENTITY_NAME] ?? "user_mention",
      },
    });
    return element;
  },
  [CORE_EXTENSIONS.CODE_BLOCK]: () => {
    drawing.isPartial = true;
    return ["div", ["pre", { class: CODE_BLOCK_CLASS }, ["code", { class: CODE_BLOCK_CONTENT_CLASS }, 0]]];
  },
  [CORE_EXTENSIONS.CALLOUT]: ({ attrs }) => {
    drawing.isPartial = true;
    const color = COLORS_LIST.find(({ key }) => key === attrs["data-background"])?.backgroundColor;
    const style = color ? `background-color: ${color}` : null;
    return [
      "div",
      [
        "div",
        { class: CALLOUT_CLASS, style },
        ["div", { class: "size-8 flex-shrink-0" }],
        ["div", { class: CALLOUT_CONTENT_CLASS }, 0],
      ],
    ];
  },
  [CORE_EXTENSIONS.TABLE]: (node) => new TableView(node, CELL_MIN_WIDTH),
  // Its place says nothing, as the image itself. Without a known size it is a line, as the words are that it is read.
  [CORE_EXTENSIONS.CUSTOM_IMAGE]: ({ attrs }) => {
    drawing.isPartial = true;
    const image = attrs as TCustomImageAttributes;
    const size = getKnownImageSize(image);
    const style = size && `width: ${size.width}; aspect-ratio: ${size.aspectRatio}`;
    const place: DOMOutputSpec = size
      ? ["div", { class: getImageFrameClass(image.alignment) }, ["div", { class: IMAGE_PLACE_CLASS, style }]]
      : ["br"];
    return ["div", ["div", { class: IMAGE_NODE_CLASS }, place]];
  },
  [CORE_EXTENSIONS.IMAGE]: ({ attrs }) => ["div", inItsLink(["span", unavailable], attrs.href)],
});

let schema: ReturnType<typeof getSchema> | undefined;

/** `unavailable` is what stands where an image is that no editor loads. */
export const drawStill = (html: string, unavailable: string): StillDrawing => {
  schema ??= getSchema(CoreEditorExtensions(EMPTY_EDITOR));
  const drawing: Omit<StillDrawing, "nodes"> = { mentions: [], isPartial: false };
  const content = document.createDocumentFragment();
  // The elements become the page's, which would ask for the image of an <img>: those are drawn as words above.
  content.append(
    ...writeElement(schema.nodeFromJSON(readStoredHTML(html, schema)), drawnViews(drawing, unavailable)).childNodes
  );
  for (const task of content.querySelectorAll('li[data-type="taskItem"]')) {
    const checkbox = task.querySelector("input")!;
    checkbox.ariaLabel = taskName(task.textContent ?? "");
    // It can be clicked, also by a key, but not ticked, as in an editor that is only read.
    checkbox.addEventListener("click", (event) => event.preventDefault());
  }
  // ProseMirror ends a line that nothing is seen in the end of with one, too: it would have no height.
  for (const text of content.querySelectorAll("p,h1,h2,h3,h4,h5,h6,pre > code"))
    text.append(document.createElement("br"));
  return { ...drawing, nodes: Array.from(content.childNodes) };
};
