/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { Fragment, Slice, type Node } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { v4 as uuid } from "uuid";
import type { Editor } from "@tiptap/core";
import { CORE_EDITOR_META } from "@/constants/meta";
import type { CustomImageExtensionStorage } from "./types";
import { isImageID } from "./input";

const isImage = ({ type }: Node) => type.name === "image" || type.name === "imageComponent";

const isList = ({ type }: Node) => type.isInGroup("list");

/**
 * Whether an empty block is what the parser has left of an element that held only the image: a heading that the image is
 * put behind, or the paragraph that a list item starts with, whose image comes next in it or behind the list. A paragraph
 * that held only an image is not one of these, as it is passed over.
 */
const heldImage = (doc: Node, end: number, image: number) => {
  const $end = doc.resolve(end);
  const block = $end.nodeBefore!;
  // nothing but the ends of blocks is between the two
  if (!block.isTextblock || block.childCount || image - end !== $end.depth - doc.resolve(image).depth) return false;
  return block.type.name !== "paragraph" || ($end.depth > 1 && $end.index() === 1 && isList($end.node(-1)));
};

/**
 * The slice without its ends, as far as they hold nothing but images that are left out. A block that held only one would
 * be an empty block at the end of the paste. One that was copied empty stays, and so does all that is on its other side.
 * What belongs to a table is taken whole, as its cells hold each other in place.
 *
 * The block next to what is cut off was copied whole, and stays so. Only a list goes on in the one that it is pasted
 * into, as it does with all its items.
 */
const trimEnds = (slice: Slice, doc: Node, isLeftOut: (node: Node) => boolean, isBehindText: boolean): Slice => {
  const leftOut: number[] = [];
  const kept: { from: number; to: number }[] = [];
  doc.descendants((node, pos) => {
    if (isLeftOut(node)) {
      leftOut.push(pos);
      if (kept.length && heldImage(doc, kept.at(-1)!.to, pos)) kept.pop();
    } else if (!node.childCount || node.type.spec.tableRole) {
      kept.push({ from: pos, to: pos + node.nodeSize });
      return false;
    }
    return true;
  });
  const first = kept[0];
  const last = kept.at(-1);
  if (!leftOut.length) return slice;
  if (!first || !last) return Slice.empty;
  let { openStart, openEnd } = slice;
  let from = 0;
  let to = slice.content.size;
  // Behind a text, ProseMirror itself passes over a list item that is open and empty, and goes on with the next one.
  if (leftOut[0]! < first.from && !(isBehindText && openStart > 0)) {
    from = first.from;
    const $from = doc.resolve(from);
    const depth = Math.min(openStart, $from.depth);
    openStart = 0;
    while (openStart < depth && ($from.index(openStart) === 0 || isList($from.node(openStart)))) openStart++;
  }
  if (leftOut.at(-1)! > last.from) {
    to = last.to;
    const $to = doc.resolve(to);
    const isCut = (depth: number) => $to.indexAfter(depth) < $to.node(depth).childCount;
    openEnd = 0;
    while (openEnd < slice.openEnd && !isCut(openEnd)) openEnd++;
    // The parser puts the image of a last item behind the list, which that closes.
    if (openStart > 0)
      for (let depth = openEnd + 1; depth <= $to.depth; depth++)
        if (isCut(depth) && isList($to.node(depth))) openEnd = depth;
  }
  return new Slice(slice.content.cut(from, to), openStart, openEnd);
};

/**
 * The node with other content, and what the schema asks for around that. ProseMirror takes a slice as it is: a cell left
 * empty would be read back from the page as a paragraph that the user has added. It completes a node only where that is
 * open: one that is open at its start on both sides, and one that is open at its end from there on.
 */
const complete = (node: Node, content: Fragment, isOpenAtStart: boolean, isOpenAtEnd: boolean): Node | null => {
  if (isOpenAtStart) return node.copy(content);
  if (!isOpenAtEnd) return node.type.createAndFill(node.attrs, content, node.marks);
  const start = node.type.contentMatch.fillBefore(content);
  return start && node.copy(start.append(content));
};

/** Clipboard IDs are untrusted references, even when the sender claims an uploaded/same-document node. */
export function imagePaste(editor: Editor, storage: CustomImageExtensionStorage) {
  let moving = false;
  // where a drop goes, which is not where the caret is
  let dropped: number | undefined;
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
          dropped = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
          queueMicrotask(() => {
            moving = false;
            dropped = undefined;
          });
          return false;
        },
        paste() {
          moving = false;
          return false;
        },
      },
      transformPasted(slice, view) {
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
            const taken = complete(node, inner, start > 0, end > 0);
            if (taken) nodes.push(taken);
          });
          return Fragment.from(nodes);
        };
        const { doc, selection } = view.state;
        const $at = dropped === undefined ? selection.$from : doc.resolve(dropped);
        const { content, openStart, openEnd } = trimEnds(
          slice,
          editor.schema.topNodeType.create(null, slice.content),
          isLeftOut,
          $at.parent.isTextblock && $at.parentOffset > 0
        );
        return new Slice(take(content, openStart, openEnd), openStart, openEnd);
      },
    },
    view() {
      // Here, not where the storage is made: TipTap makes several of an extension, and only its editor's ends.
      const signal = storage.images?.signal;
      const end = () => storage.transfers.destroy();
      signal?.addEventListener("abort", end, { once: true });
      return {
        destroy() {
          signal?.removeEventListener("abort", end);
          end();
          for (const id of storage.fileMap.keys()) storage.images?.write?.release(id);
          storage.fileMap.clear();
          storage.completed.clear();
        },
      };
    },
  });
}
