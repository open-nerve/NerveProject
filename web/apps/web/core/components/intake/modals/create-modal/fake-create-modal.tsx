/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// The intake's create modal in a test of its own (P5b spec 2.1): the dialog as the intake page's header opens it, by
// its "Add work item" button, ModalCore real (Headless UI's dialog, in a portal: a test reads the document), the stores
// real over a fake nerve, given through the store context, under fake timers. The description's editor is the stand-in
// (components/editor/fake-editor), or none, its chunk not loaded yet (createModal.editorLoaded). The properties stand in
// as one button each, or are the real ones (createModal.realProperties). @nerve/i18n's text is its key; the toasts are
// kept (fake-toast). Each test ends with no console error: the form logs none, its failures said by toasts.

import { act, useState, type ComponentProps } from "react";
import { afterEach, beforeEach, expect, vi, type Mock } from "vitest";
import { draw, press, settle, takeDown } from "@/lib/fake-dom";
import type { Call } from "@/lib/auth/fake-nerve";
import { FakeNerve } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { RootStore } from "@/store/root.store";
import { loadProjects, projectOf } from "@/store/project/fake-projects";
import { loadWorkspaces, workspaceOf } from "@/store/workspace/fake-workspaces";
import type { IntakeIssueProperties } from "./issue-properties";
import { IntakeIssueCreateModalRoot } from "./modal";

/**
 * What the modal works with: the session's stores and nerve; whether the chunk of the description's editor is loaded;
 * the real properties or their stand-ins. And what it did: navigated, closed (handleModalClose).
 */
type CreateModal = {
  app: RootStore;
  nerve: FakeNerve;
  editorLoaded: boolean;
  realProperties: boolean;
  navigate: Mock<(to: string) => void>;
  close: Mock<() => void>;
};
const state: CreateModal = vi.hoisted(
  () =>
    ({
      editorLoaded: true,
      realProperties: false,
      navigate: vi.fn(),
      close: vi.fn(),
    }) as unknown as CreateModal
);

vi.mock("react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-router")>()),
  useNavigate: () => state.navigate,
  useParams: () => ({ workspaceSlug: "ws", projectId: "p-a" }),
}));
vi.mock("@/components/editor/rich-text/editor", async () => {
  const { RichTextEditor } = await import("@/components/editor/fake-editor");
  return {
    RichTextEditor: (props: ComponentProps<typeof RichTextEditor>) =>
      state.editorLoaded ? <RichTextEditor {...props} /> : null,
  };
});
vi.mock("./issue-properties", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./issue-properties")>();
  return {
    IntakeIssueProperties: (props: ComponentProps<typeof IntakeIssueProperties>) =>
      state.realProperties ? <actual.IntakeIssueProperties {...props} /> : <Properties {...props} />,
  };
});

/** The properties: a button for each, which chooses a value. */
function Properties({ change }: ComponentProps<typeof IntakeIssueProperties>) {
  const choices = [
    ["priority", () => change({ priority: "high" })],
    ["assignees", () => change({ assignee_ids: ["u-1"] })],
    ["labels", () => change({ label_ids: ["l-1"] })],
    ["due date", () => change({ target_date: "2026-12-01" })],
  ] as const;
  return (
    <>
      {choices.map(([name, choose]) => (
        <button key={name} type="button" onClick={choose}>
          {name}
        </button>
      ))}
    </>
  );
}

export const createModal = state;

const ws = workspaceOf("ws");
const project = projectOf("A", ws.id);
/** The address of a work item in the intake, as the modal navigates to it once nerve has it. */
export const selectedAddress = (id: string) =>
  `/${ws.slug}/projects/${project.id}/intake?currentTab=open&inboxIssueId=${id}`;

/** The intake page's header: its "Add work item" button and the modal it opens; handleModalClose closes it. */
function Header() {
  const [open, setOpen] = useState(false);
  return (
    <main>
      <button type="button" onClick={() => setOpen(true)}>
        add_work_item
      </button>
      <IntakeIssueCreateModalRoot
        workspaceSlug={ws.slug}
        projectId={project.id}
        modalState={open}
        handleModalClose={() => {
          state.close();
          setOpen(false);
        }}
      />
    </main>
  );
}

/** Sets the modal's session up before each test and takes it down after. */
export function useCreateModalFixture() {
  let errors: { mock: { calls: unknown[][] } };
  beforeEach(async () => {
    errors = vi.spyOn(console, "error");
    vi.useFakeTimers();
    Object.assign(state, { editorLoaded: true, realProperties: false });
    state.navigate.mockReset();
    state.close.mockReset();
    const nerve = new FakeNerve();
    const app = new RootStore(nerve.client());
    Object.assign(state, { app, nerve });
    await loadWorkspaces(nerve, app.workspaceRoot, [ws]);
    await loadProjects(nerve, app.projectRoot.project, ws, [project]);
    nerve.calls.length = 0;
  });
  afterEach(async () => {
    try {
      await takeDown();
    } finally {
      createModal.app.dispose();
      const logged = errors.mock.calls.map((call) => String(call[0]));
      expect(logged).toEqual([]);
    }
  });
}

/** The open dialogs, outermost first. */
export const dialogs = () => [...document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]')];

/** A dialog's name: the text of what names it (aria-labelledby). */
export const nameOf = (dialog: HTMLElement) =>
  document.getElementById(dialog.getAttribute("aria-labelledby") ?? "")?.textContent ?? null;

/** The description's field, and an image in it whose file is still on its way. */
export const description = () => document.querySelector<HTMLTextAreaElement>('textarea[aria-label="description"]')!;
export const unfinishedImage = "<image-component></image-component>";

/** The form's name field. */
export const nameField = () => document.querySelector<HTMLInputElement>("input[name=name]")!;

/** Opens the modal from the header's button, which has the focus. */
export async function openModal() {
  await draw(<Header />, createModal.app);
  await press("add_work_item");
  expect(dialogs()).toHaveLength(1);
}

/** Takes the page down while the modal is open: Back or Forward leaves the intake page. */
export const leavePage = () => takeDown();

/** Presses the pointer on the outer dialog's backdrop: down, then up (Headless UI's click outside). */
export async function pressBackdrop() {
  const backdrop = dialogs()[0]!.firstElementChild!;
  await act(async () => {
    backdrop.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, cancelable: true }));
    backdrop.dispatchEvent(new MouseEvent("pointerup", { bubbles: true, cancelable: true }));
  });
  await settle();
}

/** Submits the form as its button does (requestSubmit: the browser's own validation first). */
export async function submit() {
  await act(async () => nameField().form!.requestSubmit());
  await settle();
}

/** The submissions nerve has been sent. */
export const submissions = () => createModal.nerve.calls.filter((call) => call.method === "POST");

/** The submission, once it is out. */
export async function submission(): Promise<Call> {
  await act(async () => until(() => submissions().length === 1, "the submission"));
  return submissions()[0]!;
}

/** nerve answers call with response, and the form follows it. */
export async function answer(call: Call, response: Response) {
  await act(async () => call.answer(response));
  await settle();
}
