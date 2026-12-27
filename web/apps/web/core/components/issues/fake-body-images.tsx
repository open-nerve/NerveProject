/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { updatedBy } from "@/store/issue/fake-issues";
import { act, useState, type ReactNode } from "react";
import { observer } from "mobx-react";
import { MemoryRouter } from "react-router";
import { SWRConfig } from "swr";
import { expect, vi } from "vitest";
import type {
  Asset,
  IssueComment,
  IssueCommentCreate,
  IssueCommentUpdate,
  IssueDetail,
  IssueUpdate,
  NewAsset,
} from "@nerve/api-client";
import type { EditorImages } from "@nerve/editor";
import { CommentCreate } from "@/components/comments/comment-create";
import { CommentCardDisplay } from "@/components/comments/card/display";
import { useWorkItemCommentOperations } from "./issue-detail/issue-activity/helper";
import { IssueDetailHost } from "./detail-host";
import { DescriptionVersionsModal } from "@/components/core/description-versions/modal";
import { useIssueImages } from "@/hooks/editor/use-issue-images";
import { StoreContext } from "@/hooks/store/store-context";
import { contentAssetTab } from "@/store/asset/fake-assets";
import { pickerDOM, waitForPickerDOM } from "@/components/assets/fake-image-picker";
import { json, problem, type Call } from "@/lib/auth/fake-nerve";
import { loadProjects } from "@/store/project/fake-projects";
import { IntakeContentRoot } from "@/components/intake/content/root";
import type { IntakeSelectionPort } from "@/components/intake/content/selection-port";
import { IssueDetailRoot } from "./issue-detail/root";
import { IssuePeekOverview } from "./peek-overview/root";
/**
 * A body as nerve writes it down (Sanitizer.Clean, server/internal/modules/issue/adapter/content/sanitize.go): the
 * same content, but quotes in text escaped, a no-break space bare, and a style without its last semicolon.
 */
const asNerveWrites = (html: string) =>
  html
    .replace(/>[^<]+/g, (text) => text.replaceAll("'", "&#39;").replaceAll('"', "&#34;").replaceAll("&nbsp;", "\u00a0"))
    .replace(/(style="[^"]*);"/g, '$1"');
