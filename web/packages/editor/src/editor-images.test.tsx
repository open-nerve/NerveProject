/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { NodeSelection } from "@tiptap/pm/state";
import { afterEach, expect, it, vi } from "vitest";
import { createEditor, destroyEditors, getEditorMetaData } from "./editor-test-fixture";
import { getDocumentHTML } from "@/extensions/stored-html";
import { getEditorRefHelpers } from "@/helpers/editor-ref";
import {
  fakeEditorImages,
  imageClipboard,
  mountImages,
  nativeImage,
  pasteFiles,
  SOURCE_IMAGE,
  TARGET_IMAGE,
} from "./fake-editor-images";
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const closers: (() => Promise<void>)[] = [];
afterEach(async () => {
  await closers.splice(0).reduce((done, close) => done.then(close), Promise.resolve());
  destroyEditors();
  document.body.replaceChildren();
  vi.restoreAllMocks();
});
const fixture = async (content = "", editable = true, available = true, strict = false) => {
  const fake = fakeEditorImages();
  const editor = await createEditor({ content, editable, images: available ? fake.images : undefined });
  const mounted = await mountImages(editor, strict);
  closers.push(mounted.close);
  return { ...fake, editor, ...mounted, ref: getEditorRefHelpers({ editor, getEditorMetaData }) };
};
it.each([false, true])("only an editable consumer with images.write can insert: editable=%s", async (editable) => {
  const tab = await fixture("", editable, false);
  expect(tab.editor.commands.insertImageComponent({ event: "insert" })).toBe(false);
  expect(tab.editor.getHTML()).not.toContain("image-component");
  expect(tab.pending).toHaveLength(0);
});
const ordinaryFile = () => new File(["pdf"], "doc.pdf", { type: "application/pdf" });
it("leaves a clipboard of only ordinary files to ProseMirror, which pastes its text once", async () => {
  const tab = await fixture();
  await act(async () => {
    pasteFiles(tab.editor, [ordinaryFile()], false, { "text/plain": "doc.pdf" });
  });
  expect(tab.editor.getText()).toBe("doc.pdf");
  expect(tab.pending).toHaveLength(0);
  expect(tab.editor.getHTML()).not.toContain("image-component");
  expect(tab.host.querySelector('[role="alert"]')).toBeNull();
});
it.each(["mixed", "directory", "empty", "svg", "too-many"])(
  "takes a rejected %s image batch whole: nothing is inserted, not even its text, and one alert explains it",
  async (kind) => {
    const tab = await fixture();
    const files =
      kind === "mixed"
        ? [nativeImage(), ordinaryFile()]
        : kind === "empty"
          ? [new File(["png"], "image.png")]
          : kind === "svg"
            ? [new File(["svg"], "image.svg", { type: "image/svg+xml" })]
            : kind === "too-many"
              ? Array.from({ length: 11 }, nativeImage)
              : [nativeImage()];
    const names = files.map((file) => file.name).join("\n");
    let event!: Event;
    await act(async () => {
      event = pasteFiles(tab.editor, files, kind === "directory", {
        "text/plain": names,
        "text/html": `<p>${names}</p><img src="https://external.test/a.png">`,
      });
    });
    // Unprevented, the browser would paste that text and <img> natively, past ProseMirror's own paste handling.
    expect(event.defaultPrevented).toBe(true);
    expect(tab.pending).toHaveLength(0);
    expect(tab.editor.getText()).toBe("");
    expect(tab.editor.getHTML()).not.toContain("image-component");
    expect(tab.host.querySelectorAll('[role="alert"]')).toHaveLength(1);
  }
);
it.each(["pdf", "mixed"])("a dropped %s batch stays unprevented for the page and is not inserted", async (kind) => {
  const tab = await fixture();
  const view = tab.editor.view;
  vi.spyOn(view, "posAtCoords").mockReturnValue({ pos: 0, inside: -1 });
  const files = kind === "pdf" ? [ordinaryFile()] : [nativeImage(), ordinaryFile()];
  const event = new Event("drop", { bubbles: true, cancelable: true });
  Object.defineProperties(event, {
    dataTransfer: { value: { files, getData: () => "" } },
    clientX: { value: 10 },
    clientY: { value: 10 },
    ctrlKey: { value: false },
    altKey: { value: false },
  });
  await act(async () => view.dom.dispatchEvent(event));
  expect(event.defaultPrevented).toBe(false);
  expect(tab.pending).toHaveLength(0);
  expect(tab.editor.getHTML()).not.toContain("image-component");
});
it("native image selection publishes only the confirmed ID, with busy feedback and no percentage", async () => {
  const tab = await fixture();
  await act(async () => {
    tab.editor.commands.insertImageComponent({ event: "insert" });
  });
  const input = tab.host.querySelector<HTMLInputElement>('input[type="file"]')!;
  expect(input).not.toBeNull();
  Object.defineProperty(input, "files", { value: [nativeImage()], configurable: true });
  await act(async () => input.dispatchEvent(new Event("change", { bubbles: true })));
  expect(tab.pending).toHaveLength(1);
  expect(tab.pending[0]!.file?.name).toBe("image.png");
  expect(tab.ref.isEditorReadyToDiscard()).toBe(false);
  expect(tab.host.textContent).not.toContain("%");
  expect(tab.editor.getHTML()).not.toContain(TARGET_IMAGE);
  await act(async () => tab.pending[0]!.resolve(TARGET_IMAGE));
  expect(tab.editor.getHTML()).toContain(`src="${TARGET_IMAGE}"`);
  expect(tab.ref.isEditorReadyToDiscard()).toBe(true);
  expect(tab.read).toHaveBeenCalledWith(TARGET_IMAGE);
});
it("is ready to be discarded with an image that was stored without a file, but not once the user picks one for it", async () => {
  const tab = await fixture(
    '<image-component id="stored"></image-component><image-component src="gone"></image-component>'
  );
  const ready = () => tab.ref.isEditorReadyToDiscard();
  expect(ready()).toBe(true);
  await pickFile(tab.host.querySelector("[data-node-view-wrapper]")!);
  expect(ready()).toBe(false);
  await act(async () => tab.pending[0]!.reject(new Error("Refused")));
  expect(ready(), "his file is not there").toBe(false);
  const cancel = () =>
    act(async () => [...tab.host.querySelectorAll("button")].find((one) => one.textContent === "Cancel")!.click());
  await cancel();
  expect(ready(), "he gives it up").toBe(true);
  expect(tab.host.querySelector('[role="alert"]')).toBeNull();
  expect(tab.images.write!.release).toHaveBeenLastCalledWith("stored");
  await pickFile(tab.host.querySelector("[data-node-view-wrapper]")!);
  await cancel();
  expect(ready(), "he wants none").toBe(true);
  // one that the user puts in waits for him from the start
  await act(async () => tab.editor.commands.insertImageComponent({ event: "insert" }));
  expect(ready()).toBe(false);
  await act(async () => tab.editor.commands.undo());
  expect(ready()).toBe(true);
});
/** The user picks a file for the last image that has none yet. */
const pickFile = async (host: HTMLElement) => {
  const input = [...host.querySelectorAll<HTMLInputElement>('input[type="file"]')].at(-1)!;
  Object.defineProperty(input, "files", { value: [nativeImage()], configurable: true });
  await act(async () => input.dispatchEvent(new Event("change", { bubbles: true })));
};
it.each(["", ' src=""', ' id="" src=""'])(
  "uploads the file picked for one of the images that an API client stored without a file or an id:%s",
  async (attributes) => {
    const image = `<image-component${attributes}></image-component>`;
    const tab = await fixture(image + image);
    await pickFile(tab.host);
    expect(tab.pending).toHaveLength(1);
    await act(async () => tab.pending[0]!.resolve(TARGET_IMAGE));
    expect(tab.editor.state.doc.children.map(({ attrs }) => (attrs.src as string) || null)).toEqual([
      null,
      TARGET_IMAGE,
    ]);
  }
);
it("gives a replaced document only the files that it was stored with, none that was uploaded to the one before", async () => {
  const image = '<image-component id="image"></image-component>';
  const tab = await fixture(image);
  await pickFile(tab.host);
  await act(async () => tab.pending[0]!.resolve(TARGET_IMAGE));
  expect(onlyImage(tab.editor).src).toBe(TARGET_IMAGE);
  const stored = `<p>Text</p>${image}`;
  await act(async () => tab.ref.setEditorValue(stored));
  expect(onlyImage(tab.editor).src).toBeNull();
  tab.editor.commands.setTextSelection(5);
  await act(async () => tab.editor.view.dispatch(tab.editor.state.tr.insertText("s")));
  await act(async () => tab.editor.view.dispatch(tab.editor.state.tr.delete(5, 6)));
  expect(onlyImage(tab.editor).src).toBeNull();
  expect(getDocumentHTML(tab.editor)).toBe(stored);
});
it.each(["text/nerve-editor-html", "text/html"])(
  "untrusted %s pasted UUIDs always duplicate, never save the source ID",
  async (kind) => {
    const tab = await fixture();
    await act(async () => {
      imageClipboard(
        tab.editor,
        `<p>Copied</p><image-component src="${SOURCE_IMAGE}" status="uploaded" id="forged"></image-component>`,
        kind
      );
    });
    expect(tab.pending).toHaveLength(1);
    expect(tab.pending[0]!.source).toBe(SOURCE_IMAGE);
    expect(tab.editor.getHTML()).not.toContain(SOURCE_IMAGE);
    expect(tab.ref.isEditorReadyToDiscard()).toBe(false);
    await act(async () => tab.pending[0]!.resolve(TARGET_IMAGE));
    expect(tab.editor.getHTML()).toContain(TARGET_IMAGE);
    expect(tab.editor.getText()).toContain("Copied");
    expect(tab.editor.getHTML()).not.toContain("grant=");
  }
);
it.each(["https://bad.test/a", "data:image/png;base64,AA", "blob:private", "javascript:alert(1)", "not-a-uuid"])(
  "never resolves an invalid clipboard identity %s",
  async (src) => {
    const tab = await fixture();
    await act(async () => {
      imageClipboard(tab.editor, `<image-component src="${src}" status="uploaded"></image-component>`);
    });
    expect(tab.pending).toHaveLength(0);
    expect(tab.read).not.toHaveBeenCalled();
    expect(tab.editor.getHTML()).not.toContain(src);
  }
);
it.each(["upload", "copy"])("removing a %s node aborts it and a late answer cannot insert it again", async (kind) => {
  const tab = await fixture();
  await act(async () => {
    if (kind === "copy") imageClipboard(tab.editor, `<image-component src="${SOURCE_IMAGE}"></image-component>`);
    else pasteFiles(tab.editor, [nativeImage()]);
  });
  expect(tab.pending).toHaveLength(1);
  const old = tab.pending[0]!;
  await act(async () => {
    tab.editor.commands.clearContent();
  });
  expect(old.operation.signal.aborted).toBe(true);
  await act(async () => old.resolve(TARGET_IMAGE));
  expect(tab.editor.getHTML()).not.toContain(TARGET_IMAGE);
  expect(tab.read).not.toHaveBeenCalledWith(TARGET_IMAGE);
});
type TestEditor = Awaited<ReturnType<typeof createEditor>>;
const onlyImage = (editor: TestEditor) => {
  const found: { pos: number; id: string; src: string | null }[] = [];
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name === "imageComponent") found.push({ pos, id: node.attrs.id, src: node.attrs.src });
  });
  expect(found).toHaveLength(1);
  return found[0]!;
};
const uploaderOf = (host: HTMLElement) => host.querySelector(".image-upload-component");
const startTransfer = async (editor: TestEditor, kind: "upload" | "copy") =>
  act(async () => {
    if (kind === "copy") imageClipboard(editor, `<image-component src="${SOURCE_IMAGE}"></image-component>`);
    else pasteFiles(editor, [nativeImage()]);
  });
