/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { Fragment, Slice, type Node } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { v4 as uuid } from "uuid";
import type { Editor } from "@tiptap/core";
import { CORE_EDITOR_META } from "@/constants/meta";
import type { CustomImageExtensionStorage } from "./types";
import { isImageID } from "./input";

const isImage = ({ type }: Node) => type.name === "image" || type.name === "imageComponent";

/**
 * The slice without its ends, as far as they hold nothing but images that are left out. A block that held only one would
 * be an empty block at the end of the paste. So would the paragraph that the parser gives a list item to start with,
 * before it puts the image behind the list. What belongs to a table is taken whole, as its cells hold each other in place.
 */
const trimEnds = (slice: Slice, doc: Node, isLeftOut: (node: Node) => boolean): Slice => {
  const leftOut: number[] = [];
  const kept: { from: number; to: number }[] = [];
  doc.descendants((node, pos) => {
    if (isLeftOut(node)) leftOut.push(pos);
    else if (node.isLeaf || node.type.spec.tableRole) {
      kept.push({ from: pos, to: pos + node.nodeSize });
      return false;
    }
  });
  if (!leftOut.length) return slice;
  const first = kept[0];
  const last = kept.at(-1);
  if (!first || !last) return Slice.empty;
  let { content, openStart, openEnd } = slice;
  // what is at the end now is open there as far as it was at the end before
  if (leftOut.some((pos) => pos > last.from)) {
    const $to = doc.resolve(last.to);
    content = content.cut(0, last.to);
    openEnd = 0;
    while (openEnd < slice.openEnd && $to.indexAfter(openEnd) === $to.node(openEnd).childCount) openEnd++;
  }
  if (leftOut.some((pos) => pos < first.from)) {
    const $from = doc.resolve(first.from);
    content = content.cut(first.from);
    openStart = 0;
    while (openStart < slice.openStart && $from.index(openStart) === 0) openStart++;
  }
  return new Slice(content, openStart, openEnd);
};

/** Clipboard IDs are untrusted references, even when the sender claims an uploaded/same-document node. */
export function imagePaste(editor: Editor, storage: CustomImageExtensionStorage) {
  let moving = false;
  return new Plugin({
    key: new PluginKey("image-paste"),
    appendTransaction(transactions, _old, state) {
      if (!transactions.some((tr) => tr.docChanged)) return null;
      // Kept for undo, which ends with the document that the files were uploaded to. The next one has its own.
      if (transactions.some((tr) => tr.getMeta(CORE_EDITOR_META.REPLACES_DOCUMENT))) storage.completed.clear();
      const tr = state.tr;
      const waiting = new Set<string>();
      state.doc.descendants((node, pos) => {
        if (node.type.name !== "imageComponent" || node.attrs.src) return;
        const id = node.attrs.id;
        const completed = storage.completed.get(id);
        if (completed) tr.setNodeMarkup(pos, undefined, { ...node.attrs, src: completed, status: "uploaded" });
        // A file goes to its image by the id, so the copy of an image without one yet (in a duplicated block) gets its own.
        else if (waiting.has(id)) tr.setNodeMarkup(pos, undefined, { ...node.attrs, id: uuid() });
        else waiting.add(id);
      });
      return tr.docChanged ? tr.setMeta("addToHistory", false) : null;
    },
    props: {
      handleDOMEvents: {
        drop(view, event) {
          // Only an actual in-memory drag can preserve ownership. Clipboard attributes never enter this branch.
          const copies =
            view.someProp("dragCopies", (test) => test(event)) ??
            (/Mac|iP(hone|ad|od)/.test(navigator.platform) ? event.altKey : event.ctrlKey);
          moving = !copies && !!view.dragging;
          queueMicrotask(() => {
            moving = false;
          });
          return false;
        },
        paste() {
          moving = false;
          return false;
        },
      },
      transformPasted(slice) {
        if (moving) {
          moving = false;
          return slice;
        }
        const { images } = storage;
        const isLeftOut = (node: Node) =>
          isImage(node) &&
          (node.type.name === "image" ||
            !editor.isEditable ||
            !images?.write ||
            images.signal.aborted ||
            !isImageID(node.attrs.src));
        // What is closed goes into the document as it is, so it has to be whole: a cell left empty would be read back from
        // the page as a paragraph that the user has added. What is open is completed by the nodes that it goes into.
        const take = (content: Fragment, openStart: number, openEnd: number): Fragment => {
          const nodes: Node[] = [];
          content.forEach((node, _offset, index) => {
            if (isLeftOut(node)) return;
            if (isImage(node)) {
              const id = uuid();
              storage.fileMap.set(id, { sourceID: node.attrs.src, autoStart: true });
              nodes.push(node.type.create({ ...node.attrs, id, src: null, status: "pending" }));
              return;
            }
            if (node.isLeaf) {
              nodes.push(node);
              return;
            }
            const start = index === 0 ? openStart : 0;
            const end = index === content.childCount - 1 ? openEnd : 0;
            const inner = take(node.content, Math.max(start - 1, 0), Math.max(end - 1, 0));
            const taken = start || end ? node.copy(inner) : node.type.createAndFill(node.attrs, inner, node.marks);
            if (taken) nodes.push(taken);
          });
          return Fragment.from(nodes);
        };
        const { content, openStart, openEnd } = trimEnds(
          slice,
          editor.schema.topNodeType.create(null, slice.content),
          isLeftOut
        );
        return new Slice(take(content, openStart, openEnd), openStart, openEnd);
      },
    },
    view() {
      return {
        destroy() {
          storage.transfers.destroy();
          for (const id of storage.fileMap.keys()) storage.images?.write?.cancel(id);
          storage.fileMap.clear();
          storage.completed.clear();
        },
      };
    },
  });
}
