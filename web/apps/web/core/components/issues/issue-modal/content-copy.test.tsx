// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import React, { act } from "react";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { DraftCreate, DraftUpdate, DuplicateAssetRequest, IssueCreate } from "@nerve/api-client";
import { EIssuesStoreType } from "@nerve/types";
import { allNamed, button, click, type } from "@/lib/fake-dom";
import { StoreContext } from "@/hooks/store/store-context";
import { contentAssetOf } from "@/store/asset/fake-assets";
import { cycleRequests, rowOf } from "@/store/planning/fake-cycles";
import { moduleRequests, moduleRowOf } from "@/store/planning/fake-modules";
import { cycleOf, moduleOf } from "@/store/project/fake-projects";
import { json, problem, type Call } from "@/lib/auth/fake-nerve";
import { toasts } from "@/lib/fake-toast";
import { contentImageIDs } from "@/hooks/editor/verify-images";
import { editor } from "../fake-body-images";
import { DraftRow } from "../workspace-draft/fake-draft-row";
import { CreateUpdateIssueModalBase } from "./base";
import type { IssuesModalProps } from "./modal";
import type { IssueModalMode } from "./mode";
import { draftFilesTab } from "./fake-draft-files";

type Tab = Awaited<ReturnType<typeof draftFilesTab>>;
const m = vi.hoisted(() => ({ projects: [] as string[], tab: undefined as unknown }));
vi.mock("@/components/editor/rich-text/editor", () => import("@/components/editor/rich-text/editor-implementation"));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n-values"));
vi.mock("react-router", () => ({ useParams: () => ({ workspaceSlug: "ws" }) }));
vi.mock("@/hooks/use-issue-layout-store", () => ({ useIssueStoreType: () => EIssuesStoreType.PROJECT }));
vi.mock("@/hooks/use-issues-actions", () => ({
  useIssuesActions: () => ({
    createIssueAsGiven: (project: string, body: IssueCreate) =>
      (m.tab as Tab).app.issue.projectIssues.createIssue("ws", project, body),
  }),
}));
vi.mock("@/components/issues/issue-modal/use-issue-modal", () => ({
  useIssueModal: () => ({ allowedProjectIds: m.projects }),
}));
vi.mock("@/hooks/store/use-app-theme", () => ({ useAppTheme: () => ({ sidebarCollapsed: false }) }));
vi.mock("@/components/issues/create-issue-toast-action-items", () => ({ CreateIssueToastActionItems: () => null }));
vi.mock("./components/default-properties", () => ({ IssueDefaultProperties: () => null }));
vi.mock("./components/parent-tag", () => ({ IssueParentTag: () => null }));
vi.mock("../workspace-draft/draft-issue-properties", () => ({ DraftIssueProperties: () => null }));
vi.mock("../workspace-draft/quick-action", () => ({
  WorkspaceDraftIssueQuickActions: ({ MENU_ITEMS }: { MENU_ITEMS: { key: string; action: () => void }[] }) => (
    <div>
      {MENU_ITEMS.map((item) => (
        <button key={item.key} type="button" onClick={item.action}>
          {item.key}
        </button>
      ))}
    </div>
  ),
}));
vi.mock("./modal", () => ({
  CreateUpdateIssueModal: (props: IssuesModalProps) =>
    props.isOpen ? <CreateUpdateIssueModalBase {...props} /> : null,
}));
vi.mock("@/components/dropdowns/project/dropdown", () => ({ ProjectDropdown: () => null }));
vi.mock("@nerve/ui", async (original) => ({
  ...(await original<typeof import("@nerve/ui")>()),
  ModalTitle: ({ children }: React.PropsWithChildren) => <h3>{children}</h3>,
  ModalCore: ({ children, isOpen }: React.PropsWithChildren<{ isOpen: boolean }>) =>
    isOpen ? <div role="dialog">{children}</div> : null,
}));