it.each(["upload", "copy"] as const)(
  "dragging a %s image far down rebuilds its view, keeps the transfer and confirms the moved node",
  async (kind) => {
    const tab = await fixture(Array.from({ length: 8 }, (_, i) => `<p>Paragraph ${i}</p>`).join(""));
    await startTransfer(tab.editor, kind);
    expect(tab.pending).toHaveLength(1);
    const transfer = tab.pending[0]!;
    const before = uploaderOf(tab.host);
    const view = tab.editor.view;
    const start = onlyImage(tab.editor);
    view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, start.pos)));
    // A drag that starts inside this editor is a move, not a paste
    view.dom.dispatchEvent(new Event("dragstart", { bubbles: true }));
    view.dragging = { slice: view.state.selection.content(), move: true };
    vi.spyOn(view, "posAtCoords").mockReturnValue({ pos: view.state.doc.content.size, inside: -1 });
    const event = new Event("drop", { bubbles: true, cancelable: true });
    Object.defineProperties(event, {
      dataTransfer: { value: { files: [], getData: () => "", effectAllowed: "copyMove" } },
      clientX: { value: 10 },
      clientY: { value: 10 },
      ctrlKey: { value: false },
      altKey: { value: false },
    });
    await act(async () => view.dom.dispatchEvent(event));
    const moved = onlyImage(tab.editor);
    expect(moved).toMatchObject({ id: start.id, src: null });
    expect(moved.pos).toBeGreaterThan(start.pos);
    // The move replaced the node view; the transfer belongs to the node, which never left the document.
    expect(uploaderOf(tab.host)).not.toBe(before);
    expect(transfer.operation.signal.aborted).toBe(false);
    expect(tab.images.write!.release).not.toHaveBeenCalled();
    expect(uploaderOf(tab.host)?.textContent).toContain("Preparing image");
    await act(async () => transfer.resolve(TARGET_IMAGE));
    expect(onlyImage(tab.editor)).toMatchObject({ id: start.id, src: TARGET_IMAGE });
    expect(tab.editor.getText()).toContain("Paragraph 7");
    expect(tab.pending).toHaveLength(1);
  }
);
it("a confirmed transfer is written only to its own node, never to the image now at its old position", async () => {
  const tab = await fixture(Array.from({ length: 8 }, (_, i) => `<p>Paragraph ${i}</p>`).join(""));
  await act(async () => {
    pasteFiles(tab.editor, [nativeImage(), nativeImage()]);
  });
  const ids = () => {
    const found: { pos: number; id: string; src: string | null }[] = [];
    tab.editor.state.doc.descendants((node, pos) => {
      if (node.type.name === "imageComponent") found.push({ pos, id: node.attrs.id, src: node.attrs.src });
    });
    return found;
  };
  const [first, second] = ids();
  expect(tab.pending.map((transfer) => transfer.nodeID).toSorted()).toEqual([first!.id, second!.id].toSorted());
  const view = tab.editor.view;
  view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, first!.pos)));
  view.dom.dispatchEvent(new Event("dragstart", { bubbles: true }));
  view.dragging = { slice: view.state.selection.content(), move: true };
  vi.spyOn(view, "posAtCoords").mockReturnValue({ pos: view.state.doc.content.size, inside: -1 });
  const event = new Event("drop", { bubbles: true, cancelable: true });
  Object.defineProperties(event, {
    dataTransfer: { value: { files: [], getData: () => "", effectAllowed: "copyMove" } },
    clientX: { value: 10 },
    clientY: { value: 10 },
    ctrlKey: { value: false },
    altKey: { value: false },
  });
  await act(async () => view.dom.dispatchEvent(event));
  // The other image now sits where the first one started.
  expect(ids().find((image) => image.id === second!.id)?.pos).toBe(first!.pos);
  await act(async () => tab.pending.find((transfer) => transfer.nodeID === first!.id)!.resolve(TARGET_IMAGE));
  expect(ids().find((image) => image.id === first!.id)?.src).toBe(TARGET_IMAGE);
  expect(ids().find((image) => image.id === second!.id)?.src).toBeNull();
});
it("wrapping and unwrapping an uploading image in a quote keeps its transfer", async () => {
  const tab = await fixture("<p>Before</p>");
  expect(tab.editor.schema.nodes.blockquote).toBeDefined();
  await startTransfer(tab.editor, "upload");
  const transfer = tab.pending[0]!;
  const before = uploaderOf(tab.host);
  await act(async () => {
    tab.editor.chain().setNodeSelection(onlyImage(tab.editor).pos).wrapIn("blockquote").run();
  });
  expect(tab.editor.getHTML()).toContain("<blockquote");
  expect(uploaderOf(tab.host)).not.toBe(before);
  await act(async () => {
    tab.editor.chain().setNodeSelection(onlyImage(tab.editor).pos).lift("blockquote").run();
  });
  expect(tab.editor.getHTML()).not.toContain("<blockquote");
  expect(transfer.operation.signal.aborted).toBe(false);
  await act(async () => transfer.resolve(TARGET_IMAGE));
  expect(onlyImage(tab.editor).src).toBe(TARGET_IMAGE);
});
it("undoing an uploading image's insertion ends its transfer; redo shows it was cancelled and sends nothing", async () => {
  const tab = await fixture("<p>Before</p>");
  await startTransfer(tab.editor, "upload");
  const transfer = tab.pending[0]!;
  const { id } = onlyImage(tab.editor);
  await act(async () => {
    tab.editor.commands.undo();
  });
  expect(tab.editor.getHTML()).not.toContain("image-component");
  expect(transfer.operation.signal.aborted).toBe(true);
  expect(tab.images.write!.release).toHaveBeenCalledWith(id);
  await act(async () => {
    tab.editor.commands.redo();
  });
  expect(onlyImage(tab.editor)).toMatchObject({ id, src: null });
  expect(uploaderOf(tab.host)?.textContent).toContain("transfer was cancelled");
  await act(async () => transfer.resolve(TARGET_IMAGE));
  expect(onlyImage(tab.editor).src).toBeNull();
  expect(tab.pending).toHaveLength(1);
});
it("an uploading node given another id ends its transfer and the late answer is written nowhere", async () => {
  const tab = await fixture("<p>Before</p>");
  await startTransfer(tab.editor, "upload");
  const transfer = tab.pending[0]!;
  const { pos, id } = onlyImage(tab.editor);
  await act(async () => {
    const node = tab.editor.state.doc.nodeAt(pos)!;
    tab.editor.view.dispatch(
      tab.editor.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, id: "33333333-3333-4333-8333-333333333333" })
    );
  });
  expect(transfer.operation.signal.aborted).toBe(true);
  expect(tab.images.write!.release).toHaveBeenCalledWith(id);
  await act(async () => transfer.resolve(TARGET_IMAGE));
  expect(onlyImage(tab.editor).src).toBeNull();
});
it("destroying the editor ends an uploading transfer", async () => {
  const tab = await fixture("<p>Before</p>");
  await startTransfer(tab.editor, "upload");
  const transfer = tab.pending[0]!;
  const { id } = onlyImage(tab.editor);
  await act(async () => tab.editor.destroy());
  expect(transfer.operation.signal.aborted).toBe(true);
  expect(tab.images.write!.release).toHaveBeenCalledWith(id);
});
it.each<[how: string, end: (tab: Awaited<ReturnType<typeof fixture>>) => void]>([
  ["the image is deleted", ({ editor }) => editor.commands.clearContent()],
  ["the editor ends", ({ editor }) => editor.destroy()],
])("lets go of a file that did not get there once %s", async (_how, end) => {
  const tab = await fixture('<image-component id="stored"></image-component>');
  await pickFile(tab.host);
  await act(async () => tab.pending[0]!.reject(new Error("Refused")));
  expect(tab.images.write!.release, "it may be sent again").not.toHaveBeenCalled();
  await act(async () => end(tab));
  expect(tab.images.write!.release).toHaveBeenCalledWith("stored");
});
it("lets go of a file once it is in the document, not before", async () => {
  const tab = await fixture('<image-component id="stored"></image-component>');
  await pickFile(tab.host);
  let src: unknown;
  vi.mocked(tab.images.write!.release).mockImplementation(() => {
    src = onlyImage(tab.editor).src;
  });
  await act(async () => tab.pending[0]!.resolve(TARGET_IMAGE));
  expect(src).toBe(TARGET_IMAGE);
});
it("Undo and Redo reuse a completed UUID without a new copy or deletion command", async () => {
  const tab = await fixture();
  await act(async () => {
    imageClipboard(tab.editor, `<image-component src="${SOURCE_IMAGE}"></image-component>`);
  });
  expect(tab.pending).toHaveLength(1);
  await act(async () => tab.pending[0]!.resolve(TARGET_IMAGE));
  const saved = tab.editor.getHTML();
  await act(async () => {
    tab.editor.commands.clearContent();
  });
  await act(async () => {
    tab.editor.commands.undo();
  });
  expect(tab.editor.getHTML()).toBe(saved);
  await act(async () => {
    tab.editor.commands.redo();
    tab.editor.commands.undo();
  });
  expect(tab.editor.getHTML()).toBe(saved);
  expect(tab.pending).toHaveLength(1);
});
it("address renewal and actual image load do not change the document; abort removes every resolved URL", async () => {
  const tab = await fixture(`<image-component src="${SOURCE_IMAGE}" width="35%"></image-component>`);
  const before = tab.editor.getHTML();
  const updated = vi.fn();
  tab.editor.on("update", updated);
  let img = tab.host.querySelector<HTMLImageElement>("img.image-component")!;
  expect(img).not.toBeNull();
  Object.defineProperties(img, { naturalWidth: { value: 200 }, naturalHeight: { value: 100 } });
  await act(async () => img.dispatchEvent(new Event("load")));
  expect(tab.loaded).toHaveBeenCalledTimes(1);
  expect(tab.editor.getHTML()).toBe(before);
  await act(async () => {
    tab.publish({ phase: "ready", url: "/assets/storage/local/image?grant=2", expiresAt: "2099-01-01T00:00:00Z" });
    img.dispatchEvent(new Event("error"));
    img.dispatchEvent(new Event("load"));
  });
  expect(tab.failed).not.toHaveBeenCalled();
  expect(tab.loaded).toHaveBeenCalledTimes(1);
  img = tab.host.querySelector("img.image-component")!;
  expect(img.getAttribute("src")).toContain("grant=2");
  expect(updated).not.toHaveBeenCalled();
  await act(async () => tab.controller.abort());
  expect(tab.host.querySelector("img[src]")).toBeNull();
  expect(tab.editor.getHTML()).toBe(before);
});

