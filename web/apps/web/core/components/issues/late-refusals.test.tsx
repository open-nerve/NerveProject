// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// A change of a work item goes on once what it was made in is gone: its page left, its peek or its dialog closed, or
// its row scrolled away. When nerve refuses it after all, nothing is left there to say so: a toast names the work item,
// once. While that is shown, it says so itself, as ever, unless it would leave open which work item is meant. The
// commands, the stores and HTTP are real; a text is its key, then the values it was given. The title, the description
// and a comment: leaving-refused.test.tsx.
import { act, type ComponentType } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { IssueChange } from "@nerve/types";
import RenderIfVisible from "@/components/core/render-if-visible-HOC";
import { json, problem, type Call } from "@/lib/auth/fake-nerve";
import { heldChange } from "@/lib/auth/fake-tab";
import { until } from "@/lib/auth/fake-time";
import { toasts } from "@/lib/fake-toast";
import { StoreContext } from "@/lib/store-context";
import { deletedIssue, issueCommentOf, issueDetailOf, issueLinkOf, issueStoreTab } from "@/store/issue/fake-issues";
import { labelOf, loadProjects } from "@/store/project/fake-projects";
import type { RootStore } from "@/store/root.store";
import type { TPowerKContext } from "../power-k/core/types";
import { useWorkItemCommandContext } from "../power-k/ui/pages/context-based/work-item/context";
import { useWorkItemSubscriptionCommand } from "../power-k/ui/pages/context-based/work-item/subscription-command";
import { useWorkItemWrites } from "../power-k/ui/pages/context-based/work-item/writes";
import { ArchiveIssueModal } from "./archive-issue-modal";
import { DeleteIssueModal } from "./delete-issue-modal";
import { IssueDetailHost } from "./detail-host";
import { useWorkItemCommentOperations } from "./issue-detail/issue-activity/helper";
import { IssueSubscriptionButton } from "./issue-detail/subscription-button";
import { useIssueOperations } from "./issue-detail/use-issue-operations";
import { useLinkOperations } from "./issue-detail-widgets/links/helper";
import { useRelationOperations } from "./issue-detail-widgets/relations/helper";
import { useSubIssueOperations } from "./issue-detail-widgets/sub-issues/helper";
import { useDetailScope } from "./issue-detail-widgets/use-detail-scope";
import { IssueListCommandHost, useRemovalFromViewRequest } from "./issue-layouts/command-host";
import { IssueProperties } from "./issue-layouts/properties/all-properties";
import { IssueColumn } from "./issue-layouts/spreadsheet/issue-column";
import { useUpdateCommand } from "./issue-modal/update-command";
import { RelationIssueListItem } from "./relations/issue-list-item";

