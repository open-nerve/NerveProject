// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// Another writer's name or description, read or answered while the detail is drawn and nothing in it is unsaved, takes
// the place of what it shows, so that what is typed next is an edit of it: the real details, stores and editor.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { IssueDetail, IssueUpdate } from "@nerve/api-client";
import { ROLE } from "@nerve/constants";
import { problem, refusedField } from "@/lib/auth/fake-nerve";
import { click, key, settle } from "@/lib/fake-dom";
import { loadProjects } from "@/store/project/fake-projects";
import { loadWorkspaces } from "@/store/workspace/fake-workspaces";
import { bodyImagesTab } from "./fake-body-images";
import { contentAssetOf, imageFile } from "@/store/asset/fake-assets";
import { waitForPickerDOM } from "@/components/assets/fake-image-picker";
vi.mock("@/components/editor/rich-text/editor", () => import("@/components/editor/rich-text/editor-implementation"));
vi.mock("@/components/editor/lite-text", () => import("@/components/editor/lite-text/editor-implementation"));
vi.mock("@/hooks/use-window-size", () => ({ default: () => [1024, 768] }));
vi.mock("@/components/issues/issue-detail/description-versions", () => ({ IssueDescriptionVersions: () => null }));
vi.mock("@/components/issues/issue-detail/issue-identifier", () => ({ IssueIdentifier: () => null }));
vi.mock("@/components/issues/issue-detail/issue-activity", () => ({ IssueActivity: () => null }));
vi.mock("@/components/issues/issue-detail/reactions", () => ({ IssueReaction: () => null }));
vi.mock("@/components/issues/issue-detail/sidebar", () => ({ IssueDetailsSidebar: () => null }));
vi.mock("@/components/issues/issue-detail-widgets", () => ({ IssueDetailWidgets: () => null }));
vi.mock("@/components/issues/peek-overview/properties", () => ({ PeekOverviewProperties: () => null }));
vi.mock("@/components/issues/peek-overview/header", () => ({ IssuePeekOverviewHeader: () => null }));
vi.mock("@/components/intake/content/issue-properties", () => ({ IntakeIssueContentProperties: () => null }));
vi.mock("@/components/intake/content/widgets", () => ({ IntakeWidgets: () => null }));

let tab: Awaited<ReturnType<typeof bodyImagesTab>>;
beforeEach(async () => {
  vi.useFakeTimers();
  vi.stubGlobal(
    "ClipboardEvent",
    class extends Event {
      readonly clipboardData = null;
    }
  );
  const unlaidOut = document.createElement("div");
  // oxlint-disable-next-line no-extend-native -- declares what the test environment lacks; tests only
  Object.defineProperties(Range.prototype, {
    getClientRects: { configurable: true, value: () => unlaidOut.getClientRects() },
    getBoundingClientRect: { configurable: true, value: () => unlaidOut.getBoundingClientRect() },
  });
  tab = await bodyImagesTab();
  tab.control.rewrites = true;
});
afterEach(async () => {
  await tab?.dispose();
});

const text = () => document.body.textContent ?? "";
/** Whether the page holds input that is not saved: the browser asks before it lets go of the page. */
const unsaved = () => !window.dispatchEvent(new Event("beforeunload", { cancelable: true }));
/** A change of the priority, whose answer is the whole work item, with what another writer made of it since. */
const priorityAnsweredWith = async (theirs: IssueUpdate) => {
  const accept = tab.control.patch;
  tab.control.patch = (call) => accept({ ...call, body: { ...(call.body as IssueUpdate), ...theirs } });
  await act(async () => tab.app.issue.issueDetail.issue.updateIssue("ws", "A", tab.issue.id, { priority: "high" }));
  tab.control.patch = accept;
};
/** The end of the work item as one to be changed: declined by the intake it waits in, else archived. */
const endedAs = (kind: "detail" | "peek" | "intake"): Partial<IssueDetail> =>
  kind === "intake"
    ? { intake: { status: "declined", snoozed_till: null, duplicate_to_id: null } }
    : { archived_at: "2026-10-31" };