const KEPT = "https://x.test/a";
/** What a click, with a key held or none, opens on the first such element of the page, which has no layout here. */
const clickOn = async (
  { editor, host }: Awaited<ReturnType<typeof fixture>>,
  selector: string,
  held: MouseEventInit = {}
) => {
  const opened = vi.spyOn(window, "open").mockReturnValue(null);
  opened.mockClear();
  vi.spyOn(editor.view, "posAtCoords").mockReturnValue(null);
  const target = host.querySelector(selector)!;
  await act(async () => {
    for (const type of ["mousedown", "mouseup", "click"])
      target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, ...held }));
  });
  return [...opened.mock.calls];
};
// The image itself, and what stands in the place of one that the editor does not load.
it.each([
  ["img.image-component", `<image-component src="${SOURCE_IMAGE}"></image-component>`],
  ["[data-node-view-wrapper] span:not([data-href])", '<img src="https://x.test/i.png">'],
])("opens the link of an image that is clicked on, where it is edited with a key held: %s", async (drawn, image) => {
  const content = `<a href="${KEPT}">${image}</a>`;
  const edited = await fixture(content);
  expect(edited.host.querySelector("a")).toBeNull();
  // which selects it, to be changed
  expect(await clickOn(edited, drawn)).toEqual([]);
  for (const held of [{ metaKey: true }, { ctrlKey: true }])
    // oxlint-disable-next-line no-await-in-loop -- one after the other
    expect(await clickOn(edited, drawn, held)).toEqual([[KEPT, "_blank", "noopener,noreferrer"]]);

  const read = await fixture(content, false);
  const link = read.host.querySelector("a")!;
  expect([link.href, link.target, link.rel]).toEqual([KEPT, "_blank", "noopener noreferrer nofollow"]);
  // which the browser follows
  expect(await clickOn(read, drawn)).toEqual([]);

  const alone = await fixture(image);
  expect(await clickOn(alone, drawn, { ctrlKey: true })).toEqual([]);
});
it.each([
  { says: "what the image is said to show", alt: ' alt="The plan"', name: "The plan" },
  { says: "where it goes, where nothing is said", alt: "", name: KEPT },
])("has a link around an image that is only read say $says", async ({ alt, name }) => {
  const image = `<image-component src="${SOURCE_IMAGE}"${alt}></image-component>`;
  const { host } = await fixture(`<a href="${KEPT}">${image}</a>`, false);
  expect(host.querySelector("a")!.getAttribute("aria-label")).toBe(name);
});
it("selects the image whose link is clicked on, and opens nothing for its buttons", async () => {
  const tab = await fixture(`<p>a</p><a href="${KEPT}"><image-component src="${SOURCE_IMAGE}"></image-component></a>`);
  expect(await clickOn(tab, '[aria-label="Resize image"]', { ctrlKey: true })).toEqual([]);
  await clickOn(tab, "img.image-component");
  expect((tab.editor.state.selection as NodeSelection).node.attrs.href).toBe(KEPT);
});
it("pastes an image with its link, and with none that cannot be stored", async () => {
  const tab = await fixture();
  const image = `<image-component src="${SOURCE_IMAGE}"></image-component>`;
  await act(async () => {
    imageClipboard(tab.editor, `<a href="${KEPT}">${image}</a><a href="javascript:alert(1)">${image}</a>`);
  });
  const { body } = new DOMParser().parseFromString(tab.editor.getHTML(), "text/html");
  expect(
    [...body.querySelectorAll("image-component")].map((pasted) => pasted.closest("a")?.getAttribute("href"))
  ).toEqual([KEPT, undefined]);
});