const session = vi.hoisted(() => ({ state: { loginId: "one" } }));
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: session, publicClient: {} }));
vi.mock("@/lib/store-context", async () => ({
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n-values"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));

let tab: Awaited<ReturnType<typeof issueStoreTab>>;
let host: HTMLDivElement;
let renderer: ReturnType<typeof createRoot>;
/** Makes the change of what is drawn, as its control does. */
let change: () => unknown;

const X = { ...issueDetailOf("x"), sequence_id: 1 };
const CHILD = { ...issueDetailOf("child"), sequence_id: 2, parent_id: "x" };
const RELATED = { ...issueDetailOf("related"), sequence_id: 3 };
const HIGH = { priority: "high" } as const;
const noop = () => {};
const press = (label: string) =>
  [...document.querySelectorAll<HTMLElement>('button,[role="menuitem"]')]
    .find(({ textContent }) => textContent === label)!
    .click();

const pass = (ms = 50) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const updateRow = (project: string | null, id: string, body: IssueChange) =>
  tab.app.issue.projectIssues.updateIssue("ws", project!, id, body);
/** Picks the project's one label for the work item, in the picker of its row. */
async function pickLabel() {
  document.querySelector<HTMLElement>('button[aria-label^="common.labels"]')!.click();
  await vi.advanceTimersByTimeAsync(50);
  document
    .querySelector('[role="option"]')!
    .dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }));
}
function RowLabels() {
  change = pickLabel;
  return (
    <IssueProperties
      issue={X}
      displayProperties={{ labels: true }}
      isReadOnly={false}
      className=""
      activeLayout="list"
      updateIssue={updateRow}
    />
  );
}
function CellLabels() {
  change = pickLabel;
  return (
    <table>
      <tbody>
        <tr>
          <IssueColumn
            issueDetail={X}
            displayProperties={{ labels: true }}
            property="labels"
            disableUserActions={false}
            updateIssue={updateRow}
          />
        </tr>
      </tbody>
    </table>
  );
}
function Details() {
  const { update } = useIssueOperations("ws", "A", "x");
  change = () => update("ws", "A", "x", HIGH);
  return null;
}
function Row() {
  const removeFromView = useRemovalFromViewRequest()!;
  const removed = () => tab.app.issue.projectIssues.updateIssue("ws", "A", "x", { cycle_id: null });
  change = () => removeFromView(X, removed, "removed");
  return null;
}
const RowOfList = () => (
  <IssueListCommandHost>
    <Row />
  </IssueListCommandHost>
);
function Links() {
  const { remove } = useLinkOperations("ws", "A", "x");
  change = () => remove("link");
  return null;
}
function SubItems() {
  const { updateSubIssue } = useSubIssueOperations("ws", "A", "x");
  change = () => updateSubIssue("ws", "A", "x", "child", HIGH);
  return null;
}
function Relations() {
  const { update } = useRelationOperations("ws", "x");
  change = () => update("ws", "A", "related", HIGH);
  return null;
}
function Relation() {
  change = async () => {
    document.querySelector<HTMLElement>('button[aria-haspopup="menu"]')!.click();
    await vi.advanceTimersByTimeAsync(50);
    press("common.actions.remove_relation");
  };
  return (
    <RelationIssueListItem
      workspaceSlug="ws"
      issueId="x"
      relationKey="relates_to"
      relationIssueId="related"
      disabled={false}
      openRowDialog={noop}
    />
  );
}
function Comments() {
  const { removeComment } = useWorkItemCommentOperations("ws", "A", "x");
  change = () => removeComment("comment");
  return null;
}
function CommentReactions() {
  const { addCommentReaction } = useWorkItemCommentOperations("ws", "A", "x");
  change = () => addCommentReaction("comment", "128077");
  return null;
}
function Palette() {
  const writes = useWorkItemWrites(useWorkItemCommandContext());
  change = () => writes.change(HIGH);
  return null;
}
function Subscription() {
  change = () => press("common.actions.subscribe");
  return <IssueSubscriptionButton workspaceSlug="ws" projectId="A" issueId="x" />;
}
function PaletteSubscription() {
  const command = useWorkItemSubscriptionCommand(useWorkItemCommandContext());
  change = () => command.type === "action" && command.action({} as TPowerKContext);
  return null;
}
function Archival() {
  change = () => press("common.archive");
  const archive = () => tab.app.issue.projectIssues.archiveIssue("ws", "A", "x");
  return <ArchiveIssueModal isOpen data={X} handleClose={noop} onSubmit={archive} />;
}
function Deletion() {
  change = () => press("delete");
  const remove = () => tab.app.issue.projectIssues.removeIssue("ws", "A", "x");
  return <DeleteIssueModal isOpen data={X} handleClose={noop} onSubmit={remove} />;
}
const draft = {} as Parameters<typeof useUpdateCommand>[0]["content"];
function EditDialog() {
  const update = useUpdateCommand({
    workspaceSlug: "ws",
    isDraft: false,
    data: X,
    formScope: useDetailScope("ws", "A", "x"),
    movesProject: () => false,
    content: draft,
    updateIssue: (project, id, body) => tab.app.issue.projectIssues.updateIssue("ws", project!, id, body),
    showActionItemsOnUpdate: false,
  });
  change = () => update({ project_id: "A", ...HIGH });
  return null;
}

const THERE = "where it was made";
const NUMBER = "by the work item's number";
/**
 * What is drawn, the number of the work item it changes, and how a refusal is told of while that is shown: by the
 * number where what is shown is not the work item's own, but a list's or another's details.
 */
const kinds: [string, ComponentType, number, typeof THERE | typeof NUMBER][] = [
  ["a property, from the details", Details, X.sequence_id, THERE],
  ["a label, from a row", RowLabels, X.sequence_id, THERE],
  ["a label, from a cell of the table", CellLabels, X.sequence_id, THERE],
  ["a row's removal from the page's cycle", RowOfList, X.sequence_id, NUMBER],
  ["a link's removal", Links, X.sequence_id, THERE],
  ["a sub-work item's property", SubItems, CHILD.sequence_id, NUMBER],
  ["a related work item's property", Relations, RELATED.sequence_id, NUMBER],
  ["a relation's removal", Relation, X.sequence_id, THERE],
  ["a comment's removal", Comments, X.sequence_id, THERE],
  ["a reaction to a comment", CommentReactions, X.sequence_id, THERE],
  ["a property, from the palette", Palette, X.sequence_id, THERE],
  ["a subscription, from the details", Subscription, X.sequence_id, THERE],
  ["a subscription, from the palette", PaletteSubscription, X.sequence_id, THERE],
  ["an archival", Archival, X.sequence_id, THERE],
  ["a deletion", Deletion, X.sequence_id, THERE],
  ["an edit in its dialog", EditDialog, X.sequence_id, THERE],
];

