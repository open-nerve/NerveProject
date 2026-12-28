// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import React, { act, useEffect, useRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { runInAction } from "mobx";
import { useFormContext } from "react-hook-form";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { EIssuesStoreType } from "@nerve/types";
import { ApiError } from "@/lib/api-error";
import { toasts } from "@/lib/fake-toast";
import { issueOf, issueStoreTab } from "@/store/issue/fake-issues";
import { loadProjects, projectOf } from "@/store/project/fake-projects";
import { StoreContext } from "@/hooks/store/store-context";
import type { IssueDescriptionEditor } from "./components/description-editor";
import { CreateUpdateIssueModalBase } from "./base";
import type { IssueModalMode } from "./mode";
vi.mock("@/hooks/store/store-context", async () => ({
  rootStore: {},
  StoreContext: (await import("react")).createContext(undefined),
}));
let tab: Awaited<ReturnType<typeof issueStoreTab>>;
const withStore = (node: React.ReactNode) => <StoreContext.Provider value={tab.app}>{node}</StoreContext.Provider>;
const boundary = vi.hoisted(() => ({ fetch: vi.fn(), create: vi.fn(), update: vi.fn() }));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));
vi.mock("react-router", () => ({ useParams: () => ({ workspaceSlug: "ws", projectId: "A" }) }));
vi.mock("@/hooks/use-platform-os", () => ({ usePlatformOS: () => ({ isMobile: false }) }));
// Observable like the provider's source (the workspace's project directory), so a late arrival re-renders the modal.
const modal = await vi.hoisted(async () => {
  const { observable } = await import("mobx");
  return observable({ allowed: ["A", "B"] });
});
vi.mock("@/components/issues/issue-modal/use-issue-modal", () => ({
  useIssueModal: () => ({
    allowedProjectIds: modal.allowed,
  }),
}));
vi.mock("@/hooks/store/use-issues", () => ({ useIssues: () => ({ issues: {} }) }));
vi.mock("@/hooks/store/use-issue-detail", () => ({
  useIssueDetail: () => ({
    ...tab.app.issue.issueDetail,
    rootIssueStore: tab.app.issue,
    issue: { getIssueById: () => undefined, fetchIssueCore: boundary.fetch },
  }),
}));
vi.mock("@/hooks/store/use-project", () => ({
  useProject: () => ({ getProjectByIdentifier: () => undefined, getProjectById: () => undefined }),
}));
vi.mock("@/hooks/store/use-project-state", () => ({ useProjectState: () => ({ getStateById: () => undefined }) }));
vi.mock("@/hooks/store/workspace-draft", () => ({
  useWorkspaceDraftIssues: () => ({ moveIssue: vi.fn(), canRead: () => true }),
}));
vi.mock("@/hooks/use-issue-layout-store", () => ({ useIssueStoreType: () => EIssuesStoreType.PROJECT }));
vi.mock("@/hooks/use-issues-actions", () => ({
  useIssuesActions: () => ({ createIssueAsGiven: boundary.create, updateIssue: boundary.update }),
}));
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
    value: string;
    onChange: (value: string) => void;
  }) => (
    <select aria-label="project" disabled={disabled} value={value} onChange={(e) => onChange(e.target.value)}>
      <option>A</option>
      <option>B</option>
    </select>
  ),
}));
vi.mock("./components/description-editor", () => ({
  IssueDescriptionEditor: (props: React.ComponentProps<typeof IssueDescriptionEditor>) => {
    useFormContext().register("description_html");
    const { descriptionHtmlData, onLoad } = props;
    const load = useRef(onLoad);
    load.current = onLoad;
    useEffect(() => {
      if (descriptionHtmlData !== undefined) load.current(descriptionHtmlData);
    }, [descriptionHtmlData]);
    useEffect(() => {
      Object.assign(props.editorRef, { current: { isEditorReadyToDiscard: () => true, setEditorValue: () => {} } });
    }, [props.editorRef]);
    return <div data-html={props.descriptionHtmlData} />;
  },
}));
vi.mock("@nerve/ui", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@nerve/ui")>()),
  ModalTitle: ({ children }: React.PropsWithChildren) => <h3>{children}</h3>,
  ModalCore: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
class NoResize {
  observe() {}
  unobserve() {}
  disconnect() {}
}
let root: Root;
let container: HTMLElement;
beforeEach(async () => {
  vi.useFakeTimers();
  tab = await issueStoreTab();
  // the two projects the select below offers
  const projectB = projectOf("B", tab.workspace.id, { id: "B" });
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [tab.project, projectB]);
  vi.useRealTimers();
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  vi.stubGlobal("ResizeObserver", NoResize);
  runInAction(() => (modal.allowed = ["A", "B"]));
  toasts.length = 0;
  boundary.fetch.mockReset().mockResolvedValue({ ...issueOf("source"), description_html: "<p>source</p>" });
  boundary.create.mockReset().mockResolvedValue(issueOf("created"));
  boundary.update.mockReset();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  tab.app.dispose();
});
it("reads the independent clone source, locks the real project Controller and submits source HTML without local identity", async () => {
  const data = { name: "Cloned title", project_id: "A", state_id: "state" };
  const original = { ...data };
  await act(async () =>
    root.render(
      withStore(
        <CreateUpdateIssueModalBase
          kind="copy"
          data={data}
          sourceIssueId="source"
          storeType={EIssuesStoreType.PROJECT}
          readsDescription
          isOpen
          onClose={vi.fn()}
        />
      )
    )
  );
  await act(async () =>
    container.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }))
  );
  expect(boundary.create).toHaveBeenCalledTimes(1);
  const [project, payload] = boundary.create.mock.calls[0]!;
  expect(project).toBe("A");
  expect(payload).toMatchObject({ name: data.name, description_html: "<p>source</p>" });
  expect(payload).not.toHaveProperty("project_id");
  expect(payload).not.toHaveProperty("sourceIssueId");
  expect(payload).not.toHaveProperty("id");
  for (const field of [
    "sequence_id",
    "created_at",
    "updated_at",
    "cycle_id",
    "module_ids",
    "is_draft",
    "pending",
    "tempId",
  ]) {
    expect(payload).not.toHaveProperty(field);
  }
  expect(data).toEqual(original);
  expect(boundary.update).not.toHaveBeenCalled();
  expect(boundary.fetch).toHaveBeenCalledWith("ws", "A", "source");
  expect(container.querySelector<HTMLSelectElement>("select")!.disabled).toBe(true);
});
it.each<{ mode: IssueModalMode; disabled: boolean }>([
  { mode: { kind: "create", data: { name: "new", project_id: "A" } }, disabled: false },
  { mode: { kind: "edit", data: { name: "edit", project_id: "A", id: "existing" } }, disabled: true },
  { mode: { kind: "create", data: { name: "forced", project_id: "A" }, isProjectFixed: true }, disabled: true },
])("project selection follows actual FormRoot disabled state ($disabled)", async ({ disabled, mode }) => {
  await act(async () => root.render(withStore(<CreateUpdateIssueModalBase {...mode} isOpen onClose={() => {}} />)));
  expect(container.querySelector<HTMLSelectElement>("select")!.disabled).toBe(disabled);
});