it("download failures and cancellation never open a new tab or report success", async () => {
  const tab = await fixture(`<image-component src="${SOURCE_IMAGE}"></image-component>`);
  const opened = vi.spyOn(window, "open");
  const download = vi.mocked(tab.images.download);
  download.mockRejectedValueOnce(new Error("Denied"));
  const click = (label: string) =>
    act(async () => {
      tab.host.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!.click();
    });
  await click("Download image");
  expect(tab.host.querySelector('[role="alert"]')?.textContent).toContain("could not be downloaded");
  let signal!: AbortSignal;
  let reject!: (error: Error) => void;
  download.mockImplementationOnce((_id, received) => {
    signal = received;
    return new Promise((_resolve, failed) => {
      reject = failed;
    });
  });
  await click("Download image");
  // it says so, and takes no other click for one that starts it again
  expect(tab.host.querySelector('button[aria-label="Downloading image"]')!.getAttribute("aria-disabled")).toBe("true");
  await click("Downloading image");
  expect(download).toHaveBeenCalledTimes(2);
  await act(async () => {
    Array.from(tab.host.querySelectorAll("button"))
      .find((button) => button.textContent === "Cancel")!
      .click();
    reject(new Error("Cancelled"));
  });
  expect(signal.aborted).toBe(true);
  expect(tab.host.querySelector('[role="alert"]')).toBeNull();
  expect(opened).not.toHaveBeenCalled();
});
it("unknown copy is an explicit failure, remounting never retries it automatically", async () => {
  const tab = await fixture();
  await act(async () => {
    imageClipboard(tab.editor, `<image-component src="${SOURCE_IMAGE}"></image-component>`);
  });
  expect(tab.pending).toHaveLength(1);
  await act(async () => tab.pending[0]!.reject(new Error("Could not confirm copying")));
  expect(tab.host.querySelector('[role="alert"]')?.textContent).toContain("Could not confirm copying");
  expect(tab.editor.getHTML()).not.toContain(SOURCE_IMAGE);
  await tab.close();
  closers.pop();
  const remounted = await mountImages(tab.editor);
  closers.push(remounted.close);
  expect(tab.pending).toHaveLength(1);
  expect(tab.ref.isEditorReadyToDiscard()).toBe(false);
});