let tab: Tab;
beforeEach(async () => {
  vi.useFakeTimers();
  const unlaidOut = document.createElement("div");
  // oxlint-disable-next-line no-extend-native -- declares what the test environment lacks; tests only
  Object.defineProperties(Range.prototype, {
    getClientRects: { configurable: true, value: () => unlaidOut.getClientRects() },
    getBoundingClientRect: { configurable: true, value: () => unlaidOut.getBoundingClientRect() },
  });
  tab = await draftFilesTab();
  m.tab = tab;
  m.projects = [tab.project.id];
});
afterEach(async () => {
  await tab.dispose();
});
const s1 = "44444444-4444-4444-8444-000000000001";
const s2 = "44444444-4444-4444-8444-000000000002";
const image = (id: string) => `<image-component src="${id}"></image-component>`;
const body = `<p>First</p>${image(s1)}<p>Second</p>${image(s2)}`;
const creates = () => tab.calls("POST", "/api/v0/workspaces/ws/drafts");
const duplicates = () => tab.calls("POST", /\/duplicate$/);
const publishes = () => tab.calls("POST", /\/drafts\/[^/]+\/publish$/);
const text = () => document.body.textContent ?? "";
/** The ordinary copy as the work item quick action opens it. */
async function copyIssue(html = body) {
  for (const id of [s1, s2]) tab.assets.set(id, contentAssetOf(id, tab.hosts.issue, "description"));
  await tab.render({
    kind: "copy",
    readsDescription: false,
    isOpen: true,
    data: { name: "Copy", project_id: tab.project.id, description_html: html },
    sourceIssueId: tab.issue.id,
    storeType: EIssuesStoreType.PROJECT,
    onClose: tab.close,
  });
  await tab.waitFor(() => !!editor(), "copy editor");
}
/** The draft row's own copy action. */
async function copyDraft() {
  const source = await tab.seed({ project_id: tab.project.id, payload: { name: "Source", description_html: body } }, [
    s1,
    s2,
  ]);
  await act(async () =>
    tab.renderer.render(
      <StoreContext.Provider value={tab.app}>
        <DraftRow draftId={source.id} />
      </StoreContext.Provider>
    )
  );
  await click(allNamed("button", "make-a-copy")[0]);
  await tab.waitFor(() => !!editor(), "draft copy editor");
  return source;
}
/** The one target the copy created, and the server copies of the two images in document order. */
function created() {
  const target = (duplicates()[0]!.body as { scope: { id: string } }).scope.id;
  const copies = [...tab.assets.values()].filter((asset) => asset.scope.kind === "draft" && asset.scope.id === target);
  return { target, copies: copies.map((asset) => asset.id) };
}
function expectMapped(html: string, copies: string[]) {
  expect(html).not.toContain(s1);
  expect(html).not.toContain(s2);
  expect(html.indexOf(copies[0]!)).toBeGreaterThan(html.indexOf("First"));
  expect(html.indexOf(copies[1]!)).toBeGreaterThan(html.indexOf("Second"));
}

it("an ordinary copy with images makes one target draft, copies the images in order and publishes it once as an Issue", async () => {
  await copyIssue();
  await tab.submit();
  await tab.waitFor(() => tab.issues.length === 1, "published copy");
  expect(creates()).toHaveLength(1);
  // The target never references the source images; only its own server copies.
  expect((creates()[0]!.body as DraftCreate).payload.description_html).toBe("<p>First</p><p>Second</p>");
  expect(duplicates().map((call) => call.path)).toEqual([
    `/api/v0/assets/${s1}/duplicate`,
    `/api/v0/assets/${s2}/duplicate`,
  ]);
  const { target, copies } = created();
  expect(duplicates()[0]!.body).toEqual({ purpose: "DRAFT_ISSUE_DESCRIPTION", scope: { kind: "draft", id: target } });
  const saves = tab.calls("PATCH", `/api/v0/drafts/${target}`);
  expect(saves).toHaveLength(1);
  expectMapped((saves[0]!.body as DraftUpdate).payload!.description_html!, copies);
  expect(publishes().map((call) => call.path)).toEqual([`/api/v0/drafts/${target}/publish`]);
  expect(tab.calls("POST", /\/projects\/[^/]+\/issues$/)).toEqual([]);
  expect(tab.app.issue.issues.getIssueById(tab.issues[0]!.id)).toMatchObject({ sequence_id: expect.any(Number) });
  await tab.waitFor(() => tab.close.mock.calls.length === 1, "closed after the Issue");
});