beforeEach(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  vi.spyOn(Element.prototype, "getAnimations").mockReturnValue([]);
  session.state = { loginId: "one" };
  toasts.length = 0;
  tab = await issueStoreTab();
  const { app, nerve, workspace, project } = tab;
  // who may delete another's work item
  await loadProjects(nerve, app.projectRoot.project, workspace, [{ ...project, member_role: 20 }]);
  for (const issue of [X, CHILD, RELATED]) app.issue.issues.acceptRead(issue, app.issue.captureRead());
  nerve.respond = (call) => {
    if (call.method !== "GET") return;
    // read again once a change of the user's subscription is over, whatever came of it
    if (call.path === "/api/v0/issues/x") return call.answer(json(200, X));
    const data = call.path.endsWith("/links")
      ? [issueLinkOf("link")]
      : call.path.endsWith("/relations")
        ? [{ id: "relation", relation_type: "relates_to", issue: RELATED, created_at: RELATED.created_at }]
        : call.path.endsWith("/comments")
          ? [issueCommentOf("comment")]
          : call.path.endsWith("/labels")
            ? [labelOf(project, "Bug", 1)]
            : [];
    call.answer(json(200, { data, next_cursor: null }));
  };
  const { link, relation, comment } = app.issue.issueDetail;
  await link.fetchLinks("ws", "A", "x");
  await relation.fetchRelations("ws", "A", "x");
  await comment.fetchComments("ws", "A", "x");
  host = document.createElement("div");
  document.body.append(host);
  renderer = createRoot(host);
});
afterEach(async () => {
  await act(async () => renderer.unmount());
  host.remove();
  tab.app.dispose();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
const render = (Drawn?: ComponentType) =>
  act(async () =>
    renderer.render(
      <StoreContext.Provider value={tab.app}>
        <MemoryRouter initialEntries={["/ws/A/A-1"]}>
          <Routes>
            <Route
              path="/:workspaceSlug/:projectId/:workItem"
              element={
                Drawn ? (
                  <IssueDetailHost workspaceSlug="ws" projectId="A" issueId="x">
                    <Drawn />
                  </IssueDetailHost>
                ) : (
                  <p>Elsewhere</p>
                )
              }
            />
          </Routes>
        </MemoryRouter>
      </StoreContext.Provider>
    )
  );
const written = () => tab.nerve.calls.filter(({ method }) => method !== "GET");
/** The change made in what Drawn draws, on its way to nerve. */
async function made(Drawn: ComponentType): Promise<Call> {
  await render(Drawn);
  await act(async () => void Promise.resolve(change()).catch(noop));
  await pass();
  await act(async () => until(() => written().length === 1, "the change"));
  return written()[0]!;
}
const refuse = async (call: Call, status = 403, code = "forbidden") => {
  await act(async () => call.answer(problem(status, code)));
  await pass();
};
/** What says so where the change was made. */
const saidThere = { type: "error", title: "toast.error", message: "errors.forbidden" };
/** What names the work item, once nothing is left that shows it. */
const late = (sequence: number, message = "errors.forbidden") => ({
  type: "error",
  title: `content_files.input.not_saved.change ${tab.project.identifier}-${sequence}`,
  message,
});

describe.each(kinds)("%s that nerve refuses", (_what, Drawn, sequence, how) => {
  it(`is told of once, ${how}, while what it was made in is shown`, async () => {
    await refuse(await made(Drawn));
    expect(toasts).toEqual([how === THERE ? saidThere : late(sequence)]);
  });
  it("is told of once by the number while that is shown, once the user signs out: they are on their way", async () => {
    const call = await made(Drawn);
    const signOut = heldChange<boolean>();
    void tab.app.user.signOut(() => signOut.sent);
    await refuse(call);
    expect(toasts).toEqual([late(sequence)]);
  });
  it("is told of once by the work item's number, once that is gone", async () => {
    const call = await made(Drawn);
    await render();
    expect(toasts).toEqual([]);
    await refuse(call);
    expect(toasts).toEqual([late(sequence)]);
  });
  it("is not spoken of once the user's permission has changed, though it is as it was by then", async () => {
    const call = await made(Drawn);
    await render();
    const { app, nerve, workspace, project } = tab;
    const { respond } = nerve;
    nerve.respond = undefined;
    await act(async () => loadProjects(nerve, app.projectRoot.project, workspace, []));
    await act(async () => loadProjects(nerve, app.projectRoot.project, workspace, [{ ...project, member_role: 20 }]));
    nerve.respond = respond;
    await refuse(call);
    expect(toasts).toEqual([]);
  });
  it("is not spoken of in another session", async () => {
    const call = await made(Drawn);
    await render();
    session.state = { loginId: "another's" };
    await refuse(call);
    expect(toasts).toEqual([]);
  });
  it("is not spoken of once its session has ended", async () => {
    const call = await made(Drawn);
    await render();
    await act(async () => tab.app.dispose());
    await refuse(call);
    expect(toasts).toEqual([]);
  });
});

describe.each(kinds)("%s that brings no answer", (_what, Drawn, sequence, how) => {
  it.each(["shown", "gone"])("is not said to be unsaved, what it was made in %s: nobody knows", async (still) => {
    const call = await made(Drawn);
    if (still === "gone") await render();
    // the work item read again gives none either
    tab.nerve.respond = undefined;
    await act(async () => call.answer(problem(503, "outcome_unknown")));
    await pass();
    await act(async () => {
      for (const read of tab.nerve.calls.filter(({ method }) => method === "GET")) read.fail();
    });
    await pass();
    const named = `content_files.input.not_known.change ${tab.project.identifier}-${sequence}`;
    const title = still === "shown" && how === THERE ? "toast.error" : named;
    expect(toasts).toEqual([{ type: "error", title, message: "errors.outcome_unknown" }]);
  });
});

it("a label picked in a row, whose picker is closed by the time nerve refuses it, is told of once by the row", async () => {
  const call = await made(RowLabels);
  await act(async () =>
    document
      .querySelector('[role="combobox"]')!
      .dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }))
  );
  await pass();
  expect(document.querySelector('[role="listbox"]')).toBeNull();
  await refuse(call);
  expect(toasts).toEqual([saidThere]);
});