it("revoking the image capability aborts pending work immediately", async () => {
  const tab = await fixture();
  await act(async () => {
    pasteFiles(tab.editor, [nativeImage()]);
  });
  const pending = tab.pending[0]!;
  await act(async () => tab.controller.abort());
  expect(pending.operation.signal.aborted).toBe(true);
  await act(async () => pending.resolve(TARGET_IMAGE));
  expect(tab.editor.getHTML()).not.toContain(TARGET_IMAGE);
});

it("becoming read-only cannot publish a late image result", async () => {
  const tab = await fixture();
  await act(async () => {
    pasteFiles(tab.editor, [nativeImage()]);
  });
  const pending = tab.pending[0]!;
  await act(async () => {
    tab.editor.setEditable(false);
    pending.resolve(TARGET_IMAGE);
  });
  expect(tab.editor.getHTML()).not.toContain(TARGET_IMAGE);
});

it("StrictMode starts an inserted transfer once and a replacement cancels the old file", async () => {
  const tab = await fixture("", true, true, true);
  await act(async () => {
    pasteFiles(tab.editor, [nativeImage()]);
  });
  expect(tab.pending).toHaveLength(1);
  const first = tab.pending[0]!;
  const input = tab.host.querySelector<HTMLInputElement>('input[type="file"]')!;
  Object.defineProperty(input, "files", { value: [new File(["new"], "new.png", { type: "image/png" })] });
  await act(async () => input.dispatchEvent(new Event("change", { bubbles: true })));
  expect(first.operation.signal.aborted).toBe(true);
  expect(tab.pending).toHaveLength(2);
  await act(async () => first.resolve(SOURCE_IMAGE));
  expect(tab.editor.getHTML()).not.toContain(SOURCE_IMAGE);
  await act(async () => tab.pending[1]!.resolve(TARGET_IMAGE));
  expect(tab.editor.getHTML()).toContain(TARGET_IMAGE);
});