// P7a spec 2.7, R15: the copy's form starts with its source's cycle and modules that it may join, which go into the
// target draft with the rest of the form and into the work item nerve publishes of it.
it("an ordinary copy with images carries the cycle and modules its form starts with into the target draft, which nerve publishes in them", async () => {
  const now = cycleOf(tab.project, "Now", { status: "current" });
  const core = moduleOf(tab.project, "Core");
  const gone = moduleOf(tab.project, "Gone", { status: "completed", archived_at: "2026-12-01T09:00:00Z" });
  const respond = tab.nerve.respond;
  tab.nerve.respond = (call) => {
    const listed = call.method === "GET" && call.query.archived !== "true";
    if (listed && call.path === cycleRequests.list(tab.project)) call.answer(json(200, { data: [rowOf(now)] }));
    else if (listed && call.path === moduleRequests.list(tab.project))
      call.answer(json(200, { data: [moduleRowOf(core)] }));
    else respond?.(call);
  };
  for (const id of [s1, s2]) tab.assets.set(id, contentAssetOf(id, tab.hosts.issue, "description"));
  // the copy as the quick action opens it, with its source's cycle and modules; an SWR cache of its own, for this
  // file's earlier forms read the same lists in the same session
  await act(async () =>
    tab.renderer.render(
      <StoreContext.Provider value={tab.app}>
        <SWRConfig value={{ provider: () => new Map() }}>
          <CreateUpdateIssueModalBase
            kind="copy"
            readsDescription={false}
            isOpen
            data={{
              name: "Copy",
              project_id: tab.project.id,
              description_html: body,
              cycle_id: now.id,
              module_ids: [core.id, gone.id],
            }}
            sourceIssueId={tab.issue.id}
            storeType={EIssuesStoreType.PROJECT}
            onClose={tab.close}
          />
        </SWRConfig>
      </StoreContext.Provider>
    )
  );
  await tab.waitFor(() => !!editor(), "copy editor");
  const lists = [cycleRequests.list(tab.project), moduleRequests.list(tab.project)];
  await tab.waitFor(() => lists.every((path) => tab.calls("GET", path).length === 1), "the project's two lists");
  await act(async () => vi.advanceTimersByTimeAsync(20));
  await tab.submit();
  await tab.waitFor(() => tab.issues.length === 1, "published copy");
  expect((creates()[0]!.body as DraftCreate).payload).toMatchObject({ cycle_id: now.id, module_ids: [core.id] });
  expect(publishes()).toHaveLength(1);
  expect(tab.issues[0]).toMatchObject({ cycle_id: now.id, module_ids: [core.id] });
  expect(tab.calls("POST", /\/projects\/[^/]+\/issues$/)).toEqual([]);
});

