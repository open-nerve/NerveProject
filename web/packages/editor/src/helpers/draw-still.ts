/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { getSchema } from "@tiptap/core";
import { DOMSerializer } from "@tiptap/pm/model";
import type { DOMOutputSpec, Node as ProseMirrorNode } from "@tiptap/pm/model";
// constants
import { COLORS_LIST } from "@/constants/common";
import { CORE_EXTENSIONS } from "@/constants/extension";
// extensions
import { CALLOUT_CLASS, CALLOUT_CONTENT_CLASS } from "@/extensions/callout/block";
import { CODE_BLOCK_CLASS, CODE_BLOCK_CONTENT_CLASS } from "@/extensions/code/code-block-node-view";
import { CoreEditorExtensions } from "@/extensions/extensions";
import { IMAGE_NODE_CLASS } from "@/extensions/custom-image/components/node-view";
import { MENTION_CLASS } from "@/extensions/mentions/mention-node-view";
import { EMentionComponentAttributeNames } from "@/extensions/mentions/types";
import type { TMentionComponentAttributes } from "@/extensions/mentions/types";
import { CELL_MIN_WIDTH, TableView } from "@/extensions/table/table/table-view";
import { taskName } from "@/extensions/task-list";
// types
import type { TCallbackMentionComponentProps } from "@/types";
// local imports
import { readStoredHTML } from "./stored-html";

/** What an editor shows of a document, without an editor. */
export type StillDrawing = {
  content: DocumentFragment;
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
const views = (
  drawing: Omit<StillDrawing, "content">,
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
    return [
      "div",
      [
        "div",
        { class: CALLOUT_CLASS, style: color ? `background-color: ${color}` : null },
        ["div", { class: "size-8 flex-shrink-0" }],
        ["div", { class: CALLOUT_CONTENT_CLASS }, 0],
      ],
    ];
  },
  [CORE_EXTENSIONS.TABLE]: (node) => new TableView(node, CELL_MIN_WIDTH),
  [CORE_EXTENSIONS.CUSTOM_IMAGE]: () => {
    drawing.isPartial = true;
    return ["div", ["div", { class: IMAGE_NODE_CLASS }, unavailable]];
  },
  [CORE_EXTENSIONS.IMAGE]: () => ["div", unavailable],
});

let schema: ReturnType<typeof getSchema> | undefined;

/** `unavailable` is what stands where an image is not loaded. */
export const drawStill = (html: string, unavailable: string): StillDrawing => {
  schema ??= getSchema(CoreEditorExtensions(EMPTY_EDITOR));
  const drawing: Omit<StillDrawing, "content"> = { mentions: [], isPartial: false };
  const serializer = new DOMSerializer(
    { ...DOMSerializer.nodesFromSchema(schema), ...views(drawing, unavailable) },
    DOMSerializer.marksFromSchema(schema)
  );
  const doc = schema.nodeFromJSON(readStoredHTML(html, schema));
  const content = serializer.serializeFragment(doc.content) as DocumentFragment;
  for (const task of content.querySelectorAll('li[data-type="taskItem"]'))
    task.querySelector("input")!.ariaLabel = taskName(task.textContent ?? "");
  // ProseMirror ends a line that nothing is seen in the end of with one, too: it would have no height.
  for (const text of content.querySelectorAll("p,h1,h2,h3,h4,h5,h6,pre > code"))
    text.append(document.createElement("br"));
  return { ...drawing, content };
};