/** A change as nerve stores it: its body in nerve's own writing, its name trimmed (domain/patch.go). */
const asNerveStores = ({ name, description_html, ...change }: IssueUpdate): IssueUpdate => ({
  ...change,
  ...(name === undefined ? {} : { name: name.trim() }),
  ...(description_html === undefined ? {} : { description_html: asNerveWrites(description_html) }),
});
export async function bodyImagesTab() {
  const tab = await pickerDOM(await contentAssetTab());
  let issue: IssueDetail = { ...tab.issue, description_html: "<p>Original body</p>" };
  let comments: IssueComment[] = [{ ...tab.comment, comment_html: "<p>Original comment</p>" }];
  tab.nerve.respond = undefined;
  await tab.readIssue(issue);
  await tab.readComments(comments);
  tab.nerve.calls.length = 0;
  const control = {
    /** Whether nerve stores a change in its own writing, as the real one does (asNerveStores). */
    rewrites: false,
    historyHTML: "",
    historyImages: undefined as EditorImages | undefined,
    core: (call: Call) => call.answer(json(200, issue)),
    patch: (call: Call) => {
      const change = control.rewrites ? asNerveStores(call.body as IssueUpdate) : (call.body as IssueUpdate);
      issue = { ...updatedBy(issue, change), updated_at: new Date().toISOString() };
      call.answer(json(200, issue));
    },
    asset: (call: Call, row: Asset | undefined) => call.answer(row ? json(200, row) : problem(404, "asset.not_found")),
    comment: (call: Call) => {
      const html = (call.body as IssueCommentCreate | IssueCommentUpdate).comment_html;
      const row =
        call.method === "POST"
          ? { ...comments[0]!, id: "comment-2", comment_html: html }
          : { ...comments[0]!, comment_html: html };
      comments = call.method === "POST" ? [...comments, row] : [row, ...comments.slice(1)];
      for (const [key, asset] of tab.assets) {
        if (
          asset.scope.kind === "new_comment" &&
          (html.includes(key) || (call.body as IssueCommentCreate).attachment_ids?.includes(key))
        )
          tab.assets.set(key, { ...asset, scope: { kind: "comment", id: row.id }, is_bound: true });
      }
      call.answer(json(call.method === "POST" ? 201 : 200, row));
    },
  };
  let sequence = 0;
  let grants = 0;
  const id = () => `11111111-1111-4111-8111-${String(++sequence).padStart(12, "0")}`;
  tab.nerve.respond = (call) => {
    if (call.path === `/api/v0/issues/${issue.id}`) {
      if (call.method === "GET") control.core(call);
      else if (call.method === "PATCH") control.patch(call);
    } else if (call.path === `/api/v0/intake-issues/${issue.id}` && call.method === "PATCH") {
      control.patch(call);
    } else if (call.path === `/api/v0/issues/${issue.id}/comments` && call.method === "GET") {
      call.answer(json(200, { data: comments, next_cursor: null }));
    } else if (
      (call.path.startsWith(`/api/v0/issues/${issue.id}/comments`) ||
        call.path.startsWith("/api/v0/issue-comments/")) &&
      ["POST", "PATCH"].includes(call.method)
    ) {
      control.comment(call);
    } else if (call.path === "/api/v0/assets" && call.method === "POST") {
      const row: Asset = {
        ...(call.body as NewAsset),
        id: id(),
        state: "pending",
        is_bound: false,
        width: null,
        height: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      tab.assets.set(row.id, row);
      call.answer(
        json(201, {
          asset: row,
          upload: {
            method: "PUT",
            url: `/static/${row.id}?upload=1`,
            headers: [{ name: "Content-Type", value: row.content_type }],
            expires_at: new Date(Date.now() + 60_000).toISOString(),
          },
        })
      );
    } else if (call.path.endsWith("/complete")) {
      const currentID = call.path.split("/").at(-2)!;
      const prepared = tab.assets.get(currentID)!;
      const row = {
        ...prepared,
        state: "uploaded" as const,
        // what is attached to a comment not sent yet is bound as nerve takes the comment
        is_bound: prepared.purpose.endsWith("ATTACHMENT") && prepared.scope.kind !== "new_comment",
        width: 2,
        height: 2,
      };
      tab.assets.set(currentID, row);
      call.answer(json(200, row));
    } else if (call.path.endsWith("/content")) {
      const currentID = call.path.split("/").at(-2)!;
      call.answer(
        json(200, {
          url: `/static/${currentID}?grant=${++grants}`,
          expires_at: new Date(Date.now() + 60_000).toISOString(),
        })
      );
    } else if (call.path.startsWith("/api/v0/assets/") && call.method === "GET") {
      control.asset(call, tab.assets.get(call.path.split("/").at(-1)!));
    } else if (call.method === "GET") call.answer(json(200, { data: [], next_cursor: null }));
  };
  type Kind = "detail" | "read-only" | "peek" | "intake" | "new-comment" | "edit-comment" | "read-comment" | "history";
  /** The intake page's selection of the work item, which leaves it for nothing (M8 P5 spec §2.12). */
  const intakePage: IntakeSelectionPort = {
    kind: "page",
    leave: () => {},
    region: { current: null },
    neighbour: () => undefined,
    navigation: () => null,
  };
  const History = observer(function History() {
    const { images } = useIssueImages("ws", "A", issue.id, true);
    control.historyImages = images;
    return (
      <DescriptionVersionsModal
        activeVersionDescription={control.historyHTML}
        activeVersionDetails={{ id: "version-1", ownerId: tab.comment.actor_id, lastSavedAt: issue.updated_at }}
        images={images}
        handleClose={() => {}}
        handleNavigation={() => {}}
        handleRestore={async () => {}}
        isNextDisabled
        isPrevDisabled
        isRestoreDisabled
        isOpen
        workspaceSlug="ws"
        projectId="A"
      />
    );
  });
  const Comments = observer(function Comments({ kind }: { kind: Kind }) {
    const ops = useWorkItemCommentOperations("ws", "A", issue.id);
    const [editing, setEditing] = useState(kind === "edit-comment");
    const canonical = tab.app.issue.issues.getIssueDetailById(issue.id);
    const comment = tab.app.issue.issueDetail.comment.getCommentById(issue.id, comments[0]!.id);
    if (!canonical || !comment) return null;
    return kind === "new-comment" ? (
      <CommentCreate workspaceSlug="ws" projectId="A" entityId={issue.id} activityOperations={ops} />
    ) : (
      <CommentCardDisplay
        workspaceSlug="ws"
        workspaceId={tab.workspace.id}
        projectId="A"
        comment={comment}
        disabled={false}
        activityOperations={ops}
        isEditing={editing}
        setIsEditing={setEditing}
      />
    );
  });
  /** Draws kind on a page, by default one of no address of its own. */
  const render = async (
    kind: Kind = "detail",
    onPage: (content: ReactNode) => ReactNode = (content) => <MemoryRouter>{content}</MemoryRouter>
  ) => {
    if (kind === "peek")
      tab.app.issue.issueDetail.setPeekIssue({ workspaceSlug: "ws", projectId: "A", issueId: issue.id });
    await act(async () =>
      tab.renderer.render(
        <StoreContext.Provider value={tab.app}>
          {onPage(
            <SWRConfig value={{ provider: () => new Map() }}>
              {kind === "detail" || kind === "read-only" ? (
                <IssueDetailRoot workspaceSlug="ws" projectId="A" issueId={issue.id} />
              ) : kind === "peek" ? (
                <IssuePeekOverview hostScope="body-images" />
              ) : kind === "intake" ? (
                <IntakeContentRoot workspaceSlug="ws" projectId="A" intakeIssueId={issue.id} selection={intakePage} />
              ) : kind === "history" ? (
                <History />
              ) : (
                <IssueDetailHost workspaceSlug="ws" projectId="A" issueId={issue.id}>
                  <Comments kind={kind} />
                </IssueDetailHost>
              )}
            </SWRConfig>
          )}
        </StoreContext.Provider>
      )
    );
    await waitForPickerDOM(
      () => !!(["read-comment", "history", "read-only"].includes(kind) ? document.querySelector(".tiptap") : editor()),
      "real issue editor"
    );
  };
  const patches = () =>
    tab.nerve.calls.filter(
      (call) =>
        call.method === "PATCH" &&
        [`/api/v0/issues/${issue.id}`, `/api/v0/intake-issues/${issue.id}`].includes(call.path)
    );
  /** Another writer changed the stored body; the owner reads it like any later canonical update. */
  const setBody = async (html: string) => {
    issue = { ...issue, description_html: html };
    await act(async () => {
      await tab.app.issue.issues.refreshAuthoritative(issue.id);
    });
  };
  /** The detail withdrawn, as a read again that nerve refused leaves it; the function returned reads it once more. */
  const withdraw = async () => {
    const { core } = control;
    const read = () =>
      act(async () => {
        await tab.app.issue.issues.refreshAuthoritative(issue.id).catch(() => undefined);
      });
    control.core = (call) => call.answer(problem(503, "server_busy"));
    await read();
    await waitForPickerDOM(() => !editor(), "the body withdrawn");
    return async () => {
      control.core = core;
      await read();
      await waitForPickerDOM(() => !!editor(), "the body drawn anew");
    };
  };
  /** The work item pending in its project's intake, submitted by the caller, whose project takes an intake. */
  const toIntake = async () => {
    const { respond } = tab.nerve;
    tab.nerve.respond = undefined;
    await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [{ ...tab.project, intake_view: true }]);
    tab.nerve.respond = respond;
    issue = {
      ...issue,
      created_by_id: tab.app.issue.currentUserId!,
      intake: { status: "pending", snoozed_till: null, duplicate_to_id: null },
    };
    await setBody(issue.description_html);
  };
  return {
    ...tab,
    control,
    render,
    editor,
    paste,
    debounce,
    patches,
    setBody,
    withdraw,
    toIntake,
    replaceBody,
    typeBody,
    eraseBody,
    bodyCaret,
    placeBodyCaret,
    titleField,
    typeTitle,
    removeImage,
    moveImageBefore,
    canonical: () => issue,
  };
}
export const editor = () => document.querySelector<HTMLElement>('.tiptap[contenteditable="true"]');
export const paste = async (html?: string, files: File[] = [], field = editor()) => {
  expect(field).not.toBeNull();
  const event = new Event("paste", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "clipboardData", {
    value: {
      files,
      items: files.map((file) => ({
        kind: "file",
        type: file.type,
        getAsFile: () => file,
        webkitGetAsEntry: () => ({ isDirectory: false }),
      })),
      getData: (type: string) => (type === "text/nerve-editor-html" ? (html ?? "") : ""),
    },
  });
  await act(async () => field!.dispatchEvent(event));
  return event;
};
const debounce = () => act(async () => vi.advanceTimersByTimeAsync(1600));
const titleField = () => document.querySelector<HTMLTextAreaElement>('textarea[aria-label="issue.title.label"]');
const typeTitle = async (value: string) => {
  const field = titleField();
  expect(field).not.toBeNull();
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(field, value);
    field!.dispatchEvent(new Event("input", { bubbles: true }));
  });
};
// Same-editor edits a user makes on images: deleting a selected one, or dragging one above another.
const mounted = () => (editor() as (HTMLElement & { editor?: MountedEditor }) | null)?.editor;
const imageNode = (assetID: string) => {
  let found: { node: DocNode; pos: number } | undefined;
  mounted()!.state.doc.descendants((node, pos) => {
    if (node.attrs.src === assetID) found = { node, pos };
  });
  expect(found, `image ${assetID}`).toBeDefined();
  return found!;
};
const removeImage = async (assetID: string) => {
  const view = mounted()!;
  const { node, pos } = imageNode(assetID);
  await act(async () => view.view.dispatch(view.state.tr.delete(pos, pos + node.nodeSize)));
};
/** The user's edit that leaves the body exactly html (given as the editor writes it), as typing it would. */
const replaceBody = async (html: string) => {
  await act(async () => void mounted()!.commands.setContent(html, true));
};
/** What the user types at the caret of the description, which moves behind it. */
const typeBody = async (text: string) => {
  const view = mounted()!;
  await act(async () => view.view.dispatch(view.state.tr.insertText(text)));
};
/** The user deletes the last characters before the caret. */
const eraseBody = async (count: number) => {
  const view = mounted()!;
  const { from } = view.state.selection;
  await act(async () => view.view.dispatch(view.state.tr.delete(from - count, from)));
};
const bodyCaret = () => mounted()!.state.selection.from;
const placeBodyCaret = (at: number) => act(async () => void mounted()!.commands.setTextSelection(at));
const moveImageBefore = async (assetID: string, beforeID: string) => {
  const view = mounted()!;
  const moved = imageNode(assetID);
  const target = imageNode(beforeID);
  expect(target.pos).toBeLessThan(moved.pos);
  await act(async () =>
    view.view.dispatch(view.state.tr.delete(moved.pos, moved.pos + moved.node.nodeSize).insert(target.pos, moved.node))
  );
};
type DocNode = { attrs: Record<string, unknown>; nodeSize: number };
type DocTransaction = {
  delete(from: number, to: number): DocTransaction;
  insert(pos: number, node: DocNode): DocTransaction;
  insertText(text: string): DocTransaction;
};
/** The structural part of the mounted Tiptap editor these edits use. */
type MountedEditor = {
  commands: { setContent(html: string, emitUpdate: boolean): boolean; setTextSelection(position: number): boolean };
  state: {
    doc: { descendants(visit: (node: DocNode, pos: number) => void): void };
    selection: { from: number };
    tr: DocTransaction;
  };
  view: { dispatch(tr: DocTransaction): void };
};
