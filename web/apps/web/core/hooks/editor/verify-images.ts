/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { EditorImages, EditorImageRead } from "@nerve/editor";
import { SessionChangedError } from "@/lib/auth/token-manager";
/** Inert HTML identities only; never create a browser image or retain a signed address. */
export function contentImageIDs(html: string): string[] {
  if (typeof DOMParser === "undefined") return [];
  const document = new DOMParser().parseFromString(html, "text/html");
  const sources = [...document.querySelectorAll("image-component")].map((node) => node.getAttribute("src") ?? "");
  return [...new Set(sources.filter((id) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)))];
}
/** The nodes of its images that have no file yet. */
function imagesWithoutFile(html: string): string[] {
  if (typeof DOMParser === "undefined") return [];
  const document = new DOMParser().parseFromString(html, "text/html");
  return [...document.querySelectorAll("image-component")].flatMap((node) =>
    node.getAttribute("src") ? [] : [node.id]
  );
}
/**
 * Whether an input has an image that the user is to give a file or to remove. One that `stored`, what he began with, has
 * without a file already is not: his input is no worse for it. The editor gives an image an id where `stored` has none.
 */
export function hasUnfinishedImage(html: string, stored: string): boolean {
  const lacking = imagesWithoutFile(html);
  if (!lacking.length) return false;
  const known = imagesWithoutFile(stored);
  return lacking.filter((id) => !id || !known.includes(id)).length > known.filter((id) => !id).length;
}
/** The description without its images, or those of ids: another host's identities never become references of a new host. */
export function withoutContentImages(html: string, ids?: readonly string[]): string {
  return rewriteImages(html, (node) => {
    if (!ids || ids.includes(node.getAttribute("src") ?? "")) node.remove();
  });
}
/** Which of the description's images are those of ids, counted from its top, and how many it has. */
export function imagePlaces(html: string, ids: readonly string[]): { places: number[]; total: number } {
  const images = [...new DOMParser().parseFromString(html, "text/html").querySelectorAll("image-component")];
  const places = images.flatMap((node, place) => (ids.includes(node.getAttribute("src") ?? "") ? [place + 1] : []));
  return { places, total: images.length };
}
/** The description whose images refer to their server copies in the target host, in place. */
export function withContentImages(html: string, copies: ReadonlyMap<string, string>): string {
  return rewriteImages(html, (node) => {
    const copy = copies.get(node.getAttribute("src") ?? "");
    if (copy) node.setAttribute("src", copy);
  });
}
function rewriteImages(html: string, change: (node: Element) => void): string {
  if (typeof DOMParser === "undefined") return html;
  const document = new DOMParser().parseFromString(html, "text/html");
  for (const node of document.querySelectorAll("image-component")) change(node);
  return document.body.innerHTML;
}
/** Explicit input recovery shares the current view's reads, error budget and cancellation. */
export async function verifyEditorImages(images: EditorImages | undefined, html: string): Promise<void> {
  const ids = contentImageIDs(html);
  if (!ids.length) return;
  if (!images || images.signal.aborted) throw new SessionChangedError();
  const reads: EditorImageRead[] = [];
  const stops: (() => void)[] = [];
  try {
    for (const id of ids) reads.push(images.read(id));
    await new Promise<void>((resolve, reject) => {
      const cancelled = () => reject(new SessionChangedError());
      images.signal.addEventListener("abort", cancelled, { once: true });
      stops.push(() => images.signal.removeEventListener("abort", cancelled));
      const check = () => {
        if (images.signal.aborted) return cancelled();
        const snapshots = reads.map((read) => read.getSnapshot());
        const failed = snapshots.find((snapshot) => snapshot.phase === "error");
        if (failed?.phase === "error") reject(new Error(failed.i18n_message));
        else if (snapshots.some((snapshot) => snapshot.phase === "unavailable")) cancelled();
        else if (snapshots.every((snapshot) => snapshot.phase === "ready")) resolve();
      };
      for (const read of reads) stops.push(read.subscribe(check));
      check();
    });
    if (images.signal.aborted) throw new SessionChangedError();
  } finally {
    for (const stop of stops) stop();
    for (const read of reads) read.dispose();
  }
}
