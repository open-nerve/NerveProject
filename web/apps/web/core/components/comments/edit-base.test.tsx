// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// A comment changed elsewhere while its edit form is open, with the real editor: that it would write the stored comment
// in other words than an API client did is no edit of the user's.
import { act } from "react";
import { runInAction } from "mobx";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { RootStore } from "@/store/root.store";
import { waitForPickerDOM } from "@/components/assets/fake-image-picker";
import { bodyImagesTab } from "@/components/issues/fake-body-images";
import { contentAssetOf } from "@/store/asset/fake-assets";
import { json, type Call } from "@/lib/auth/fake-nerve";
import { toasts } from "@/lib/fake-toast";
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: { state: { loginId: "comments" } }, publicClient: {} }));
vi.mock("@/lib/auth/use-session", () => ({ useSession: () => ({ status: "signed-in", loginId: "comments" }) }));
vi.mock("@/lib/store-context", async () => ({
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));
vi.mock("@/components/editor/lite-text", () => import("@/components/editor/lite-text/editor-implementation"));
vi.mock("@/hooks/use-platform-os", () => ({ usePlatformOS: () => ({ isMobile: false }) }));

let tab: Awaited<ReturnType<typeof bodyImagesTab>>;
let stored: string;
let revision: number;
beforeEach(async () => {
  vi.useFakeTimers();
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  vi.stubGlobal(
    "ClipboardEvent",
    class extends Event {
      readonly clipboardData = null;
    }
  );
  vi.spyOn(Element.prototype, "getAnimations").mockReturnValue([]);
  const unlaidOut = document.createElement("div");
  // oxlint-disable-next-line no-extend-native -- declares what the test environment lacks; tests only
  Object.defineProperties(Range.prototype, {
    getClientRects: { configurable: true, value: () => unlaidOut.getClientRects() },
    getBoundingClientRect: { configurable: true, value: () => unlaidOut.getBoundingClientRect() },
  });
  tab = await bodyImagesTab();
  toasts.length = 0;
  revision = 0;
  const { respond } = tab.nerve;
  tab.nerve.respond = (call) => {
    if (call.method === "GET" && call.path === `/api/v0/issues/${tab.issue.id}/comments`)
      call.answer(json(200, { data: [row()], next_cursor: null }));
    else respond!(call);
  };
  tab.control.comment = (call) => {
    stored = (call.body as { comment_html: string }).comment_html;
    revision += 1;
    call.answer(json(200, row()));
  };
});
afterEach(async () => {
  await tab?.dispose();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const row = () => ({ ...tab.comment, comment_html: stored, updated_at: `2026-10-31T00:00:0${revision}Z` });
const text = () => document.body.textContent ?? "";
const images = () => [...document.querySelectorAll("img.image-component")];
const edits = () => tab.nerve.calls.filter((call) => call.method === "PATCH" && call.path.includes("/issue-comments/"));
/** Its author writes html in another tab, or a program of his does, and this page reads the comments again. */
async function writtenElsewhere(html: string) {
  stored = html;
  revision += 1;
  await act(async () => {
    await tab.app.issue.issueDetail.comment.fetchComments("ws", "A", tab.issue.id);
  });
}
/** The edit form of a comment as an API client stored it. */
async function editing() {
  await writtenElsewhere("<h2>Stored</h2><ul><li><p>One</p></li></ul><pre><code>two</code></pre>");
  await tab.render("edit-comment");
  await waitForPickerDOM(() => !!tab.editor()?.querySelector("h2"), "the stored comment");
}
/** The comment written elsewhere while the form is open, or while a canonical re-read has withdrawn it. */
async function changed(when: "open" | "withdrawn", html: string) {
  if (when === "open") return writtenElsewhere(html);
  let read: Call | undefined;
  const { core } = tab.control;
  tab.control.core = (call) => {
    read = call;
  };
  let reread!: Promise<unknown>;
  await act(async () => {
    reread = tab.app.issue.issues.refreshAuthoritative(tab.issue.id, { afterWrite: true });
    await vi.advanceTimersByTimeAsync(0);
  });
  expect(tab.editor(), "the form, withdrawn").toBeNull();
  await writtenElsewhere(html);
  tab.control.core = core;
  await act(async () => {
    core(read!);
    await reread;
  });
  await waitForPickerDOM(() => !!tab.editor(), "the form again");
}

it("a comment written elsewhere with an image is shown whole in the open form", async () => {
  const errors = vi.spyOn(console, "error");
  const image = "33333333-3333-4333-8333-333333333333";
  tab.assets.set(image, { ...contentAssetOf(image, tab.hosts.comment, "description"), is_bound: true });
  await editing();
  await changed("open", `<p>Elsewhere</p><image-component src="${image}"></image-component>`);
  await waitForPickerDOM(() => !!document.querySelector("img.image-component"), "their image");
  expect(tab.editor()!.textContent).toContain("Elsewhere");
  expect(errors.mock.calls.map(([message]) => String(message))).toEqual([]);
});

it("a comment nobody is editing takes over what was written elsewhere without drawing its image and mention anew", async () => {
  const errors = vi.spyOn(console, "error");
  const [image, theirs] = ["33333333-3333-4333-8333-333333333333", "44444444-4444-4444-8444-444444444444"];
  for (const id of [image, theirs])
    tab.assets.set(id, { ...contentAssetOf(id, tab.hosts.comment, "description"), is_bound: true });
  const comment = (words: string, more = "") =>
    `<p>${words}</p><p><mention-component id="m" entity_identifier="${tab.comment.actor_id}" ` +
    `entity_name="user_mention"></mention-component></p><image-component src="${image}"></image-component>${more}`;
  await writtenElsewhere(comment("Stored"));
  await tab.render("read-comment");
  const nodes = () => [images()[0], document.querySelector(".mention-component")];
  await waitForPickerDOM(() => nodes().every(Boolean), "the comment's image and mention");
  // From here on, a moment after it is built, the editor draws a new image with flushSync.
  await act(async () => vi.advanceTimersByTimeAsync(100));
  const drawn = nodes();
  const reads = () => tab.nerve.to(`/api/v0/assets/${image}/content`).length;
  expect(reads()).toBe(1);
  await writtenElsewhere(comment("Elsewhere", `<image-component src="${theirs}"></image-component>`));
  expect(document.querySelector(".tiptap p")!.textContent).toBe("Elsewhere");
  await waitForPickerDOM(() => images().length === 2, "the image that came with it");
  expect(nodes().map((node, index) => node === drawn[index])).toEqual([true, true]);
  expect(reads(), "the image is not read again").toBe(1);
  expect(errors.mock.calls.map(([message]) => String(message))).toEqual([]);
});

for (const when of ["open", "withdrawn"] as const) {
  it.each(["Save", "Enter"] as const)(
    `an edit that changed nothing takes the comment written elsewhere with its form ${when}, and %s sends nothing over it`,
    async (how) => {
      await editing();
      await changed(when, "<p>Elsewhere</p>");
      expect(tab.editor()!.textContent).toBe("Elsewhere");
      expect(text()).not.toContain("content_files.input");
      if (how === "Save") await tab.click("save");
      else
        await act(async () =>
          tab.editor()!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }))
        );
      await waitForPickerDOM(() => !tab.editor(), "the edit ended");
      expect(edits()).toEqual([]);
      expect(text()).toContain("Elsewhere");
      expect(toasts.map(({ type }) => type)).toEqual(["success"]);
    }
  );
  it(`what the user writes on the comment taken over with its form ${when} is saved with it, in no conflict`, async () => {
    await editing();
    await changed(when, "<p>Elsewhere</p>");
    await tab.paste("<p>Typed</p>");
    expect(text()).not.toContain("content_files.input");
    await tab.click("save");
    await waitForPickerDOM(() => edits().length === 1, "the save");
    const sent = (edits()[0]!.body as { comment_html: string }).comment_html;
    expect(sent).toContain("Elsewhere");
    expect(sent).toContain("Typed");
    expect(sent).not.toContain("Stored");
  });
  it(`an edit of the user's keeps its text over a comment written elsewhere with its form ${when}, and asks`, async () => {
    await editing();
    await tab.paste("<p>Typed</p>");
    await changed(when, "<p>Elsewhere</p>");
    expect(tab.editor()!.textContent).toContain("Typed");
    expect(tab.editor()!.textContent).not.toContain("Elsewhere");
    expect(text()).toContain("content_files.input.conflict");
    expect(tab.button("save").disabled).toBe(true);
    expect(edits()).toEqual([]);
  });
}

