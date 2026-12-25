// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// The details of a work item while it is read again, as each change of its comments, links or files has it: in the
// actual page, peek and intake, with the real stores, editors and controls (fake-body-images.tsx), all that is shown
// stays, and stays in use; it is only said to be busy.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { waitForPickerDOM } from "@/components/assets/fake-image-picker";
import { editorDOM } from "@/components/editor/fake-editor-dom";
import { json, problem, type Call } from "@/lib/auth/fake-nerve";
import { toasts } from "@/lib/fake-toast";
import { attachmentOf } from "@/store/asset/fake-assets";
import { issueActivityOf, issueDetailOf, issueLinkOf, issueReactionOf } from "@/store/issue/fake-issues";
import { labelOf } from "@/store/project/fake-projects";
import type { RootStore } from "@/store/root.store";
import { bodyImagesTab } from "./fake-body-images";
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: { state: { loginId: "images" } }, publicClient: {} }));
vi.mock("@/lib/auth/use-session", () => ({ useSession: () => ({ status: "signed-in", loginId: "images" }) }));
const bound = vi.hoisted(() => ({ app: undefined as RootStore | undefined }));
vi.mock("@/lib/store-context", async () => ({
  get rootStore() {
    return bound.app;
  },
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));
vi.mock("@/components/editor/rich-text", () => import("@/components/editor/rich-text/editor-implementation"));
vi.mock("@/components/editor/lite-text", () => import("@/components/editor/lite-text/editor-implementation"));
vi.mock("@/hooks/use-platform-os", () => ({ usePlatformOS: () => ({ isMobile: false }) }));
vi.mock("@/hooks/use-window-size", () => ({ default: () => [1024, 768] }));

let tab: Awaited<ReturnType<typeof bodyImagesTab>>;
beforeEach(async () => {
  vi.useFakeTimers();
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  toasts.length = 0;
  editorDOM();
  tab = await bodyImagesTab();
  bound.app = tab.app;
});
afterEach(async () => {
  await tab?.dispose();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const KINDS = ["detail", "peek", "intake"] as const;
const settled = () => act(async () => void (await vi.advanceTimersByTimeAsync(400)));
async function open(kind: (typeof KINDS)[number]) {
  if (kind === "intake") await tab.toIntake();
  // The page's route reads all it shows; the peek and the intake read that themselves.
  if (kind === "detail")
    await act(async () => void (await tab.app.issue.issueDetail.fetchIssue("ws", "A", tab.issue.id)));
  await tab.render(kind);
  await waitForPickerDOM(() => !!document.getElementById(`comment-${tab.comment.id}`), "the comments");
  await settled();
}
/** nerve keeps the reads again of the work item from now on, until the function returned has it answer them. */
function heldReads() {
  const reads: Call[] = [];
  const { core } = tab.control;
  tab.control.core = (call) => void reads.push(call);
  return {
    out: () => waitForPickerDOM(() => reads.length > 0, "the work item, being read again"),
    release: async () => {
      tab.control.core = core;
      await act(async () => reads.splice(0).forEach(core));
      await settled();
    },
  };
}
/** What the body, which holds the title, says of itself. */
const busy = () => tab.titleField()?.closest("[aria-busy]")?.getAttribute("aria-busy");
/** The user presses the control by the keyboard, which it has the focus of then. */
const press = (control: HTMLElement) =>
  act(async () => {
    control.focus();
    control.click();
  });
/** The controls the user can use now, wherever they are drawn. */
const inUse = () =>
  [...document.querySelectorAll<HTMLElement>("a, button, input, textarea, [contenteditable='true']")].filter(
    (control) => !control.matches(":disabled, [inert] *")
  );

it.each(KINDS)("%s: is busy while the work item is read again, every control staying, in use", async (kind) => {
  await open(kind);
  const before = inUse();
  expect(before.length).toBeGreaterThan(20);
  expect(busy()).toBe("false");
  const { out, release } = heldReads();
  // As each write of what hangs on the work item has it read, once nerve has made the write.
  const read = tab.app.issue.issues.refreshAuthoritative(tab.issue.id, { afterWrite: true });
  await out();
  expect(busy()).toBe("true");
  const now = new Set(inUse());
  expect(before.filter((control) => !now.has(control)).map((control) => control.outerHTML)).toEqual([]);
  await release();
  await read;
  expect(busy()).toBe("false");
});

it.each(KINDS)("%s: what is changed elsewhere shows in the same controls, once it is read again", async (kind) => {
  await open(kind);
  // The intake has no start date.
  const controls = ["common.priority: none", "issue.add.start_date", "issue.add.due_date"].flatMap(
    (text) => [...document.querySelectorAll("button")].find((button) => button.textContent === text) ?? []
  );
  const same = [tab.titleField()!, tab.editor()!, ...controls];
  const changed = { name: "Renamed", description_html: "<p>Rewritten</p>", priority: "urgent" };
  const dates = { start_date: "2026-12-01", target_date: "2026-12-24", updated_at: "2027-01-01T00:00:00Z" };
  tab.control.core = (call) => call.answer(json(200, { ...tab.canonical(), ...changed, ...dates }));
  await act(async () => void (await tab.app.issue.issues.refreshAuthoritative(tab.issue.id)));
  await settled();
  expect(same.map((control) => control.isConnected)).not.toContain(false);
  expect([tab.titleField()!.value, ...same.slice(1).map(({ textContent }) => textContent)]).toEqual([
    "Renamed",
    "Rewritten",
    "common.priority: urgent",
    ...(kind === "intake" ? [] : ["Dec 01, 2026"]),
    "Dec 24, 2026",
  ]);
});

/** What a control says of itself: whether it is busy, and takes no press, by its pointer too. */
const waits = (control: Element) => [
  control.getAttribute("aria-busy"),
  control.getAttribute("aria-disabled"),
  control.classList.contains("cursor-progress"),
];
const WAITS = ["true", "true", true];
const FREE = ["false", null, false];
const chip = (name: string) => [...document.querySelectorAll("button")].find((button) => button.textContent === name);
it.each(KINDS)("%s: labels taken off in a row all go, each in its turn, and stay in use until then", async (kind) => {
  const labels = ["Bug", "UI", "Docs"].map((name, at) => labelOf(tab.project, name, at + 1));
  const [, ui, docs] = labels.map(({ id }) => id);
  const { respond } = tab.nerve;
  tab.nerve.respond = (call) =>
    call.path.endsWith("/labels") ? call.answer(json(200, { data: labels })) : respond!(call);
  await act(async () => void (await tab.app.label.fetchProjectLabels("A")));
  tab.control.core = (call) => call.answer(json(200, { ...tab.canonical(), label_ids: labels.map(({ id }) => id) }));
  await act(async () => void (await tab.app.issue.issues.refreshAuthoritative(tab.issue.id)));
  await open(kind);
  const patches: Call[] = [];
  tab.control.patch = (call) => void patches.push(call);
  const made = async (at: number) => {
    const now = { ...(patches[at]!.body as object), updated_at: `2027-01-0${at + 1}T00:00:00Z` };
    await act(async () => patches[at]!.answer(json(200, { ...tab.canonical(), ...now })));
    await settled();
  };
  const shown = () => {
    const chips = ["Bug", "UI", "Docs"].map(chip);
    expect(chips.filter((label) => label?.matches(":disabled"))).toEqual([]);
    return chips.map((label) => label && waits(label));
  };
  expect(shown()).toEqual([FREE, FREE, FREE]);
  await press(chip("Bug")!);
  await waitForPickerDOM(() => patches.length === 1, "the first change");
  expect(shown()).toEqual([WAITS, FREE, FREE]);
  await press(chip("UI")!);
  await press(chip("UI")!);
  expect([shown(), document.activeElement === chip("UI")]).toEqual([[WAITS, WAITS, FREE], true]);
  await made(0);
  await waitForPickerDOM(() => patches.length === 2, "the second change");
  expect(shown()).toEqual([undefined, WAITS, FREE]);
  await made(1);
  expect(shown()).toEqual([undefined, undefined, FREE]);
  expect(patches.map(({ body }) => body)).toEqual([{ label_ids: [ui, docs] }, { label_ids: [docs] }]);
});

const words = () => document.body.textContent!;
const spins = () => document.querySelectorAll(".animate-spin").length;
it.each([
  ["detail", "issue.empty_state.issue_detail.title"],
  ["peek", "errors.issue_not_found"],
] as const)(
  "%s: a work item nerve no longer has for the user leaves at once, and the page says so",
  async (kind, said) => {
    await open(kind);
    tab.control.core = (call) => call.answer(problem(404, "issue.not_found"));
    await act(async () => void (await tab.app.issue.issues.refreshAuthoritative(tab.issue.id, { afterWrite: true })));
    expect([!!tab.titleField(), !!tab.editor(), words().includes(said)]).toEqual([false, false, true]);
  }
);

it.each(["detail", "peek"] as const)(
  "%s: each section shows what it has while it is read again, and says nothing of that",
  async (kind) => {
    const { id } = tab.issue;
    const [child, grandchild] = [{ sub_issues_count: 1, parent_id: id }, { parent_id: "child" }];
    const has: Record<string, unknown[]> = {
      [`${id}/links`]: [{ ...issueLinkOf("link", id), title: "Its link" }],
      [`${id}/attachments`]: [attachmentOf("its-file")],
      [`${id}/activities`]: [{ ...issueActivityOf("activity", id), new_value: "Its former name" }],
      [`${id}/sub-issues`]: [{ ...issueDetailOf("child"), ...child, name: "Its child" }],
      "child/sub-issues": [{ ...issueDetailOf("grandchild"), ...grandchild, name: "Its grandchild" }],
      [`${id}/relations`]: [
        {
          id: "relation",
          relation_type: "blocking",
          created_at: "2026-10-29T00:00:00Z",
          issue: issueDetailOf("Blocked"),
        },
      ],
    };
    const { respond } = tab.nerve;
    tab.control.core = (call) =>
      call.answer(json(200, { ...tab.canonical(), link_count: 1, attachment_count: 1, sub_issues_count: 1 }));
    const answer = (call: Call) => {
      const data = has[call.path.replace("/api/v0/issues/", "")];
      if (call.path === "/api/v0/issues/child") call.answer(json(200, { ...issueDetailOf("child"), ...child }));
      else if (data) call.answer(json(200, { data, next_cursor: null }));
      else respond!(call);
    };
    tab.nerve.respond = answer;
    await act(async () => void (await tab.app.issue.issues.refreshAuthoritative(id)));
    await open(kind);
    // Its links and its sub-work items are shown to begin with; what is under one of these is not.
    for (const name of ["common.relations1", "content_files.title1", "common.sub_work_items"]) {
      // oxlint-disable-next-line no-await-in-loop -- each is pressed once the one before is open
      await tab.click(name);
    }
    await settled();
    const before = words();
    const things = [
      "Its link",
      "its-file.txt",
      "Its former name",
      "Its child",
      "Its grandchild",
      "Blocked",
      "Original comment",
    ];
    expect(things.filter((thing) => !before.includes(thing))).toEqual([]);
    const reads: Call[] = [];
    tab.nerve.respond = (call) => void reads.push(call);
    const { activity, comment, link, reaction, relation, subIssues } = tab.app.issue.issueDetail;
    await act(async () => {
      for (const read of [
        activity.fetchActivities,
        comment.fetchComments,
        link.fetchLinks,
        reaction.fetchReactions,
        relation.fetchRelations,
        subIssues.fetchSubIssues,
      ])
        void read("ws", "A", id).catch(() => undefined);
    });
    const toggle = tab.button("common.sub_work_items");
    await press(toggle);
    expect(words(), "its child closed").not.toContain("Its grandchild");
    await press(toggle);
    await settled();
    const paths = ["links", "activities", "comments", "reactions", "relations", "sub-issues"];
    expect(new Set(reads.map(({ path }) => path.replace("/api/v0/issues/", "")))).toEqual(
      new Set([...paths.map((path) => `${id}/${path}`), "child/sub-issues"])
    );
    expect([words(), spins(), document.activeElement === toggle]).toEqual([before, 0, true]);
    tab.nerve.respond = answer;
    await act(async () => reads.forEach(answer));
    await settled();
    expect([words(), spins(), document.activeElement === toggle]).toEqual([before, 0, true]);
  }
);

/** The field of the link's dialog, while that is open. */
const url = () => document.querySelector<HTMLInputElement>("#url");
it.each(KINDS.flatMap((kind) => (["link", "file"] as const).map((first) => [kind, first] as const)))(
  "%s: a link and a file added at once are both said to be in, though the other's read of its activity overtakes the %s's",
  async (kind, first) => {
    const { id } = tab.issue;
    await open(kind);
    const activities: Call[] = [];
    const respond = tab.nerve.respond!;
    tab.nerve.respond = (call) => {
      if (call.path === `/api/v0/issues/${id}/activities`) activities.push(call);
      else if (call.path === `/api/v0/issues/${id}/links` && call.method === "POST")
        call.answer(json(201, issueLinkOf("link", id)));
      else respond(call);
    };
    await tab.click("content_files.title0");
    const files = tab.button("content_files.refresh").closest<HTMLElement>("[aria-busy]")!;
    await tab.select([new File(["body"], "note.txt", { type: "text/plain" })], files);
    await tab.click("content_files.upload", files);
    await waitForPickerDOM(() => tab.puts.length === 1, "the file, on its way");
    await tab.click("issue.add.link");
    await waitForPickerDOM(() => !!url(), "the link's dialog");
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(url(), "https://example.test/");
      url()!.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const add = {
      link: () => act(async () => url()!.form!.requestSubmit()),
      file: () => act(async () => tab.puts[0]!.answer(new Response(null, { status: 200 }))),
    };
    await add[first]();
    await waitForPickerDOM(() => activities.length === 1, "its activity, read after the first");
    await add[first === "link" ? "file" : "link"]();
    await waitForPickerDOM(() => activities.length === 2, "its activity, read after the second");
    await act(async () => activities.forEach(respond));
    await settled();
    expect(toasts.map(({ message }) => message).toSorted()).toEqual([
      "content_files.confirmed_upload",
      "links.toasts.created.message",
    ]);
    expect([url(), document.querySelector('[role="alert"]')?.textContent]).toEqual([null, undefined]);
  }
);

const PILLS = { "128077": "👍", "127881": "🎉" };
type Emoji = keyof typeof PILLS;
describe.each(["the work item", "its comment"] as const)("a reaction to %s", (of) => {
  /** Opens the details with another's reactions by these emoji; nerve keeps each of the user's, and the reads after it. */
  async function reactions(kind: (typeof KINDS)[number], emoji: Emoji[]) {
    const comment = of === "its comment";
    const by = (reaction: string, actor_id: string) => {
      const { issue_id, ...row } = { ...issueReactionOf(`${reaction}-${actor_id}`, tab.issue.id, actor_id), reaction };
      return comment ? { ...row, comment_id: tab.comment.id } : { ...row, issue_id };
    };
    const rows = emoji.map((one) => by(one, "u-other"));
    const writes: Call[] = [];
    const reads: Call[] = [];
    let keepsReads = false;
    const { respond } = tab.nerve;
    const answer = (call: Call) => {
      const read = { ...tab.comment, comment_html: "<p>Original comment</p>", reactions: comment ? rows : [] };
      if (call.path.endsWith("/comments")) call.answer(json(200, { data: [read], next_cursor: null }));
      else if (call.path.endsWith("/reactions")) call.answer(json(200, { data: comment ? [] : rows }));
      else respond!(call);
    };
    tab.nerve.respond = (call) => {
      if (call.method === "POST") writes.push(call);
      else if (keepsReads) reads.push(call);
      else answer(call);
    };
    await act(async () => void (await tab.app.issue.issueDetail.comment.fetchComments("ws", "A", tab.issue.id)));
    await open(kind);
    const within = comment ? document.getElementById(`comment-${tab.comment.id}`)! : document;
    const buttons = [...within.querySelectorAll<HTMLButtonElement>("fieldset button[aria-pressed]")];
    return {
      pills: emoji.map((one) => buttons.find((button) => button.textContent!.startsWith(PILLS[one]))!),
      sent: () => writes.map(({ body }) => (body as { reaction: string }).reaction),
      /** nerve makes the last one sent, and is asked for what follows it. */
      made: async () => {
        const mine = by((writes.at(-1)!.body as { reaction: string }).reaction, tab.app.issue.currentUserId!);
        rows.push(mine);
        keepsReads = true;
        await act(async () => writes.at(-1)!.answer(json(201, mine)));
        await waitForPickerDOM(() => reads.length > 0, "what follows it, being read");
      },
      followed: async () => {
        keepsReads = false;
        await act(async () => reads.splice(0).forEach(answer));
        await settled();
      },
    };
  }

  it.each(KINDS)("%s: is sent once, what was pressed keeping the focus until all is read again", async (kind) => {
    const { pills, sent, made, followed } = await reactions(kind, ["128077"]);
    const button = pills[0]!;
    const shown = () => [button.isConnected, button.matches(":disabled"), document.activeElement === button];
    await press(button);
    await waitForPickerDOM(() => sent().length === 1, "the reaction");
    expect([...shown(), waits(button)], "while it is made").toEqual([true, false, true, WAITS]);
    await press(button);
    await made();
    expect([...shown(), waits(button)], "while that is read").toEqual([true, false, true, WAITS]);
    await press(button);
    await followed();
    expect([...shown(), waits(button), button.getAttribute("aria-pressed")]).toEqual([true, false, true, FREE, "true"]);
    expect(sent()).toEqual(["128077"]);
  });

  it.each(KINDS)("%s: another is made in its turn, pressed meanwhile; each alone says that it waits", async (kind) => {
    const { pills, sent, made, followed } = await reactions(kind, ["128077", "127881"]);
    await press(pills[0]!);
    expect(pills.map(waits)).toEqual([WAITS, FREE]);
    await press(pills[1]!);
    await press(pills[1]!);
    await waitForPickerDOM(() => sent().length > 0, "the first reaction");
    expect([pills.map(waits), sent()]).toEqual([[WAITS, WAITS], ["128077"]]);
    await made();
    await followed();
    await waitForPickerDOM(() => sent().length > 1, "the second reaction");
    expect([pills.map(waits), sent()]).toEqual([
      [FREE, WAITS],
      ["128077", "127881"],
    ]);
    await made();
    await followed();
    expect(pills.map((pill) => [pill.isConnected, waits(pill), pill.getAttribute("aria-pressed")])).toEqual([
      [true, FREE, "true"],
      [true, FREE, "true"],
    ]);
    expect(sent()).toEqual(["128077", "127881"]);
  });
});