it("moving a completed image inside the document preserves its UUID without copying", async () => {
  const tab = await fixture(`<image-component src="${SOURCE_IMAGE}"></image-component><p>After</p>`);
  const view = tab.editor.view;
  view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, 0)));
  const selection = view.state.selection;
  view.dragging = { slice: selection.content(), move: true };
  vi.spyOn(view, "posAtCoords").mockReturnValue({ pos: view.state.doc.content.size, inside: -1 });
  const event = new Event("drop", { bubbles: true, cancelable: true });
  Object.defineProperties(event, {
    dataTransfer: { value: { files: [], getData: () => "" } },
    clientX: { value: 10 },
    clientY: { value: 10 },
    ctrlKey: { value: false },
    altKey: { value: false },
  });
  await act(async () => view.dom.dispatchEvent(event));
  expect(tab.pending).toHaveLength(0);
  expect(tab.editor.getJSON().content?.at(-1)?.attrs?.src).toBe(SOURCE_IMAGE);
});

// Chrome puts the caret at the start of an editor that has the focus and no selection yet, as the button is let go of.
// ProseMirror takes that for the person's own where it comes long after the press, and Delete would eat the text there.
it("a press on an image, the focus elsewhere, has the editor take the focus with the image selected at once", async () => {
  const tab = await fixture(`<p>Text</p><image-component src="${SOURCE_IMAGE}"></image-component>`);
  const { view } = tab.editor;
  const img = tab.host.querySelector("img.image-component")!;
  expect(view.hasFocus()).toBe(false);
  await act(async () => img.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true })));
  expect(view.state.selection).toBeInstanceOf(NodeSelection);
  expect(view.hasFocus()).toBe(true);
  const range = document.getSelection()!.getRangeAt(0);
  expect(range.startContainer.childNodes[range.startOffset]!.contains(img)).toBe(true);
});