it("what the user typed and deleted again is no edit: the comment written elsewhere is taken, and Save sends nothing", async () => {
  await editing();
  await tab.typeBody("x");
  await tab.eraseBody(1);
  await changed("open", "<p>Elsewhere</p>");
  expect([tab.editor()!.textContent, text().includes("content_files.input")]).toEqual(["Elsewhere", false]);
  await tab.click("save");
  await waitForPickerDOM(() => !tab.editor(), "the edit ended");
  expect(edits()).toEqual([]);
});

it("the editor built again under the same form, its work item archived and restored, still has the comment taken over", async () => {
  await editing();
  await changed("open", "<p>Elsewhere</p>");
  const seen = (archived_at: string | null, updated_at: string) =>
    act(async () => {
      const { issues } = tab.app.issue;
      issues.acceptRead({ ...tab.canonical(), archived_at, updated_at }, tab.app.issue.captureRead());
    });
  await seen("2026-10-31T01:00:00Z", "2026-10-31T01:00:00Z");
  await waitForPickerDOM(() => !tab.editor(), "the editor, read-only");
  await seen(null, "2026-10-31T02:00:00Z");
  await waitForPickerDOM(() => !!tab.editor(), "the editor again");
  expect(tab.editor()!.textContent).toBe("Elsewhere");
});

it("the comment written elsewhere that comes with the end of the archive is in the editor built then", async () => {
  await editing();
  const { issues, issueDetail } = tab.app.issue;
  const read = (archived_at: string | null, html: string) =>
    act(async () => {
      stored = html;
      revision += 1;
      // Both in one commit, as two answers that arrive together are drawn.
      runInAction(() => {
        issues.acceptRead(
          { ...tab.canonical(), archived_at, updated_at: `2026-10-31T01:00:0${revision}Z` },
          tab.app.issue.captureRead()
        );
        issueDetail.comment["resources"]
          .get(tab.issue.id)!
          .receive({ data: [], complete: false }, tab.app.issue.captureRead(), (held) => ({ ...held!, data: [row()] }));
      });
    });
  await read("2026-10-31", "<p>Elsewhere</p>");
  await waitForPickerDOM(() => !tab.editor(), "the editor, read-only");
  expect(document.querySelector("form .tiptap")!.textContent).toBe("Elsewhere");
  await read(null, "<p>Elsewhere again</p>");
  await waitForPickerDOM(() => !!tab.editor(), "the editor again");
  expect(tab.editor()!.textContent).toBe("Elsewhere again");
  await tab.paste("<p>Typed</p>");
  await tab.click("save");
  await waitForPickerDOM(() => edits().length === 1, "the save");
  const sent = (edits()[0]!.body as { comment_html: string }).comment_html;
  expect(sent).toContain("Elsewhere again");
  expect(sent).toContain("Typed");
  expect(sent).not.toContain("Stored");
});