it("the draft row's copy with images ends as a Draft after one target, ordered copies and one save", async () => {
  const source = await copyDraft();
  await tab.submit();
  await tab.waitFor(() => tab.calls("PATCH", /\/api\/v0\/drafts\//).length === 1, "saved draft copy");
  const { target, copies } = created();
  expect(target).not.toBe(source.id);
  expect(creates()).toHaveLength(1);
  expectMapped(tab.drafts().find((row) => row.id === target)!.payload.description_html!, copies);
  expect(tab.drafts().find((row) => row.id === source.id)!.payload.description_html).toBe(body);
  expect(publishes()).toEqual([]);
  expect(tab.issues).toEqual([]);
});

it.each(["retry", "close"] as const)(
  "a refused image copy keeps the same target and finished copies (%s)",
  async (next) => {
    let refused = false;
    const duplicate = tab.control.duplicate;
    tab.control.duplicate = (call, source) => {
      if (source.id !== s2 || refused) return duplicate(call, source);
      refused = true;
      call.answer(problem(503, "server_busy"));
    };
    await copyIssue();
    await tab.submit();
    await tab.waitFor(() => duplicates().length === 2, "refused copy");
    await act(async () => vi.advanceTimersByTimeAsync(100));
    expect(text()).toContain("content_files.copy.kept");
    expect(document.querySelector('a[href="/ws/drafts"]')).not.toBeNull();
    expect(tab.calls("PATCH", /\/api\/v0\/drafts\//)).toEqual([]);
    if (next === "close") {
      await click("discard");
      expect(tab.close).toHaveBeenCalledTimes(1);
      expect(toasts.map((toast) => toast.message)).toContain("content_files.copy.kept_closed");
      expect(creates()).toHaveLength(1);
      return;
    }
    await tab.submit();
    await tab.waitFor(() => tab.issues.length === 1, "published after the retry");
    expect(creates()).toHaveLength(1);
    expect(duplicates().map((call) => call.path)).toEqual([
      `/api/v0/assets/${s1}/duplicate`,
      `/api/v0/assets/${s2}/duplicate`,
      `/api/v0/assets/${s2}/duplicate`,
    ]);
    expect(publishes()).toHaveLength(1);
  }
);

// No retry would find a file that is gone, or that is not the person's to read: the rest is saved, and he is told.
it.each([
  { copied: "a work item", status: 404, code: "asset.not_found" },
  { copied: "a work item", status: 409, code: "asset.object_missing" },
  { copied: "a draft", status: 404, code: "asset.not_found" },
  { copied: "a draft", status: 409, code: "asset.object_missing" },
])("a copy of $copied is made without an image whose file is gone ($code), and says which", async (row) => {
  const { duplicate } = tab.control;
  tab.control.duplicate = (call, source) =>
    source.id === s1 ? call.answer(problem(row.status, row.code)) : duplicate(call, source);
  const source = row.copied === "a draft" ? await copyDraft() : (await copyIssue(), undefined);
  await tab.submit();
  await tab.waitFor(() => toasts.length === 1, "said");

  expect(toasts.map(({ type: kind, message }) => [kind, message])).toEqual([
    ["warning", "content_files.copy.saved_without_images 1 1 2"],
  ]);
  const made = source ? tab.drafts().find((draft) => draft.id !== source.id)!.payload : tab.issues[0]!;
  expect(made.description_html).toMatch(/^<p>First<\/p><p>Second<\/p><image-component [^>]*><\/image-component>$/);
  expect(contentImageIDs(made.description_html!).ids).toEqual(created().copies);
  expect([creates().length, duplicates().length, publishes().length]).toEqual([1, 2, source ? 0 : 1]);
  expect(text()).not.toContain("content_files.copy.kept");
});

// Its images' files went with the draft.
it.each([
  { gone: "all of its images", kept: [], left: "<p>First</p><p>Second</p>", places: "1 and 2" },
  { gone: "one of its images", kept: [s1], left: undefined, places: "2" },
])("the form of a draft deleted elsewhere is saved as a new one without $gone, and says which", async (row) => {
  const draft = await tab.seed({ payload: { name: "Source", description_html: body } }, [s1, s2]);
  await tab.openDraft(draft.id);
  await tab.waitFor(() => !!editor(), "draft editor");
  tab.deleteElsewhere(draft.id, row.kept);
  await type(document.querySelector('input[name="name"]'), "Typed since");
  await tab.submit();
  await tab.waitFor(() => text().includes("content_files.draft.gone"), "gone draft");
  await tab.submit();
  await tab.waitFor(() => tab.close.mock.calls.length === 1, "saved as a new draft");

  expect(tab.drafts()).toHaveLength(1);
  const { name, description_html: html } = tab.drafts()[0]!.payload;
  expect(name).toBe("Typed since");
  if (row.left) expect(html).toBe(row.left);
  else expect(contentImageIDs(html!).ids).toEqual(created().copies);
  expect(duplicates()).toHaveLength(2);
  // how many, which, of how many
  const said = `content_files.copy.saved_without_images ${2 - row.kept.length} ${row.places} 2`;
  expect(toasts.map(({ type: kind, message }) => [kind, message])).toEqual([["warning", said]]);
});

it("the form of a draft deleted elsewhere keeps its new draft when an image's copy fails otherwise, and goes on with it", async () => {
  const draft = await tab.seed({ payload: { name: "Source", description_html: body } }, [s1, s2]);
  await tab.openDraft(draft.id);
  await tab.waitFor(() => !!editor(), "draft editor");
  tab.deleteElsewhere(draft.id, [s1, s2]);
  await type(document.querySelector('input[name="name"]'), "Typed since");
  await tab.submit();
  await tab.waitFor(() => text().includes("content_files.draft.gone"), "gone draft");
  const { duplicate } = tab.control;
  tab.control.duplicate = (call) => call.answer(problem(503, "server_busy"));
  await tab.submit();
  await tab.waitFor(() => text().includes("content_files.copy.kept"), "kept draft");
  // what is said of the form is true: it is in a draft by now
  expect(text()).not.toContain("content_files.draft.gone");
  tab.control.duplicate = duplicate;
  await tab.submit();
  await tab.waitFor(() => tab.close.mock.calls.length === 1, "saved as a new draft");
  expect(creates()).toHaveLength(1);
  expect(contentImageIDs(tab.drafts()[0]!.payload.description_html!).ids).toHaveLength(2);
  expect(toasts.at(-1)!.message).toBe("draft_created");
});

it("an unconfirmed draft creation is checked against the drafts before the user allows another attempt", async () => {
  let lost = true;
  const create = tab.control.create;
  tab.control.create = (call) => {
    if (!lost) return create(call);
    lost = false;
    call.fail();
  };
  await copyIssue();
  await tab.submit();
  await tab.waitFor(() => text().includes("content_files.copy.unknown_create"), "unconfirmed creation");
  await tab.submit();
  await act(async () => vi.advanceTimersByTimeAsync(100));
  expect(creates()).toHaveLength(1);
  const reads = tab.calls("GET", "/api/v0/workspaces/ws/drafts").length;
  const { hold } = tab.control;
  tab.control.hold = (call) => call.method === "GET" && call.path === "/api/v0/workspaces/ws/drafts";
  const verify = button("content_files.copy.verify");
  await act(async () => verify.click());
  // it takes no other press while the drafts are read, and is not disabled, which would cost it the focus
  expect([verify.disabled, verify.getAttribute("aria-disabled")]).toEqual([false, "true"]);
  await act(async () => verify.click());
  await tab.waitFor(() => tab.calls("GET", "/api/v0/workspaces/ws/drafts").length === reads + 1, "drafts read");
  tab.control.hold = hold;
  await act(async () => tab.held[0]!.answer(json(200, { data: [], total: 0, next_cursor: null })));
  await click("content_files.copy.allow_retry");
  await tab.submit();
  await tab.waitFor(() => tab.issues.length === 1, "published after the check");
  expect(creates()).toHaveLength(2);
  expect(duplicates()).toHaveLength(2);
});

it.each(["still a draft", "already published"] as const)(
  "an unconfirmed publish of the copy is checked before anything is sent again (%s)",
  async (outcome) => {
    let lost = true;
    const publish = tab.control.publish;
    tab.control.publish = (call, draft) => {
      if (!lost) return publish(call, draft);
      lost = false;
      if (outcome === "already published") publish({ ...call, answer: () => {} } as Call, draft);
      call.fail();
    };
    await copyIssue();
    await tab.submit();
    await tab.waitFor(() => text().includes("content_files.copy.unknown_publish"), "unconfirmed publish");
    await click("content_files.copy.verify");
    if (outcome === "already published") {
      await tab.waitFor(() => text().includes("content_files.copy.published"), "published elsewhere");
      expect(text()).not.toContain("content_files.copy.allow_retry");
      await tab.submit();
      await act(async () => vi.advanceTimersByTimeAsync(100));
      expect(publishes()).toHaveLength(1);
      expect(tab.issues).toHaveLength(1);
      return;
    }
    await tab.waitFor(() => text().includes("content_files.copy.allow_retry"), "still a draft");
    await click("content_files.copy.allow_retry");
    await tab.submit();
    await tab.waitFor(() => tab.issues.length === 1, "published after the check");
    expect(creates()).toHaveLength(1);
    expect(duplicates()).toHaveLength(2);
    expect(publishes()).toHaveLength(2);
  }
);

it.each(["unchecked", "already published"] as const)(
  "closing after an unconfirmed publish says where the copy may be instead of claiming the draft is kept (%s)",
  async (state) => {
    let lost = true;
    const publish = tab.control.publish;
    tab.control.publish = (call, draft) => {
      if (!lost) return publish(call, draft);
      lost = false;
      publish({ ...call, answer: () => {} } as Call, draft);
      call.fail();
    };
    await copyIssue();
    await tab.submit();
    await tab.waitFor(() => text().includes("content_files.copy.unknown_publish"), "unconfirmed publish");
    if (state === "already published") {
      await click("content_files.copy.verify");
      await tab.waitFor(() => text().includes("content_files.copy.published"), "published elsewhere");
    }
    await click("discard");
    expect(tab.close).toHaveBeenCalledTimes(1);
    const messages = toasts.map((toast) => toast.message);
    expect(messages).not.toContain("content_files.copy.kept_closed");
    expect(messages).toContain(
      state === "unchecked" ? "content_files.copy.unknown_publish" : "content_files.copy.published"
    );
  }
);

// Refused, the copy says where its draft is kept: the user may go on there, and then come back to the form.
it.each(["draft.keep_mine", "copy.use_draft"] as const)(
  "a copy whose draft was changed among the drafts since is not saved over that until the user says so (%s)",
  async (answer) => {
    let refused = false;
    const publish = tab.control.publish;
    tab.control.publish = (call, draft) => {
      if (refused) return publish(call, draft);
      refused = true;
      call.answer(problem(409, "project.archived"));
    };
    await copyIssue();
    await tab.submit();
    await tab.waitFor(() => text().includes("content_files.copy.kept"), "refused publish");
    const { target } = created();
    const kept = () => tab.drafts().find((row) => row.id === target)!;
    await act(async () => vi.advanceTimersByTimeAsync(100));
    const elsewhere = { payload: { ...kept().payload, name: "Renamed elsewhere", priority: "high" } };
    tab.control.update({ body: elsewhere, answer: () => {} } as unknown as Call, kept());
    await tab.submit();
    await tab.waitFor(() => text().includes("content_files.copy.conflict"), "the conflict");
    expect(kept().payload).toEqual(elsewhere.payload);
    expect(publishes()).toHaveLength(1);
    await click(`content_files.${answer}`);
    if (answer === "copy.use_draft") {
      expect(tab.close).toHaveBeenCalledTimes(1);
      expect(toasts.map((toast) => toast.message)).toContain("content_files.copy.kept_closed");
      expect(kept().payload).toEqual(elsewhere.payload);
      return;
    }
    await tab.submit();
    await tab.waitFor(() => tab.issues.length === 1, "published once kept");
    expect(tab.issues[0]!.name).toBe("Copy");
    expect(creates()).toHaveLength(1);
  }
);

it("a copy without images keeps the direct work item creation and makes no draft", async () => {
  await copyIssue("<p>Only text</p>");
  await tab.submit();
  await tab.waitFor(() => tab.calls("POST", /\/projects\/[^/]+\/issues$/).length === 1, "direct creation");
  expect(creates()).toEqual([]);
  expect(duplicates()).toEqual([]);
});

/** Turns Create more on, with which the form stays open for the next one. */
const createMore = () => click(document.querySelector<HTMLElement>('[role="switch"][aria-label="create_more"]'));
/** What a reader sees of a description: its text, and which images it refers to. */
const seenIn = (html: string) => ({
  text: new DOMParser().parseFromString(html, "text/html").body.textContent,
  images: contentImageIDs(html).ids,
});
/** The description's editor itself, as TipTap leaves it on its element: its document is what it shows. */
const tiptap = () =>
  (editor() as HTMLElement & { editor: { getHTML(): string; commands: { insertContent(text: string): boolean } } })
    .editor;
const shown = () => seenIn(tiptap().getHTML());
/** Sends the form, whose next one is there once count forms have been said to be created. */
async function sendNumber(count: number) {
  await tab.submit();
  await tab.waitFor(() => toasts.length === count, `form ${count}`);
  await act(async () => vi.advanceTimersByTimeAsync(50));
}

// The next form starts with what the form was opened with, its description as its other fields: what it shows it sends.
it.each([
  { form: "a work item's copy", draft: false, html: "<p>Only text</p>", next: "Only text" },
  { form: "a new work item's form", draft: false, html: undefined, next: "" },
  { form: "a draft's copy", draft: true, html: "<p>Only text</p>", next: "Only text" },
  { form: "a new draft's form", draft: true, html: undefined, next: "" },
])(
  "with Create more on, $form shows and sends, each time after the first, the description it was opened with",
  async ({ draft, html, next }) => {
    const payload = { name: "Again", description_html: html };
    const page = { data: { ...payload, project_id: tab.project.id }, storeType: EIssuesStoreType.PROJECT };
    const mode: IssueModalMode = draft
      ? html
        ? { kind: "draft-copy", seed: payload, projectId: tab.project.id }
        : { kind: "draft-create" }
      : html
        ? { kind: "copy", sourceIssueId: tab.issue.id, readsDescription: false, ...page }
        : { kind: "create", ...page };
    await tab.render({ ...mode, isOpen: true, onClose: tab.close });
    await tab.waitFor(() => !!editor(), "the form");
    await createMore();
    const sent = () =>
      draft
        ? creates().map((call) => (call.body as DraftCreate).payload.description_html ?? "")
        : tab.calls("POST", /\/projects\/[^/]+\/issues$/).map((call) => (call.body as IssueCreate).description_html!);
    await act(async () => void tiptap().commands.insertContent("Typed "));
    await sendNumber(1);
    expect(seenIn(sent()[0]!).text).toContain("Typed");
    expect(shown().text).toBe(next);
    await sendNumber(2);
    expect(shown().text).toBe(next);
    await sendNumber(3);
    expect(
      sent()
        .slice(1)
        .map((description) => seenIn(description).text)
    ).toEqual([next, next]);
  }
);

it.each(["work item", "draft"] as const)(
  "with Create more on, the next copy of a %s shows the images it copies, and gets copies of its own",
  async (kind) => {
    await (kind === "draft" ? copyDraft() : copyIssue());
    await createMore();
    await sendNumber(1);
    expect(shown()).toEqual({ text: "FirstSecond", images: [s1, s2] });
    await sendNumber(2);
    // the source's again, each into the draft made for that copy: never the first copy's, nor into its draft
    expect(duplicates().map((call) => call.path)).toEqual(
      [s1, s2, s1, s2].map((source) => `/api/v0/assets/${source}/duplicate`)
    );
    const targets = duplicates().map((call) => (call.body as DuplicateAssetRequest).scope.id!);
    expect(targets[2]).not.toBe(targets[0]);
    const saves = tab.calls("PATCH", /\/api\/v0\/drafts\/[^/]+$/);
    expect(saves.map((call) => call.path)).toEqual(
      [targets[0], targets[2]].map((target) => `/api/v0/drafts/${target}`)
    );
    const images = saves.flatMap((call) => seenIn((call.body as DraftUpdate).payload!.description_html!).images);
    expect(images.map((copy) => tab.assets.get(copy)?.scope.id)).toEqual(targets);
    expect(new Set(images).size).toBe(4);
  }
);
