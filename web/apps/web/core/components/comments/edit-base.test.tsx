// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// A comment changed elsewhere while its edit form is open, with the real editor: that it would write the stored comment
// in other words than an API client did is no edit of the user's.
import { act } from "react";
import { runInAction } from "mobx";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { button, click } from "@/lib/fake-dom";
import { waitForPickerDOM } from "@/components/assets/fake-image-picker";
import { editorDOM } from "@/components/editor/fake-editor-dom";
import { bodyImagesTab } from "@/components/issues/fake-body-images";
import { contentAssetOf, imageFile } from "@/store/asset/fake-assets";
import { json } from "@/lib/auth/fake-nerve";
import { toasts } from "@/lib/fake-toast";
vi.mock("@/components/editor/lite-text", () => import("@/components/editor/lite-text/editor-implementation"));

let tab: Awaited<ReturnType<typeof bodyImagesTab>>;
let stored: string;
let revision: number;
beforeEach(async () => {
  vi.useFakeTimers();
  editorDOM();
  tab = await bodyImagesTab();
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
/** The comment written elsewhere while the form is open, or while a read again that failed has withdrawn it. */
async function changed(when: "open" | "withdrawn", html: string) {
  if (when === "open") return writtenElsewhere(html);
  const redraw = await tab.withdraw();
  await writtenElsewhere(html);
  await redraw();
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

it.each(["Save", "Enter"] as const)(
  "%s sends the edit of a comment that was stored with an image without a file, and none with one that he puts in",
  async (how) => {
    await writtenElsewhere("<h2>Stored</h2><image-component></image-component>");
    await tab.render("edit-comment");
    await waitForPickerDOM(() => !!tab.editor()?.querySelector("h2"), "the stored comment");
    const send = () =>
      how === "Save"
        ? click("save")
        : act(async () =>
            tab.editor()!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }))
          );
    await tab.paste(undefined, [imageFile()]);
    await waitForPickerDOM(() => tab.puts.length === 1, "image PUT");
    expect(text()).toContain("content_files.image.unfinished");
    await send();
    expect(edits()).toEqual([]);
    await act(async () => tab.puts[0]!.answer(new Response(null, { status: 200 })));
    await waitForPickerDOM(() => images().length === 1, "the uploaded image");
    expect(text()).not.toContain("content_files.image.unfinished");
    await send();
    await waitForPickerDOM(() => !tab.editor(), "the edit ended");
    expect(edits()).toHaveLength(1);
    expect(stored.match(/<image-component/g)).toHaveLength(2);
  }
);