it("a create opened before the allowed projects arrive appears once they do, on that project", async () => {
  runInAction(() => (modal.allowed = []));
  await act(async () => root.render(withStore(<CreateUpdateIssueModalBase kind="create" isOpen onClose={() => {}} />)));
  expect(container.querySelector("form")).toBeNull();
  await act(async () => runInAction(() => (modal.allowed = ["A"])));
  expect(container.querySelector("form")).not.toBeNull();
  expect(container.querySelector<HTMLSelectElement>("select")!.value).toBe("A");
});

it.each([
  { may: ["B", "C"], opens: "B", because: "A, the page's, is not one of them" },
  { may: ["B", "A"], opens: "A", because: "it is the page's" },
])("a create of one who may create in $may opens on $opens, and creates there: $because", async ({ may, opens }) => {
  runInAction(() => (modal.allowed = may));
  await act(async () => root.render(withStore(<CreateUpdateIssueModalBase kind="create" isOpen onClose={() => {}} />)));
  expect(container.querySelector<HTMLSelectElement>("select")!.value).toBe(opens);
  await act(async () => {
    const input = container.querySelector<HTMLInputElement>('input[name="name"]')!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "new");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () =>
    container.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }))
  );
  expect(boundary.create.mock.calls.map(([project]) => project)).toEqual([opens]);
});

it.each(["create", "update"] as const)(
  "%s refuses by the native problem code and preserves the real form",
  async (kind) => {
    boundary[kind].mockRejectedValue(
      new ApiError(403, {
        title: "Forbidden",
        status: 403,
        code: "forbidden",
        detail: "not a user message",
      })
    );
    const onClose = vi.fn();
    const data = { name: "before", project_id: "A" };
    const mode: IssueModalMode =
      kind === "update" ? { kind: "edit", data: { ...data, id: "existing" } } : { kind: "create", data };
    await act(async () => root.render(withStore(<CreateUpdateIssueModalBase {...mode} isOpen onClose={onClose} />)));
    await act(async () => {
      const input = container.querySelector<HTMLInputElement>('input[name="name"]')!;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "keep my text");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () =>
      container.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }))
    );
    expect(boundary[kind]).toHaveBeenCalledTimes(1);
    expect(toasts.at(-1)?.message).toBe("errors.forbidden");
    expect(onClose).not.toHaveBeenCalled();
    expect(container.querySelector<HTMLInputElement>('input[name="name"]')?.value).toBe("keep my text");
  }
);
