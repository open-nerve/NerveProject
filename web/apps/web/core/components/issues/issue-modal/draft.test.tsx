// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Draft } from "@nerve/api-client";
import React, { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { click, draw, host, allNamed, takeDown, type } from "@/lib/fake-dom";
import { json, problem } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { loadProjects } from "@/store/project/fake-projects";
import { loadWorkspaces } from "@/store/workspace/fake-workspaces";
import { draftOf, issueDetailOf, requestedIssue } from "@/store/issue/fake-issues";
import { issueStoreTab } from "@/store/issue/fake-issue-tab";
import { toasts } from "@/lib/fake-toast";
import { EIssuesStoreType } from "@nerve/types";
import { CreateUpdateIssueModalBase } from "./base";
import { DraftRow } from "../workspace-draft/fake-draft-row";
import type { IssuesModalProps } from "./modal";
import type { IssueModalMode } from "./mode";
import type { AlertModalCore } from "@nerve/ui";
const ui = vi.hoisted(() => ({
  close: vi.fn(),
  projects: [] as string[],
}));
vi.mock("react-router", () => ({ useParams: () => ({ workspaceSlug: "ws" }) }));
vi.mock("@/components/issues/issue-modal/use-issue-modal", () => ({
  useIssueModal: () => ({
    allowedProjectIds: ui.projects,
  }),
}));
vi.mock("@/hooks/use-issue-layout-store", () => ({ useIssueStoreType: () => EIssuesStoreType.DEFAULT }));
vi.mock("@/components/issues/create-issue-toast-action-items", () => ({ CreateIssueToastActionItems: () => null }));
vi.mock("./components/default-properties", () => ({ IssueDefaultProperties: () => null }));
vi.mock("./components/parent-tag", () => ({ IssueParentTag: () => null }));
vi.mock("@/components/dropdowns/project/dropdown", () => ({
  ProjectDropdown: ({
    disabled,
    value,
    onChange,
  }: {
    disabled?: boolean;
    value?: string | null;
    onChange: (v: string | null) => void;
  }) => (
    <select
      aria-label="project"
      disabled={disabled}
      value={value ?? ""}
      onChange={(event) => onChange(event.target.value || null)}
    >
      <option value="">No project</option>
      <option value="A">A</option>
    </select>
  ),
}));
vi.mock("@/components/editor/rich-text/editor", () => import("@/components/editor/fake-editor"));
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
vi.mock("@nerve/ui", async (original) => ({
  ...(await original<typeof import("@nerve/ui")>()),
  ModalTitle: ({ children }: React.PropsWithChildren) => <h3>{children}</h3>,
  AlertModalCore: (props: React.ComponentProps<typeof AlertModalCore>) =>
    props.isOpen ? (
      <div role="alertdialog">
        <button type="button" onClick={() => void props.handleSubmit()}>
          confirm delete
        </button>
        <button type="button" onClick={props.handleClose}>
          cancel delete
        </button>
      </div>
    ) : null,
  ModalCore: ({ children, isOpen }: React.PropsWithChildren<{ isOpen: boolean }>) =>
    isOpen ? <div role="dialog">{children}</div> : null,
}));
let tab: Awaited<ReturnType<typeof issueStoreTab>>;
let row: Draft;
beforeEach(async () => {
  vi.useFakeTimers();
  tab = await issueStoreTab();
  ui.projects = [];
  ui.close.mockClear();
  row = {
    ...draftOf("d"),
    project_id: null,
    payload: {
      name: "before",
      description_html: "<p>Keep unresolved content</p>",
      priority: "urgent",
      state_id: "missing-state",
      parent_id: "missing-parent",
      assignee_ids: ["missing-member"],
      label_ids: ["missing-label"],
      start_date: "2026-10-01",
      target_date: "2026-10-30",
    },
  };
  await listed(row);
});
/** nerve lists the draft as it is, and the store holds that. */
async function listed(draft: Draft) {
  const read = await requestedIssue(tab.nerve, () => tab.app.issue.workspaceDraftIssues.fetchIssues("ws"), [
    "GET",
    "/api/v0/workspaces/ws/drafts",
  ]);
  read.call.answer(json(200, { data: [draft], total: 1, next_cursor: null }));
  await read.promise;
  tab.nerve.calls.length = 0;
}
afterEach(async () => {
  await takeDown();
  tab.app.dispose();
});
/** Opens the draft, or a new one for null. */
const render = (draft: Draft | null = row, offersPublish = false) => {
  const mode: IssueModalMode = draft ? { kind: "draft-edit", draft, offersPublish } : { kind: "draft-create" };
  return draw(<CreateUpdateIssueModalBase {...mode} isOpen onClose={ui.close} />, tab.app);
};
async function input(selector: string, text: string) {
  const node = host.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector)!;
  expect(node).not.toBeNull();
  await type(node, text);
}
/** Chooses value in the select so labelled. */
const choose = (label: string, value: string) =>
  act(async () => {
    const select = host.querySelector<HTMLSelectElement>(`[aria-label="${label}"]`)!;
    select.value = value;
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
const submit = () =>
  act(async () => host.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
it("savesUnassignedDraftWithoutLosingUntouchedFields: empty name preserves the priority and all unresolved references", async () => {
  await render();
  expect(host.querySelector('[aria-label="description"]')).not.toBeNull();
  await input('input[name="name"]', "");
  await submit();
  await act(async () => until(() => tab.nerve.calls.length === 1, "save unassigned draft"));
  expect(tab.nerve.calls[0]!.path).toBe("/api/v0/drafts/d");
  // its project, which the user left as it was, goes no more than the rest of what he did
  expect(tab.nerve.calls[0]!.body).toEqual({
    payload: { ...row.payload, name: "" },
    base_updated_at: row.updated_at,
  });
  await act(async () => tab.nerve.calls[0]!.answer(json(200, { ...row, payload: { ...row.payload, name: "" } })));
  expect(ui.close).toHaveBeenCalledOnce();
  expect(tab.app.issue.workspaceDraftIssues.getIssueById("d")?.payload.name).toBe("");
  expect(toasts.map(({ type: kind }) => kind)).toEqual(["success"]);
  expect(tab.nerve.calls).toHaveLength(1);
});
it.each(["submit", "close"])("copying a native draft preserves its unresolved payload via %s", async (action) => {
  await draw(<DraftRow draftId="d" />, tab.app);
  await click(allNamed("button", "make-a-copy")[0]);
  await input('input[name="name"]', "Copied draft");
  if (action === "submit") await submit();
  else {
    await click("discard", host);
    await click("save_to_drafts", [...host.querySelectorAll('[role="dialog"]')].at(-1)!);
  }
  await act(async () => until(() => tab.nerve.calls.length === 1, "copy draft"));
  expect(tab.nerve.calls[0]).toMatchObject({
    method: "POST",
    path: "/api/v0/workspaces/ws/drafts",
    body: { project_id: null, payload: { ...row.payload, name: "Copied draft" } },
  });
  await act(async () => tab.nerve.calls[0]!.answer(problem(422, "validation_failed")));
  expect(host.querySelector<HTMLInputElement>('input[name="name"]')!.value).toBe("Copied draft");
  expect(tab.app.issue.workspaceDraftIssues.getIssueById("d")).toEqual(row);
});
it.each([403, 422])("keepsDraftInputAndDialogAfterRefusal (%s)", async (status) => {
  await render();
  await input('input[name="name"]', "unsaved name");
  await input('[aria-label="description"]', "new HTML");
  await submit();
  await act(async () => until(() => tab.nerve.calls.length === 1, "save"));
  await act(async () => tab.nerve.calls[0]!.answer(problem(status, "forbidden")));
  expect(ui.close).not.toHaveBeenCalled();
  expect(host.querySelector<HTMLInputElement>('input[name="name"]')!.value).toBe("unsaved name");
  expect(host.querySelector<HTMLTextAreaElement>('[aria-label="description"]')!.value).toBe("new HTML");
  expect(toasts.at(-1)?.message).toBe("errors.forbidden");
});
it("clearing the selected project is saved as null and is not replaced by the first allowed project", async () => {
  ui.projects = ["A"];
  row = { ...row, project_id: "A", payload: { ...row.payload, parent_id: undefined } };
  await listed(row);
  await render(row);
  const select = host.querySelector<HTMLSelectElement>('[aria-label="project"]')!;
  expect(select.disabled).toBe(false);
  await act(async () => {
    select.value = "";
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await submit();
  await act(async () => until(() => tab.nerve.calls.length === 1, "clear project"));
  expect(tab.nerve.calls[0]!.body).toMatchObject({ project_id: null });
  const saved = { ...row, project_id: null };
  await act(async () => tab.nerve.calls[0]!.answer(json(200, saved)));
  expect(tab.app.issue.workspaceDraftIssues.getIssueById("d")?.project_id).toBeNull();
  let reread!: Promise<Draft[]>;
  await act(async () => {
    reread = tab.app.issue.workspaceDraftIssues.fetchIssues("ws");
  });
  await act(async () => until(() => tab.nerve.calls.length === 2, "reread cleared project"));
  expect(tab.nerve.calls[1]).toMatchObject({ method: "GET", path: "/api/v0/workspaces/ws/drafts" });
  await act(async () => tab.nerve.calls[1]!.answer(json(200, { data: [saved], next_cursor: null, total: 1 })));
  await expect(reread).resolves.toEqual([saved]);
  expect(tab.app.issue.workspaceDraftIssues.getIssueById("d")?.project_id).toBeNull();
});
it.each([403, 409, 422])(
  "publishRefusalKeepsConfirmedDraft: refusal %s retains saved native fields and latest input",
  async (status) => {
    await render(row, true);
    await input('input[name="name"]', "publish me");
    await act(async () =>
      [...host.querySelectorAll<HTMLButtonElement>("button")]
        .find((button) => button.textContent === "add_to_project")!
        .click()
    );
    await act(async () => until(() => tab.nerve.calls.length === 1, "publish saves first"));
    expect(tab.nerve.calls[0]!.method).toBe("PATCH");
    const saved = { ...row, payload: { ...row.payload, name: "publish me" } };
    await act(async () => tab.nerve.calls[0]!.answer(json(200, saved)));
    await act(async () => until(() => tab.nerve.calls.length === 2, "publish request"));
    expect(tab.nerve.calls[1]!.path).toBe("/api/v0/drafts/d/publish");
    expect(tab.nerve.calls[1]!.body).toBeUndefined();
    await act(async () =>
      tab.nerve.calls[1]!.answer(
        problem(status, status === 409 ? "issue.draft_changed" : status === 403 ? "forbidden" : "validation_failed")
      )
    );
    expect(ui.close).not.toHaveBeenCalled();
    expect(tab.app.issue.workspaceDraftIssues.getIssueById("d")).toEqual(saved);
    expect(host.querySelector<HTMLInputElement>('input[name="name"]')!.value).toBe("publish me");
  }
);

it("saveFailureNeverPublishes: repeated publish clicks send one PATCH and keep the form after refusal", async () => {
  await render(row, true);
  await input('input[name="name"]', "keep this input");
  const publish = [...host.querySelectorAll("button")].find((node) => node.textContent === "add_to_project")!;
  await act(async () => {
    publish.click();
    publish.click();
  });
  await act(async () => until(() => tab.nerve.calls.length === 1, "single save"));
  expect(tab.nerve.calls[0]).toMatchObject({ method: "PATCH", path: "/api/v0/drafts/d" });
  await act(async () => publish.click());
  await act(async () => tab.nerve.calls[0]!.answer(problem(422, "validation_failed")));
  expect(tab.nerve.calls).toHaveLength(1);
  expect(ui.close).not.toHaveBeenCalled();
  expect(host.querySelector<HTMLInputElement>('input[name="name"]')!.value).toBe("keep this input");
  expect(tab.app.issue.workspaceDraftIssues.getIssueById("d")).toEqual(row);
});

it("publishSavesThenSendsNoBody and confirmedPublishRetriesOnlyReads: confirmed publication consumes the draft despite a failed total refresh", async () => {
  await render(row, true);
  await input('input[name="name"]', "latest publish");
  await click("add_to_project", host);
  await act(async () => until(() => tab.nerve.calls.length === 1, "save latest form"));
  const payload = { ...row.payload, name: "latest publish" };
  expect(tab.nerve.calls[0]).toMatchObject({
    method: "PATCH",
    path: "/api/v0/drafts/d",
    body: { payload },
  });
  expect(ui.close).not.toHaveBeenCalled();
  await act(async () => tab.nerve.calls[0]!.answer(json(200, { ...row, payload })));
  await act(async () => until(() => tab.nerve.calls.length === 2, "publish saved draft"));
  expect(tab.nerve.calls[1]).toMatchObject({ method: "POST", path: "/api/v0/drafts/d/publish" });
  expect(tab.nerve.calls[1]!.body).toBeUndefined();
  const issue = issueDetailOf("published");
  await act(async () => tab.nerve.calls[1]!.answer(json(201, issue)));
  await act(async () => until(() => tab.nerve.calls.length === 3, "confirmed total read"));
  expect(tab.nerve.calls[2]).toMatchObject({ method: "GET", path: "/api/v0/workspaces/ws/drafts" });
  await act(async () => tab.nerve.calls[2]!.answer(problem(500, "unavailable")));
  expect(ui.close).toHaveBeenCalledOnce();
  expect(tab.app.issue.workspaceDraftIssues.getIssueById("d")).toBeUndefined();
  expect(tab.app.issue.issues.getIssueDetailById("published")).toEqual(issue);
  expect(tab.app.issue.workspaceDraftIssues.getError("ws")).toMatchObject({ status: 500 });
  let retry!: Promise<void>;
  await act(async () => {
    retry = tab.app.issue.workspaceDraftIssues.retry("ws");
  });
  await act(async () => until(() => tab.nerve.calls.length === 4, "GET-only retry"));
  expect(tab.nerve.calls[3]).toMatchObject({ method: "GET", path: "/api/v0/workspaces/ws/drafts" });
  await act(async () => {
    tab.nerve.calls[3]!.answer(json(200, { data: [], total: 0, next_cursor: null }));
    await retry;
  });
  expect(tab.app.issue.workspaceDraftIssues.getTotal("ws")).toBe(0);
  expect(tab.nerve.to("/api/v0/drafts/d/publish")).toHaveLength(1);
  expect(tab.nerve.to("/api/v0/drafts/d")).toHaveLength(1);
});

it("editsAndDeletesAnUnassignedDraft: the actual row opens an unassigned draft and deletes it with workspace membership", async () => {
  await draw(<DraftRow draftId="d" />, tab.app);
  expect(host.textContent).toContain(row.payload.name);
  await act(async () =>
    host.querySelector('[data-issue-id="d"]')!.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }))
  );
  expect(host.querySelector('[aria-label="description"]')).not.toBeNull();
  await input('input[name="name"]', "edited in row");
  await submit();
  await act(async () => until(() => tab.nerve.calls.length === 1, "row save"));
  await act(async () =>
    tab.nerve.calls[0]!.answer(json(200, { ...row, payload: { ...row.payload, name: "edited in row" } }))
  );
  expect(tab.nerve.calls).toHaveLength(1);
  expect(host.querySelector('[role="dialog"]')).toBeNull();
  await click(allNamed("button", "delete", host)[0]);
  await click("confirm delete", host);
  await act(async () => until(() => tab.nerve.calls.length === 2, "delete"));
  expect(tab.nerve.calls[1]).toMatchObject({ method: "DELETE", path: "/api/v0/drafts/d" });
  await act(async () => tab.nerve.calls[1]!.answer(new Response(null, { status: 204 })));
  await act(async () => until(() => tab.nerve.calls.length === 3, "authoritative total"));
  await act(async () => tab.nerve.calls[2]!.answer(json(200, { data: [], total: 0, next_cursor: null })));
  expect(host.querySelector('[data-issue-id="d"]')).toBeNull();
});
it.each([403, 422])("a refused draft deletion leaves the actual dialog and record present (%s)", async (status) => {
  await draw(<DraftRow draftId="d" />, tab.app);
  await click(allNamed("button", "delete", host)[0]);
  await click("confirm delete", host);
  await act(async () => until(() => tab.nerve.calls.length === 1, "refused delete"));
  await click("cancel delete", host);
  expect(host.querySelector('[role="alertdialog"]')).not.toBeNull();
  await act(async () => tab.nerve.calls[0]!.answer(problem(status, "forbidden")));
  expect(host.querySelector('[role="alertdialog"]')).not.toBeNull();
  expect(host.querySelector('[data-issue-id="d"]')).not.toBeNull();
  expect(toasts.at(-1)?.message).toBe("errors.forbidden");
});

it("a new draft's form goes once the caller may keep no drafts", async () => {
  await render(null);
  expect(host.querySelector('[role="dialog"]')).not.toBeNull();
  await act(async () => loadWorkspaces(tab.nerve, tab.app.workspaceRoot, [{ ...tab.workspace, role: 5 }]));
  expect(host.querySelector('[role="dialog"]')).toBeNull();
});

it("a late save after workspace permission loss cannot close, navigate, notify or expose the former draft", async () => {
  await render();
  await input('input[name="name"]', "retired edit");
  await submit();
  await act(async () => until(() => tab.nerve.calls.length === 1, "pending save"));
  const save = tab.nerve.calls[0]!;
  await act(async () => loadWorkspaces(tab.nerve, tab.app.workspaceRoot, [{ ...tab.workspace, role: 5 }]));
  expect(host.querySelector('[role="dialog"]')).toBeNull();
  await act(async () => loadWorkspaces(tab.nerve, tab.app.workspaceRoot, [tab.workspace]));
  await act(async () => save.answer(json(200, { ...row, payload: { name: "retired edit" } })));
  expect(host.querySelector('[role="dialog"]')).toBeNull();
  expect(ui.close).not.toHaveBeenCalled();
  expect(toasts).toHaveLength(0);
});

it("a role that changed in a project has no say in a draft: the open form, what was typed and its save stay", async () => {
  await render();
  await input('input[name="name"]', "typed");
  const field = host.querySelector('input[name="name"]');
  await submit();
  await act(async () => until(() => tab.nerve.calls.length === 1, "the save"));
  const [save] = tab.nerve.calls;
  await act(async () =>
    loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [{ ...tab.project, member_role: 20 }])
  );
  expect(tab.app.issue.workspaceDraftIssues.getDrafts("ws")).toEqual([row]);
  expect(nameField()).toBe(field);
  expect(nameField().value).toBe("typed");
  await act(async () => save!.answer(json(200, elsewhere({ name: "typed" }))));
  expect(toasts.map(({ message }) => message)).toEqual(["issue_updated_successfully"]);
  expect(ui.close).toHaveBeenCalledOnce();
});

it("saving a new unassigned draft on close holds the discard dialog and preserves input after refusal", async () => {
  await render(null);
  await input('input[name="name"]', "keep this draft");
  await click("discard", host);
  await click(allNamed("button", "save_to_drafts", host)[0]);
  await act(async () => until(() => tab.nerve.calls.length === 1, "save on close"));
  expect(tab.nerve.calls[0]).toMatchObject({
    method: "POST",
    path: "/api/v0/workspaces/ws/drafts",
    body: { project_id: null, payload: { name: "keep this draft" } },
  });
  const confirmation = [...host.querySelectorAll('[role="dialog"]')].at(-1)!;
  await click("discard", confirmation);
  expect(ui.close).not.toHaveBeenCalled();
  await click("cancel", confirmation);
  expect(ui.close).not.toHaveBeenCalled();
  await act(async () => tab.nerve.calls[0]!.answer(problem(422, "validation_failed")));
  expect(host.textContent).toContain("issue.draft.save_prompt.title");
  expect(host.querySelector<HTMLInputElement>('input[name="name"]')!.value).toBe("keep this draft");
  expect(ui.close).not.toHaveBeenCalled();
});

/** The draft as another tab saved it, some time after this one read it. */
const elsewhere = (payload: Draft["payload"], minute = 1): Draft => ({
  ...row,
  payload: { ...row.payload, ...payload },
  updated_at: `2026-10-30T01:0${minute}:00Z`,
});
const saves = () => tab.nerve.calls.filter((call) => call.method === "PATCH");
const reads = () => tab.nerve.calls.filter((call) => call.method === "GET" && call.path === "/api/v0/drafts/d");
/** nerve refuses the save out for the draft it was made of, and tells the draft as it is by then. */
async function refusedFor(now: Draft) {
  const [sent, read] = [saves().length, reads().length + 1];
  await act(async () => saves()[sent - 1]!.answer(problem(409, "issue.draft_changed")));
  await act(async () => until(() => reads().length === read, "the draft read again"));
  await act(async () => reads()[read - 1]!.answer(json(200, now)));
}
const nameField = () => host.querySelector<HTMLInputElement>('input[name="name"]')!;
const descriptionField = () => host.querySelector<HTMLTextAreaElement>('[aria-label="description"]')!;
const CONFLICT = "content_files.draft.conflict";
const KEEP = "content_files.draft.keep_mine";
const LATEST = "content_files.draft.use_latest";
const GONE = "content_files.draft.gone";

it("saving a name leaves the description that was written elsewhere since the form was opened", async () => {
  await render();
  await input('input[name="name"]', "renamed");
  await listed(elsewhere({ description_html: "<p>Written elsewhere</p>" }));
  await submit();
  expect(saves()[0]!.body).toMatchObject({
    payload: { name: "renamed", description_html: "<p>Written elsewhere</p>" },
  });
});
it("a draft saved elsewhere, in other fields, is read again and keeps them beside what the form changed", async () => {
  await render();
  await input('input[name="name"]', "renamed");
  await submit();
  const now = elsewhere({ description_html: "<p>Written elsewhere</p>", priority: "low" });
  await refusedFor(now);
  expect(saves()[1]!.body).toEqual({
    payload: { ...now.payload, name: "renamed" },
    base_updated_at: now.updated_at,
  });
  await act(async () => saves()[1]!.answer(json(200, { ...now, payload: { ...now.payload, name: "renamed" } })));
  expect(host.textContent).not.toContain(CONFLICT);
  expect(ui.close).toHaveBeenCalledOnce();
});
it.each(["update", "add_to_project"])(
  "%s sends nothing over a text written elsewhere until the user keeps his own",
  async (command) => {
    await render(row, true);
    await input('[aria-label="description"]', "Mine");
    await click(command, host);
    await refusedFor(elsewhere({ name: "renamed elsewhere", description_html: "<p>Theirs</p>" }));
    expect(host.textContent).toContain(CONFLICT);
    expect(toasts).toEqual([]);
    // what he left alone is as it is by now, which goes with his own once he keeps that
    expect([nameField().value, descriptionField().value]).toEqual(["renamed elsewhere", "Mine"]);
    // Asked again without an answer to that, it says the same.
    await click(command, host);
    expect(tab.nerve.calls.map(({ method }) => method)).toEqual(["PATCH", "GET"]);
    await click(KEEP, host);
    expect(document.activeElement).toBe(nameField());
    expect(host.textContent).not.toContain(CONFLICT);
    await click(command, host);
    expect(saves()[1]!.body).toMatchObject({
      payload: { name: "renamed elsewhere", description_html: "Mine" },
      base_updated_at: elsewhere({}).updated_at,
    });
    expect(ui.close).not.toHaveBeenCalled();
  }
);
it("the form takes what was changed elsewhere in place of the user's, and leaves what else he wrote", async () => {
  await render();
  await input('input[name="name"]', "mine");
  await input('[aria-label="description"]', "Mine");
  await submit();
  const now = elsewhere({ name: "theirs", priority: "low" });
  await refusedFor(now);
  await click(LATEST, host);
  expect(host.textContent).not.toContain(CONFLICT);
  expect([nameField().value, descriptionField().value]).toEqual(["theirs", "Mine"]);
  expect(document.activeElement).toBe(nameField());
  await submit();
  expect(saves()[1]!.body).toEqual({
    payload: { ...now.payload, description_html: "Mine" },
    base_updated_at: now.updated_at,
  });
});
it("the form takes a description written elsewhere into its editor, and goes on from it", async () => {
  await render();
  await input('[aria-label="description"]', "Mine");
  await submit();
  const now = elsewhere({ description_html: "<p>Theirs</p>" });
  await refusedFor(now);
  await click(LATEST, host);
  expect(descriptionField().value).toBe("<p>Theirs</p>");
  await input('[aria-label="description"]', "Theirs, and mine");
  await submit();
  expect(saves()[1]!.body).toMatchObject({ payload: { ...now.payload, description_html: "Theirs, and mine" } });
});
it("a field kept over a change elsewhere, and then given back what it was opened with, is saved as that", async () => {
  await render();
  await input('input[name="name"]', "mine");
  await submit();
  await refusedFor(elsewhere({ name: "theirs" }));
  await click(KEEP, host);
  await input('input[name="name"]', "before");
  await submit();
  expect(saves()[1]!.body).toMatchObject({ payload: { ...row.payload, name: "before" } });
});
it("what the user leaves alone follows the draft as this tab reads it, his edits staying", async () => {
  await render();
  await input('input[name="name"]', "mine");
  await act(async () => listed(elsewhere({ description_html: "<p>Theirs</p>" })));
  expect([nameField().value, descriptionField().value]).toEqual(["mine", "<p>Theirs</p>"]);
  // an edit of what it follows to is none over another's change
  await input('[aria-label="description"]', "Theirs, and mine");
  await submit();
  expect(saves()[0]!.body).toMatchObject({ payload: { name: "mine", description_html: "Theirs, and mine" } });
});
it("the form's own save whose answer was lost is no change of another's, in nerve's writing of it too", async () => {
  await render();
  await input('input[name="name"]', "mine");
  await input('[aria-label="description"]', '<p style="text-align: center;">Mine</p>');
  await submit();
  await act(async () => saves()[0]!.fail());
  await input('input[name="name"]', "mine again");
  await input('[aria-label="description"]', "<p>Mine again</p>");
  await submit();
  const stored = elsewhere({ name: "mine", description_html: '<p style="text-align: center">Mine</p>' });
  await refusedFor(stored);
  expect(host.textContent).not.toContain(CONFLICT);
  expect(saves()[2]!.body).toMatchObject({
    payload: { name: "mine again", description_html: "<p>Mine again</p>" },
    base_updated_at: stored.updated_at,
  });
});
it("a draft moved elsewhere keeps its project as the user saves what is of none, and the form follows it there", async () => {
  ui.projects = ["A"];
  await render();
  await input('input[name="name"]', "mine");
  await submit();
  const now = { ...elsewhere({ state_id: "state-of-A", label_ids: [] }), project_id: "A" };
  await refusedFor(now);
  expect(host.textContent).not.toContain(CONFLICT);
  expect(host.querySelector<HTMLSelectElement>('[aria-label="project"]')!.value).toBe("A");
  expect(saves()[1]!.body).toEqual({ payload: { ...now.payload, name: "mine" }, base_updated_at: now.updated_at });
});
it.each([
  { answer: "kept", choice: KEEP, project: "A", payload: { state_id: undefined, label_ids: ["missing-label"] } },
  { answer: "given up", choice: LATEST, project: "", payload: { state_id: "state-of-B", label_ids: ["of-B"] } },
])(
  "of a draft moved here and elsewhere, the project $answer goes with all that is of it",
  async ({ choice, project, payload }) => {
    ui.projects = ["A"];
    await render();
    await input('input[name="name"]', "mine");
    await choose("project", "A");
    await submit();
    const now = { ...elsewhere({ state_id: "state-of-B", label_ids: ["of-B"] }), project_id: "B" };
    await refusedFor(now);
    expect(host.textContent).toContain(CONFLICT);
    await click(choice, host);
    expect(host.querySelector<HTMLSelectElement>('[aria-label="project"]')!.value).toBe(project);
    await submit();
    const { body } = saves()[1]!;
    expect(body).toMatchObject({ payload: { name: "mine" }, base_updated_at: now.updated_at });
    expect((body as Draft).payload).toMatchObject({ label_ids: payload.label_ids });
    expect((body as Draft).payload.state_id).toBe(payload.state_id);
    expect((body as Partial<Draft>).project_id).toBe(project || undefined);
  }
);

/** The form's submit button. */
const main = () => host.querySelector<HTMLButtonElement>('button[type="submit"]')!;
it.each(["update", "add_to_project"])(
  "%s of a draft published or deleted elsewhere says so, and what is in the form can be saved as a new one",
  async (command) => {
    await render(row, true);
    await input('input[name="name"]', "typed since");
    await click(command, host);
    await act(async () => saves()[0]!.answer(problem(404, "issue.draft_not_found")));
    expect(host.textContent).toContain(GONE);
    expect([toasts, nameField().value, main().textContent]).toEqual([
      [],
      "typed since",
      "content_files.draft.save_as_new",
    ]);
    expect(allNamed("button", "add_to_project", host)).toEqual([]);
    expect(tab.app.issue.workspaceDraftIssues.getDrafts("ws")).toEqual([]);
    await submit();
    const created = tab.nerve.calls.at(-1)!;
    expect(created).toMatchObject({
      method: "POST",
      path: "/api/v0/workspaces/ws/drafts",
      body: { project_id: null, payload: { ...row.payload, name: "typed since" } },
    });
    expect(ui.close).not.toHaveBeenCalled();
    const made = { ...draftOf("new"), project_id: null };
    await act(async () => created.answer(json(201, made)));
    await act(async () => tab.nerve.calls.at(-1)!.answer(json(200, { data: [made], total: 1, next_cursor: null })));
    expect(toasts.map(({ message }) => message)).toEqual(["draft_created"]);
    expect(ui.close).toHaveBeenCalledOnce();
  }
);
it("a form whose draft is gone asks before it closes over what was typed, as a new one's does", async () => {
  await render();
  await input('input[name="name"]', "typed since");
  await submit();
  await act(async () => saves()[0]!.answer(problem(404, "issue.draft_not_found")));
  await click("discard", host);
  expect(ui.close).not.toHaveBeenCalled();
  expect(host.textContent).toContain("issue.draft.save_prompt.title");
});
it("a form stays while its row goes from the list, read again without it, and its save asks for the draft", async () => {
  await draw(<DraftRow draftId="d" />, tab.app);
  await click(allNamed("button", "edit", host)[0]);
  await input('input[name="name"]', "typed since");
  const read = await requestedIssue(tab.nerve, () => tab.app.issue.workspaceDraftIssues.fetchIssues("ws"), [
    "GET",
    "/api/v0/workspaces/ws/drafts",
  ]);
  await act(async () => {
    read.call.answer(json(200, { data: [], total: 0, next_cursor: null }));
    await read.promise;
  });
  expect(host.querySelector('[data-issue-id="d"]')).toBeNull();
  expect(nameField().value).toBe("typed since");
  await submit();
  expect(saves()).toEqual([]);
  await act(async () => reads()[0]!.answer(problem(404, "issue.draft_not_found")));
  expect(host.textContent).toContain(GONE);
  expect(nameField().value).toBe("typed since");
});
it("a role in the workspace that is another member's leaves the form and what was typed", async () => {
  await render();
  await input('input[name="name"]', "typed since");
  await act(async () => loadWorkspaces(tab.nerve, tab.app.workspaceRoot, [{ ...tab.workspace, role: 20 }]));
  expect(nameField().value).toBe("typed since");
});