// The HTML is as it was stored until the file is there, without the id that the editor gives the image: it says of no
// file to wait for.
describe.each([
  { typed: false, id: "" },
  { typed: true, id: "" },
  { typed: false, id: ' id="empty"' },
  { typed: true, id: ' id="empty"' },
])(
  "a file picked for an image the comment was stored without (its id:$id), words typed too: $typed",
  ({ typed, id }) => {
    const picked = async () => {
      await writtenElsewhere(`<h2>Stored</h2><image-component${id}></image-component>`);
      await tab.render("edit-comment");
      await waitForPickerDOM(() => !!tab.editor()?.querySelector('input[type="file"]'), "the image's file field");
      if (typed) await tab.typeBody("x");
      await tab.select([imageFile()], tab.editor()!);
      await waitForPickerDOM(() => tab.puts.length === 1, "image PUT");
    };
    const enter = () =>
      act(async () =>
        tab.editor()!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }))
      );
    /** Neither the button nor the key ends the edit, and it says why. */
    const staysOpen = async () => {
      expect(text()).toContain("content_files.image.unfinished");
      expect(button("save").disabled).toBe(true);
      for (const send of [() => click("save"), enter]) {
        // oxlint-disable-next-line no-await-in-loop -- one after the other
        await send();
        expect([edits(), toasts, !!tab.editor()]).toEqual([[], [], true]);
      }
    };
    const saves = async () => {
      expect(text()).not.toContain("content_files.image.unfinished");
      await click("save");
      await waitForPickerDOM(() => !tab.editor(), "the edit ended");
    };

    it("is waited for, and then sent with the comment", async () => {
      await picked();
      await staysOpen();
      expect(tab.puts[0]!.signal!.aborted).toBe(false);
      await act(async () => tab.puts[0]!.answer(new Response(null, { status: 200 })));
      await waitForPickerDOM(() => images().length === 1, "the uploaded image");
      await saves();
      expect(edits()).toHaveLength(1);
      expect(stored).toMatch(/<image-component[^>]* src="[0-9a-f-]{36}"/);
    });

    it("that did not get there is not left behind without a word: it is sent again, or the image is removed", async () => {
      await picked();
      await act(async () => tab.puts[0]!.answer(new Response(null, { status: 403 })));
      await waitForPickerDOM(() => !!tab.editor()!.querySelector('[role="alert"]'), "the failure");
      await staysOpen();
      await tab.removeImage(null);
      await saves();
      expect(edits()).toHaveLength(1);
      expect(stored).not.toContain("<image-component");
    });

    it("is not dropped for the comment written elsewhere meanwhile: the user chooses", async () => {
      await picked();
      await changed("open", "<p>Elsewhere</p>");
      expect(tab.puts[0]!.signal!.aborted).toBe(false);
      expect(tab.editor()!.textContent).toContain("Stored");
      expect(text()).toContain("content_files.input.conflict");
      await click("content_files.input.latest");
      await waitForPickerDOM(() => !tab.editor(), "the edit ended");
      expect([edits(), text().includes("Elsewhere")]).toEqual([[], true]);
    });

    it.each(["whose sending the user stops", "that did not get there, and that he gives up"])(
      "%s leaves the image as it was stored",
      async (what) => {
        await picked();
        const isRunning = what.includes("stops");
        if (!isRunning) {
          await act(async () => tab.puts[0]!.answer(new Response(null, { status: 403 })));
          await waitForPickerDOM(() => !!tab.editor()!.querySelector('[role="alert"]'), "the failure");
        }
        await click("common.cancel", tab.editor()!);
        expect(tab.editor()!.querySelector('[role="alert"]')).toBeNull();
        await saves();
        expect(edits()).toHaveLength(typed ? 1 : 0);
        expect(stored.match(/<image-component/g)).toHaveLength(1);
        expect(stored).not.toContain("src=");
        expect(tab.puts[0]!.signal!.aborted).toBe(isRunning);
      }
    );
  }
);

for (const when of ["open", "withdrawn"] as const) {
  it.each(["Save", "Enter"] as const)(
    `an edit that changed nothing takes the comment written elsewhere with its form ${when}, and %s sends nothing over it`,
    async (how) => {
      await editing();
      await changed(when, "<p>Elsewhere</p>");
      expect(tab.editor()!.textContent).toBe("Elsewhere");
      expect(text()).not.toContain("content_files.input");
      if (how === "Save") await click("save");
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
    await click("save");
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
    expect(button("save").disabled).toBe(true);
    expect(edits()).toEqual([]);
  });
}

it("what the user typed and deleted again is no edit: the comment written elsewhere is taken, and Save sends nothing", async () => {
  await editing();
  await tab.typeBody("x");
  await tab.eraseBody(1);
  await changed("open", "<p>Elsewhere</p>");
  expect([tab.editor()!.textContent, text().includes("content_files.input")]).toEqual(["Elsewhere", false]);
  await click("save");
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
  await click("save");
  await waitForPickerDOM(() => edits().length === 1, "the save");
  const sent = (edits()[0]!.body as { comment_html: string }).comment_html;
  expect(sent).toContain("Elsewhere again");
  expect(sent).toContain("Typed");
  expect(sent).not.toContain("Stored");
});