const ListRow = () => (
  <RenderIfVisible>
    <Details />
    <p id="row">Row</p>
  </RenderIfVisible>
);
describe("a change made in a row of a list", () => {
  /** What the list's rows are told as the user scrolls: whether the row is within a screen of what he sees. */
  let scrolled: (near: boolean) => Promise<void>;
  beforeEach(() =>
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(tell: (entries: { isIntersecting: boolean }[]) => void) {
          scrolled = (isIntersecting) => act(async () => tell([{ isIntersecting }]));
        }
        observe() {}
        unobserve() {}
      }
    )
  );
  /** The user makes the change in the row, and scrolls it away before nerve has answered. */
  async function scrolledAway() {
    await render(ListRow);
    await scrolled(true);
    await act(async () => void Promise.resolve(change()).catch(noop));
    await act(async () => until(() => written().length === 1, "the change"));
    await scrolled(false);
    expect(document.querySelector("#row"), "a row scrolled away is drawn no more").toBeNull();
    return written()[0]!;
  }
  it("is told of once by the work item's number, once the row is scrolled away", async () => {
    await refuse(await scrolledAway());
    expect(toasts).toEqual([late(X.sequence_id)]);
  });
  it("is told of by its number though the row is back by then: the row drawn since knows nothing of it", async () => {
    const call = await scrolledAway();
    await scrolled(true);
    expect(document.querySelector("#row")).not.toBeNull();
    await refuse(call);
    expect(toasts).toEqual([late(X.sequence_id)]);
  });
});

describe("a change refused once what it was made in is gone", () => {
  it.each<[string, () => Promise<unknown>]>([
    [
      "is deleted by then",
      async () => {
        const { issues, permissionReads } = tab.app.issue;
        issues.confirmChange(
          { id: "child", beforeSnapshot: { kind: "unknown" }, after: null },
          permissionReads.capture()
        );
      },
    ],
    ["went with its parent by then", () => deletedIssue(tab, "x")],
  ])("is not spoken of when its work item %s", async (_how, gone) => {
    const call = await made(SubItems);
    await render();
    await act(async () => void (await gone()));
    await refuse(call, 404, "issue.not_found");
    expect(toasts).toEqual([]);
  });
  it("is told of though the work item waits to be read again", async () => {
    const call = await made(Details);
    await render();
    tab.nerve.respond = (read) => read.method === "GET" && read.answer(problem(500, "internal_error"));
    await act(async () => void tab.app.issue.issues.refreshAuthoritative("x").catch(noop));
    await pass();
    expect(tab.app.issue.issues.getIssueById("x")).toBeUndefined();
    await refuse(call, 503, "server_busy");
    expect(toasts).toEqual([late(X.sequence_id, "errors.server_busy")]);
  });
  it("is told of for each change by itself", async () => {
    const first = await made(Details);
    await act(async () => void Promise.resolve(change()).catch(noop));
    await render();
    await refuse(first);
    await act(async () => until(() => written().length === 2, "the next in its turn"));
    await refuse(written()[1]!, 503, "server_busy");
    expect(toasts).toEqual([late(X.sequence_id), late(X.sequence_id, "errors.server_busy")]);
  });
});
