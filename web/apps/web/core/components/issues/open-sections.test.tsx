// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// Which sections of a work item's details are open once the user has added to one of them: that one, and those that
// were. The actual page, peek and intake, with the real stores and dialogs (fake-body-images.tsx).
import { act } from "react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { waitForPickerDOM } from "@/components/assets/fake-image-picker";
import { clickSelection } from "@/components/core/modals/fake-issue-selection";
import { editorDOM } from "@/components/editor/fake-editor-dom";
import { json, type Call } from "@/lib/auth/fake-nerve";
import { attachmentOf } from "@/store/asset/fake-assets";
import { issueDetailOf, issueLinkOf } from "@/store/issue/fake-issues";
import type { RootStore } from "@/store/root.store";
import { bodyImagesTab } from "./fake-body-images";
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: { state: { loginId: "images" } }, publicClient: {} }));
vi.mock("@/lib/auth/use-session", () => ({ useSession: () => ({ status: "signed-in", loginId: "images" }) }));
const bound = vi.hoisted(() => ({ app: undefined as RootStore | undefined }));
vi.mock("@/hooks/store/store-context", async () => ({
  get rootStore() {
    return bound.app;
  },
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));
vi.mock("@/components/editor/rich-text/editor", () => import("@/components/editor/rich-text/editor-implementation"));
vi.mock("@/components/editor/lite-text", () => import("@/components/editor/lite-text/editor-implementation"));
vi.mock("@/hooks/use-platform-os", () => ({ usePlatformOS: () => ({ isMobile: false }) }));
vi.mock("@/hooks/use-window-size", () => ({ default: () => [1024, 768] }));

let tab: Awaited<ReturnType<typeof bodyImagesTab>>;
beforeEach(async () => {
  vi.useFakeTimers();
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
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
const settled = () => act(async () => void (await vi.advanceTimersByTimeAsync(400)));

const FILES = "content_files.title";
const SUB_ITEMS = "common.sub_work_items";
const RELATIONS = "common.relations";
const LINKS = "common.links";
/** What opens and closes the section of that name, which tells how much is in it: the composer's files do not. */
const trigger = (name: string) =>
  [...document.querySelectorAll<HTMLButtonElement>("button[aria-expanded]")].find(
    ({ textContent }) => textContent!.startsWith(name) && textContent !== name
  );
/** The sections the details have, and whether each is open. */
const sections = () =>
  Object.fromEntries(
    [FILES, SUB_ITEMS, RELATIONS, LINKS].flatMap((name) => {
      const expanded = trigger(name)?.getAttribute("aria-expanded");
      return expanded ? [[name, expanded === "true"]] : [];
    })
  );

const relationTo = (id: string) => ({
  id: `relation-${id}`,
  relation_type: "blocking" as const,
  created_at: "2026-10-29T00:00:00Z",
  issue: issueDetailOf(id),
});
const press = (name: string) => act(async () => trigger(name)!.click());
/** Opens the details of a work item that has one of each, with all its sections; nerve takes what the user adds. */
async function open(kind: "detail" | "peek" | "intake") {
  const { id } = tab.issue;
  const child = (its: string) => ({ ...issueDetailOf(its), parent_id: id });
  const rows: Record<string, unknown[]> = {
    attachments: [attachmentOf("file")],
    links: [issueLinkOf("link", id)],
    relations: [relationTo("another")],
    "sub-issues": [child("one")],
  };
  /** The row nerve makes of what it is sent there. */
  const makes: Record<string, unknown> = {
    links: issueLinkOf("added", id),
    relations: relationTo("found"),
    "sub-issues": child("found"),
  };
  const { respond } = tab.nerve;
  tab.control.core = (call) => {
    const [attachment_count, link_count, sub_issues_count] = ["attachments", "links", "sub-issues"].map(
      (of) => rows[of]!.length
    );
    call.answer(json(200, { ...tab.canonical(), attachment_count, link_count, sub_issues_count }));
  };
  tab.nerve.respond = (call: Call) => {
    const of = call.path.replace(`/api/v0/issues/${id}/`, "");
    const other = /^\/api\/v0\/issues\/(another|one|found|made)$/.exec(call.path)?.[1];
    if (call.method === "GET" && rows[of]) call.answer(json(200, { data: rows[of], next_cursor: null }));
    else if (call.method === "POST" && makes[of]) {
      rows[of]!.push(makes[of]);
      call.answer(json(of === "sub-issues" ? 200 : 201, of === "links" ? makes[of] : { data: [makes[of]] }));
    } else if (call.method === "POST" && call.path === "/api/v0/projects/A/issues") {
      rows["sub-issues"]!.push(child("made"));
      call.answer(json(201, child("made")));
    } else if (call.path.endsWith("/issue-search")) call.answer(json(200, { data: [issueDetailOf("found")] }));
    else if (other) call.answer(json(200, issueDetailOf(other)));
    else respond!(call);
  };
  if (kind === "intake") await tab.toIntake();
  await act(async () => void (await tab.app.issue.issueDetail.issue.fetchIssue("ws", "A", id)));
  tab.app.router.setQuery({ workspaceSlug: "ws" });
  await tab.render(kind, (content) => (
    <MemoryRouter initialEntries={["/ws/projects"]}>
      <Routes>
        <Route path="/:workspaceSlug/projects" element={content} />
      </Routes>
    </MemoryRouter>
  ));
  await waitForPickerDOM(() => !!trigger(LINKS), "the sections");
  await settled();
  // Its links and its sub-work items are open to begin with.
  await press(FILES);
  if (kind !== "intake") await press(RELATIONS);
}

const fill = (field: string, value: string) =>
  act(async () => {
    const input = document.querySelector<HTMLInputElement>(field)!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
const submit = (field: string) =>
  act(async () => document.querySelector<HTMLInputElement>(field)!.form!.requestSubmit());
/** Presses the button of that name, and chooses item in its menu, if it has one. */
async function begin(name: string, item?: string) {
  await tab.click(name);
  if (item) {
    const chosen = () =>
      [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(({ textContent }) => textContent === item);
    await waitForPickerDOM(() => !!chosen(), "the menu");
    await act(async () => chosen()!.click());
  }
  await waitForPickerDOM(() => !!document.querySelector('[role="dialog"]'), "the dialog");
  await settled();
}
const chooseFound = async () => {
  await waitForPickerDOM(() => !!document.querySelector('[role="option"]'), "what the search found");
  await clickSelection('[role="option"]');
  await tab.click("issue.select.add_selected");
};
/** What the user adds, the section it goes to, how its dialog is opened, and how the dialog is filled in and sent. */
const ADDED: Record<string, { to: string; begin: () => Promise<void>; send: () => Promise<void> }> = {
  "a link": {
    to: LINKS,
    begin: () => begin("issue.add.link"),
    send: async () => {
      await fill("#url", "https://example.test/added");
      await submit("#url");
    },
  },
  "a relation": {
    to: RELATIONS,
    begin: () => begin("issue.add.relation", "issue.relation.blocking"),
    send: chooseFound,
  },
  "a work item there is, as its sub-work item": {
    to: SUB_ITEMS,
    begin: () => begin("issue.add.sub_issue", "common.add_existing"),
    send: chooseFound,
  },
  "a new sub-work item": {
    to: SUB_ITEMS,
    begin: () => begin("issue.add.sub_issue", "common.create_new"),
    send: async () => {
      await fill("#name", "Made here");
      await submit("#name");
    },
  },
};
/** In the intake a work item takes links, neither relations nor sub-work items. */
const CASES = [
  ...(["detail", "peek"] as const).flatMap((kind) => Object.keys(ADDED).map((what) => [kind, what] as const)),
  ["intake", "a link"] as const,
];

const PAGE = { [FILES]: true, [SUB_ITEMS]: true, [RELATIONS]: true, [LINKS]: true };
/** The sections each has, all open. */
const ALL = { detail: PAGE, peek: PAGE, intake: { [FILES]: true, [LINKS]: true } };

describe.each(CASES)("in the %s, %s", (kind, what) => {
  const { to, begin: ask, send } = ADDED[what]!;
  /** The dialog, asked for with every section open but the one the user has closed: what it adds to. */
  async function asked() {
    await open(kind);
    await press(to);
    const before = sections();
    expect(before).toEqual({ ...ALL[kind], [to]: false });
    await ask();
    return before;
  }

  it("opens its section once it is added, the others staying open, and leaves it open with the next", async () => {
    const added = async () => {
      await send();
      await waitForPickerDOM(() => !document.querySelector('[role="dialog"]'), "the dialog, closed");
      await settled();
    };
    await asked();
    await added();
    expect(sections()).toEqual(ALL[kind]);
    await ask();
    await added();
    expect(sections()).toEqual(ALL[kind]);
    expect(tab.nerve.calls.filter(({ method }) => method === "POST")).toHaveLength(2);
  });

  it("leaves the sections as they are, not added after all", async () => {
    const before = await asked();
    await act(async () =>
      document.activeElement!.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })
      )
    );
    await waitForPickerDOM(() => !document.querySelector('[role="dialog"]'), "the dialog, closed");
    await settled();
    expect(sections()).toEqual(before);
  });
});