const imageID = "33333333-3333-4333-8333-333333333333";
const theirBody = `<p class="editor-paragraph-block">Don't touch</p>`;

describe.each([
  {
    as: "as an API client writes it",
    stored:
      '<p>Original body</p>\n<ul>\n<li><input type="checkbox" checked> Done</li>\n</ul>\n' +
      `<image-component src="${imageID}"></image-component><div data-block-type="callout-component"><p>Note</p></div>`,
  },
  {
    as: "with an id on every block",
    stored:
      '<p class="editor-paragraph-block" data-id="a">Original body</p>' +
      `<image-component data-id="b" src="${imageID}" id="b" width="35%" height="auto" alignment="left" status="uploaded">` +
      "</image-component>",
  },
])("a description stored $as", ({ stored }) => {
  it.each(["detail", "peek", "intake"] as const)(
    "%s: is saved once the user changes it, not when he reads it or takes back what he typed",
    async (kind) => {
      tab.assets.set(imageID, { ...contentAssetOf(imageID, tab.hosts.issue, "description"), is_bound: true });
      tab.control.rewrites = false;
      if (kind === "intake") await tab.toIntake();
      await tab.setBody(stored);
      await tab.render(kind);
      await waitForPickerDOM(() => !!document.querySelector("img.image-component"), "the image");
      const saves = () => tab.patches().map((call) => (call.body as IssueUpdate).description_html);

      await act(async () => tab.editor()!.focus());
      await tab.placeBodyCaret(5);
      await act(async () => tab.editor()!.blur());
      await tab.debounce();
      expect([saves(), unsaved()], "only read").toEqual([[], false]);

      await tab.typeBody("x");
      expect(unsaved(), "typed").toBe(true);
      await tab.eraseBody(1);
      expect(unsaved(), "and deleted").toBe(false);
      await tab.debounce();
      expect(saves()).toEqual([]);

      await tab.typeBody("x");
      await tab.debounce();
      expect(saves()).toEqual([expect.stringContaining('<p class="editor-paragraph-block">Origxinal body</p>')]);
      expect(saves()[0]).not.toContain("data-id");
      await tab.eraseBody(1);
      await tab.debounce();
      expect(tab.canonical().description_html, "deleted once it was saved").toBe(stored);
      expect([saves().length, unsaved()]).toEqual([2, false]);
    }
  );
});
it.each(["detail", "peek", "intake"] as const)(
  "%s: another's description, brought by the answer to another field, is shown, and typing goes on from it",
  async (kind) => {
    if (kind === "intake") await tab.toIntake();
    await tab.render(kind);
    const field = tab.editor();
    await priorityAnsweredWith({ description_html: theirBody });
    expect(tab.editor()!.textContent).toBe("Don't touch");
    expect(tab.editor(), "in the same editor").toBe(field);
    await tab.debounce();
    expect(tab.patches(), "showing it saves nothing").toHaveLength(1);
    await tab.placeBodyCaret(tab.editor()!.textContent!.length + 1);
    await tab.typeBody(" this");
    await tab.debounce();
    expect(tab.patches()).toHaveLength(2);
    expect(tab.patches()[1]!.body).toEqual({ description_html: expect.stringContaining("Don't touch this") });
    expect(text()).not.toContain("content_files.input");
  }
);
it.each(["detail", "peek", "intake"] as const)(
  "%s: the code of another's description, an empty line and highlighting in it, is sent as it was with what is typed after it",
  async (kind) => {
    if (kind === "intake") await tab.toIntake();
    await tab.render(kind);
    await priorityAnsweredWith({
      description_html:
        "<p>Before</p><pre><code>const a = 1;\n\n  const b = 2;\n</code></pre>" +
        '<pre><code class="language-go"><span class="hljs-comment">// one line</span>\n' +
        '<span class="hljs-keyword">func</span> main() {\n\n' +
        '\t<span class="hljs-keyword">return</span> <span>__x__</span>\n}</code></pre><p>After</p>',
    });
    await tab.placeBodyCaret(Number.MAX_SAFE_INTEGER);
    await tab.typeBody("!");
    await tab.debounce();
    expect(tab.patches()).toHaveLength(2);
    const { description_html: sent } = tab.patches()[1]!.body as IssueUpdate;
    const { body } = new DOMParser().parseFromString(sent!, "text/html");
    expect([...body.children].map(({ tagName, textContent }) => [tagName, textContent])).toEqual([
      ["P", "Before"],
      ["PRE", "const a = 1;\n\n  const b = 2;\n"],
      ["PRE", "// one line\nfunc main() {\n\n\treturn __x__\n}"],
      ["P", "After!"],
    ]);
    expect(body.querySelector("pre + pre code")!.className).toBe("language-go");
  }
);
it("a description saved elsewhere on the page, as by the edit dialog, is shown in the detail's editor", async () => {
  await tab.render();
  await act(async () =>
    tab.app.issue.issueDetail.issue.updateIssue("ws", "A", tab.issue.id, {
      name: "Renamed",
      description_html: theirBody,
    })
  );
  expect([tab.titleField()!.value, tab.editor()!.textContent]).toEqual(["Renamed", "Don't touch"]);
});
it.each([
  ["no id", "<image-component></image-component>"],
  ["an id", '<image-component id="b" status="pending"></image-component>'],
])("a stored description with an image without a file, and %s, is as any other", async (_id, image) => {
  tab.control.rewrites = false;
  await tab.setBody(`<p>Original body</p>${image}`);
  await tab.render();
  await tab.typeBody("Mine ");
  expect(text()).not.toContain("content_files.image.unfinished");
  await tab.debounce();
  expect([tab.patches().length, unsaved()], "saved").toEqual([1, false]);
  expect(tab.patches()[0]!.body).toEqual({ description_html: expect.stringMatching(/Mine .*<image-component/) });
  await priorityAnsweredWith({ description_html: theirBody });
  expect(tab.editor()!.textContent, "another's is shown").toBe("Don't touch");
  expect(text()).not.toContain("content_files.input");
  await tab.debounce();
  expect(tab.patches()).toHaveLength(2);
});
it.each([
  ["", ""],
  [", an image of the stored one lacking its file", "<image-component></image-component>"],
])("another's description read while the detail is read-only is shown%s", async (_lacking, image) => {
  const { respond } = tab.nerve;
  tab.nerve.respond = undefined;
  // An administrator of the workspace is one of each of its projects.
  await loadWorkspaces(tab.nerve, tab.app.workspaceRoot, [{ ...tab.workspace, role: ROLE.GUEST }]);
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [
    { ...tab.project, member_role: ROLE.GUEST, guest_view_all_features: true },
  ]);
  tab.nerve.respond = respond;
  await tab.setBody(tab.canonical().description_html + image);
  await tab.render("read-only");
  const field = document.querySelector(".tiptap")!;
  expect(field.getAttribute("contenteditable")).toBe("false");
  expect(field.textContent).toContain("Original body");
  const theirs = { ...tab.canonical(), description_html: theirBody, updated_at: new Date().toISOString() };
  await act(async () => tab.app.issue.issues.acceptRead(theirs, tab.app.issue.captureRead()));
  expect([field.isConnected, field.textContent]).toEqual([true, "Don't touch"]);
});
it.each(["detail", "peek", "intake"] as const)(
  "%s: a description that has become read-only goes on showing what others make of it, in the same editor",
  async (kind) => {
    if (kind === "intake") await tab.toIntake();
    await tab.render(kind);
    await read(endedAs(kind));
    await tab.debounce();
    const field = document.querySelector(".tiptap")!;
    expect([field.getAttribute("contenteditable"), field.textContent]).toEqual(["false", "Original body"]);
    expect(text(), "nothing was typed").not.toContain("content_files.input.read_only");
    await read({ description_html: theirBody });
    expect([field.isConnected, field.textContent]).toEqual([true, "Don't touch"]);
    await read({ description_html: theirBody.replace("touch", "wait") });
    expect([field.isConnected, field.textContent]).toEqual([true, "Don't wait"]);
    expect(tab.patches()).toHaveLength(0);
  }
);
it.each(["detail", "peek", "intake"] as const)(
  "%s: a description that becomes read-only shows what is stored, and says that what was typed since is kept",
  async (kind) => {
    if (kind === "intake") await tab.toIntake();
    await tab.render(kind);
    await tab.typeBody("x");
    await read(endedAs(kind));
    const field = document.querySelector(".tiptap")!;
    expect([field.getAttribute("contenteditable"), field.textContent]).toEqual(["false", "Original body"]);
    expect(text()).toContain("content_files.input.read_only");
    expect([tab.patches().length, unsaved()]).toEqual([0, true]);
  }
);
it("another's description with an image takes the place of what was typed and saved here", async () => {
  const errors = vi.spyOn(console, "error");
  tab.assets.set(imageID, { ...contentAssetOf(imageID, tab.hosts.issue, "description"), is_bound: true });
  await tab.render();
  await tab.replaceBody('<p class="editor-paragraph-block">It\'s mine</p>');
  await tab.debounce();
  await priorityAnsweredWith({
    description_html: `${theirBody}<image-component src="${imageID}"></image-component>`,
  });
  await waitForPickerDOM(() => !!document.querySelector("img.image-component"), "their image");
  expect(tab.editor()!.textContent).toContain("Don't touch");
  expect(tab.editor()!.textContent).not.toContain("mine");
  await tab.debounce();
  expect(tab.patches()).toHaveLength(2);
  expect(errors.mock.calls.map(([message]) => String(message))).toEqual([]);
});
it.each(["pasted into the description", "picked for an image the stored description lacks"] as const)(
  "another's description does not end the upload of an image %s, nor replace it: the user chooses",
  async (how) => {
    const picked = how.startsWith("picked");
    if (picked) await tab.setBody("<p>Original body</p><image-component></image-component>");
    await tab.render();
    if (picked) {
      await waitForPickerDOM(() => !!tab.editor()!.querySelector('input[type="file"]'), "the image's file field");
      await tab.select([imageFile()], tab.editor()!);
    } else await tab.paste(undefined, [imageFile()]);
    await waitForPickerDOM(() => tab.puts.length === 1, "image PUT");
    const field = tab.editor();
    await priorityAnsweredWith({ description_html: theirBody });
    expect(tab.puts[0]!.signal?.aborted, "the upload goes on").toBe(false);
    expect(tab.editor()).toBe(field);
    expect(tab.editor()!.textContent).toContain("Original body");
    const offers = () => ["keep", "latest"].map((choice) => text().includes(`content_files.input.${choice}`));
    expect(text()).toContain(`content_files.input.${picked ? "busy" : "conflict"}`);
    expect(offers(), "until the image is there, only a pasted one is input that could be saved").toEqual([
      !picked,
      true,
    ]);
    await act(async () => tab.puts[0]!.answer(new Response(null, { status: 200 })));
    await waitForPickerDOM(() => !!document.querySelector("img.image-component"), "the uploaded image");
    await tab.debounce();
    expect(text(), "now that it is input").toContain("content_files.input.conflict");
    expect(offers()).toEqual([true, true]);
    expect(tab.patches(), "nor is theirs overwritten unasked").toHaveLength(1);
    await click("content_files.input.keep");
    await waitForPickerDOM(() => tab.patches().length === 2, "the user's choice saved");
    const [id] = [...tab.assets.keys()];
    expect(tab.patches()[1]!.body).toMatchObject({ description_html: expect.stringContaining(`src="${id}"`) });
    expect(text()).not.toContain("content_files.input");
  }
);
it("choosing the latest saved content shows another's description and saves nothing", async () => {
  await tab.render();
  await tab.typeBody("Mine ");
  await priorityAnsweredWith({ description_html: theirBody });
  expect(text()).toContain("content_files.input.conflict");
  await click("content_files.input.latest");
  expect(tab.editor()!.textContent).toBe("Don't touch");
  await tab.debounce();
  expect(tab.patches()).toHaveLength(1);
  expect(text()).not.toContain("content_files.input");
});
describe.each(["detail", "peek"] as const)("%s: the focus goes on from a button that goes as it is pressed", (kind) => {
  const FIELDS = {
    title: { type: () => tab.typeTitle("Mine"), theirs: { name: "Theirs" }, it: () => tab.titleField() },
    description: { type: () => tab.typeBody("Mine "), theirs: { description_html: theirBody }, it: () => tab.editor() },
  };
  it.each([
    ["title", "content_files.input.keep"],
    ["title", "content_files.input.latest"],
    ["description", "content_files.input.keep"],
    ["description", "content_files.input.latest"],
  ] as const)("to the %s, from the choice %s", async (name, choice) => {
    const field = FIELDS[name];
    await tab.render(kind);
    await field.type();
    await priorityAnsweredWith(field.theirs);
    await click(choice);
    await settle();
    expect(text()).not.toContain("content_files.input");
    expect(document.activeElement).toBe(field.it());
  });
  const busy = () => problem(503, "server_busy");
  it.each([
    ["title", "failed", busy],
    ["title", "was refused for it", () => refusedField("name", "too_long")],
    ["description", "failed", busy],
  ] as const)("to the %s, from the retry of a save that %s", async (name, _why, refusal) => {
    const accept = tab.control.patch;
    await tab.render(kind);
    tab.control.patch = (call) => call.answer(refusal());
    await FIELDS[name].type();
    await tab.debounce();
    tab.control.patch = accept;
    await click("common.retry");
    await settle();
    expect(document.activeElement).toBe(FIELDS[name].it());
  });
});

/** The work item as another read brings it, all of it at once. */
const read = (change: Partial<IssueDetail>) =>
  act(async () => {
    const next = { ...tab.app.issue.issues.getIssueDetailById(tab.issue.id)!, ...change };
    tab.app.issue.issues.acceptRead({ ...next, updated_at: new Date().toISOString() }, tab.app.issue.captureRead());
  });
const shown = () => document.querySelector(".tiptap")?.textContent;
it.each(["detail", "peek"] as const)(
  "%s: another's description that comes with the end of the archive, or the start of it, is in the editor built then",
  async (kind) => {
    await tab.render(kind);
    await read({ archived_at: "2026-10-31", description_html: theirBody });
    await tab.debounce();
    expect([tab.editor(), shown()], "read-only").toEqual([null, "Don't touch"]);
    const theirNext = theirBody.replace("touch", "wait");
    await read({ archived_at: null, description_html: theirNext });
    await tab.debounce();
    expect([!!tab.editor(), shown()], "editable again").toEqual([true, "Don't wait"]);
    expect(tab.patches()).toHaveLength(0);
    await tab.placeBodyCaret(tab.editor()!.textContent!.length + 1);
    await tab.typeBody(" long");
    await tab.debounce();
    expect(tab.patches().map(({ body }) => body)).toEqual([
      { description_html: expect.stringContaining("Don't wait long") },
    ]);
    expect(text()).not.toContain("content_files.input");
  }
);
it("undoing after another's description was taken over neither brings the old one back nor sends it", async () => {
  await tab.render();
  await tab.typeBody("Mine ");
  await tab.debounce();
  expect(tab.patches()).toHaveLength(1);
  await priorityAnsweredWith({ description_html: theirBody });
  expect(shown()).toBe("Don't touch");
  const undo = () => key("z", { keyCode: 90, ctrlKey: true }, tab.editor());
  await undo();
  await undo();
  await tab.debounce();
  expect(shown()).toBe("Don't touch");
  expect(tab.patches(), "only what was typed, and the priority").toHaveLength(2);
  // What is typed on it is undone as far as it, and that is what is sent.
  await tab.typeBody("Now ");
  await undo();
  await tab.debounce();
  expect(shown()).toBe("Don't touch");
  for (const { body } of tab.patches().slice(2)) expect(JSON.stringify(body)).not.toMatch(/Mine|Original/);
});
