// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act, StrictMode, type ReactNode } from "react";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { all, button, click, dialog, draw, find, key, names, settle, takeDown, type } from "@/lib/fake-dom";
import { IssueDetailModals } from "@/hooks/issue-detail/detail-modals";
import { IssueDetailModalContext } from "@/hooks/store/use-issue-detail";
import { attachmentOf, contentAssetTab, watchLegacyFileTraffic } from "@/store/asset/fake-assets";
import { pickerDOM, waitForPickerDOM } from "@/components/assets/fake-image-picker";
import { json, noContent, problem, type Call } from "@/lib/auth/fake-nerve";
import { toasts } from "@/lib/fake-toast";
import { until } from "@/lib/auth/fake-time";
import { loadWorkspaces } from "@/store/workspace/fake-workspaces";
import { loadProjects } from "@/store/project/fake-projects";
import { IssueDetailRoot } from "../../issue-detail/root";
import { IssuePeekOverview } from "../../peek-overview/root";
import { IssueAttachments } from "./root";
vi.mock("react-router", () => ({
  useNavigate: () => vi.fn(),
  Link: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/hooks/store/user", () => ({
  useUserPermissions: () => tab.app.user.permission,
  useUser: () => ({ data: undefined }),
}));
vi.mock("@/hooks/use-window-size", () => ({ default: () => [1024, 768] }));
// Keep the actual main/peek conditional bodies, title, widgets and asset controls; unrelated leaves are inert.
vi.mock("@/components/editor/rich-text/description-input", () => ({ DescriptionInput: () => null }));
vi.mock("@/components/issues/issue-detail/description-versions", () => ({ IssueDescriptionVersions: () => null }));
vi.mock("@/components/issues/issue-detail/issue-identifier", () => ({ IssueIdentifier: () => null }));
vi.mock("@/components/issues/issue-detail/issue-activity", () => ({ IssueActivity: () => null }));
vi.mock("@/components/issues/issue-detail/reactions", () => ({ IssueReaction: () => null }));
vi.mock("@/components/issues/issue-detail/sidebar", () => ({ IssueDetailsSidebar: () => null }));
vi.mock("@/components/issues/peek-overview/properties", () => ({ PeekOverviewProperties: () => null }));
vi.mock("@/components/issues/peek-overview/header", () => ({
  IssuePeekOverviewHeader: ({ removeRoutePeekId }: { removeRoutePeekId(): void }) => (
    <button onClick={removeRoutePeekId}>close peek</button>
  ),
}));
vi.mock("@/components/issues/issue-detail-widgets/action-buttons", () => ({
  IssueDetailWidgetActionButtons: () => null,
}));
vi.mock("@/components/issues/issue-detail-widgets/issue-detail-widget-modals", () => ({
  IssueDetailWidgetModals: () => null,
}));
let tab: Awaited<ReturnType<typeof fixture>>;
let legacy: ReturnType<typeof watchLegacyFileTraffic>;
async function fixture() {
  return pickerDOM(await contentAssetTab());
}
let core: (call: Call) => void;
let page: { data: ReturnType<typeof attachmentOf>[]; next_cursor: string | null };
const path = "/api/v0/issues/issue-1/attachments";
beforeEach(async () => {
  vi.useFakeTimers();
  tab = await fixture();
  legacy = watchLegacyFileTraffic(tab);
  page = { data: [attachmentOf("file-a")], next_cursor: null };
  core = (call) => call.answer(json(200, tab.issue));
  tab.nerve.respond = (call) => {
    if (call.path === "/api/v0/issues/issue-1" && call.method === "GET") core(call);
    else if (call.path === path) call.answer(json(200, page));
    else if (call.path.endsWith("/complete"))
      call.answer(
        json(200, { ...tab.assets.get("asset-1"), state: "uploaded", is_bound: true, width: null, height: null })
      );
    else if (call.path === "/api/v0/assets") tab.answer(call);
    else if (call.method === "GET") call.answer(json(200, { data: [], next_cursor: null }));
  };
});
afterEach(async () => {
  const leaks = legacy.leaks();
  await tab?.dispose();
  expect(leaks).toEqual([]);
});
type Kind = "detail" | "peek";
async function render(kind: Kind, strict = false) {
  if (kind === "peek")
    tab.app.issue.issueDetail.setPeekIssue({ workspaceSlug: "ws", projectId: "A", issueId: tab.issue.id });
  const content = (
    <SWRConfig value={{ provider: () => new Map() }}>
      {kind === "detail" ? (
        <IssueDetailRoot workspaceSlug="ws" projectId="A" issueId={tab.issue.id} />
      ) : (
        <IssuePeekOverview hostScope="files" />
      )}
    </SWRConfig>
  );
  await draw(strict ? <StrictMode>{content}</StrictMode> : content, tab.app);
  await waitForPickerDOM(() => !!titleField(), "title");
}
/** What opens and shuts the widget: its name ends in how many files there are. */
const widget = () => all("button").find((control) => control.textContent?.includes("content_files.title"));
const toggleFiles = () => click(widget());
async function openFiles() {
  await toggleFiles();
  await waitForPickerDOM(() => document.body.textContent?.includes("file-a.txt") ?? false, "files");
}
/** What the toasts have said so far. */
const said = () => toasts.map(({ message }) => message);
/** What the page says that something failed by. */
const failure = () => document.querySelector('[role="alert"]')?.textContent;
/** Which of these files the page shows. */
const shown = (...files: string[]) => files.filter((name) => document.body.textContent?.includes(name));
/** How many buttons there are that do this to a file: each is named by the file too. */
const buttonsTo = (does: string) => names("button").filter((name) => name.startsWith(does)).length;
const titleField = () => find("textbox", "issue.title.label");
const title = (value: string) => type(titleField(), value);
async function complete() {
  await tab.select([new File(["body"], "note.txt", { type: "text/plain" })]);
  await click("content_files.upload");
  await act(async () => until(() => tab.puts.length === 1, "raw upload"));
  await act(async () => tab.puts[0]!.answer(new Response(null, { status: 200 })));
  await waitForPickerDOM(() => tab.nerve.calls.some((call) => call.path.endsWith("/complete")), "complete");
}
for (const kind of ["detail", "peek"] as const) {
  it(`${kind}: complete survives pending and a failed canonical refresh, preserving title and exposing only a read retry`, async () => {
    await render(kind);
    await openFiles();
    await title("unsaved local title");
    let pending: Call | undefined;
    core = (call) => {
      pending = call;
    };
    await complete();
    await waitForPickerDOM(() => !!pending, "canonical verification");
    expect(titleField()?.value).toBe("unsaved local title");
    expect(tab.nerve.calls.filter((c) => c.method === "PATCH")).toHaveLength(0);
    await act(async () => pending!.answer(problem(503, "server_busy")));
    await waitForPickerDOM(() => document.body.textContent?.includes("errors.server_busy") ?? false, "read error");
    expect(titleField(), "withdrawn").toBeUndefined();
    core = (call) => call.answer(json(200, { ...tab.issue, attachment_count: 2 }));
    await click("common.retry");
    await waitForPickerDOM(() => !!titleField(), "fresh body");
    expect(titleField()!.value).toBe("unsaved local title");
    await settle(3000);
    expect(tab.nerve.calls.filter((c) => c.method === "PATCH")).toHaveLength(0);
    expect(tab.nerve.calls.filter((c) => c.path.endsWith("/complete"))).toHaveLength(1);
    expect(tab.nerve.to("/api/v0/assets")).toHaveLength(1);
  });
  it(`${kind}: a confirmed upload and deletion show in the widget, which stays and has the focus after each`, async () => {
    await render(kind);
    await openFiles();
    const picker = document.querySelector('input[type="file"]');
    page = { data: [attachmentOf("file-a"), attachmentOf("uploaded")], next_cursor: null };
    await complete();
    await waitForPickerDOM(() => document.body.textContent?.includes("uploaded.txt") ?? false, "the file uploaded");
    await waitForPickerDOM(() => document.activeElement === picker, "picker");
    await click("content_files.remove file-a.txt");
    await waitForPickerDOM(() => !!dialog(), "dialog");
    await click("content_files.confirm_delete");
    await act(async () => until(() => tab.nerve.to("/api/v0/assets/file-a").length === 1, "delete"));
    page = { data: [attachmentOf("uploaded")], next_cursor: null };
    await act(async () => tab.nerve.to("/api/v0/assets/file-a")[0]!.answer(noContent()));
    await waitForPickerDOM(() => !dialog(), "confirmed");
    await waitForPickerDOM(() => document.activeElement === button("content_files.refresh"), "refresh");
    expect(document.querySelector('input[type="file"]')).toBe(picker);
    expect(document.body.textContent).toContain("uploaded.txt");
    expect(document.body.textContent).not.toContain("file-a.txt");
  });
  it(`${kind}: a confirmed deletion leaves the focus in the widget, not on what had it before the body`, async () => {
    const before = document.body.appendChild(document.createElement("button"));
    onTestFinished(() => before.remove());
    before.focus();
    await render(kind);
    await openFiles();
    await click("content_files.remove file-a.txt");
    await waitForPickerDOM(() => !!dialog(), "dialog");
    await click("content_files.confirm_delete");
    await act(async () => until(() => tab.nerve.to("/api/v0/assets/file-a").length === 1, "delete"));
    await act(async () => tab.nerve.to("/api/v0/assets/file-a")[0]!.answer(noContent()));
    await waitForPickerDOM(() => !dialog(), "confirmed");
    await waitForPickerDOM(() => document.activeElement === button("content_files.refresh"), "refresh");
  });
  it(`${kind}: the title the user writes on in while a file is on its way keeps the focus as that ends`, async () => {
    await render(kind);
    await openFiles();
    let pending: Call | undefined;
    core = (call) => {
      pending = call;
    };
    await complete();
    await waitForPickerDOM(() => !!pending, "canonical verification");
    const field = titleField()!;
    field.focus();
    await act(async () => pending!.answer(json(200, tab.issue)));
    await settle();
    expect([titleField(), document.activeElement]).toEqual([field, field]);
    expect(document.querySelector<HTMLInputElement>('input[type="file"]')!.disabled, "free for the next").toBe(false);
  });
  it(`${kind}: an unknown deletion found gone leaves only Close, resends nothing, leaves no unknown notice and is counted`, async () => {
    const held = tab.app.issue.issues;
    held.acceptRead({ ...tab.issue, attachment_count: 1 }, tab.app.issue.captureRead());
    core = (call) => call.answer(json(200, held.held(tab.issue.id)));
    await render(kind);
    await openFiles();
    expect(widget()?.textContent).toBe("content_files.title1");
    await click("content_files.remove file-a.txt");
    await waitForPickerDOM(() => !!dialog(), "dialog");
    await click("content_files.confirm_delete");
    await act(async () => until(() => tab.nerve.to("/api/v0/assets/file-a").length === 1, "delete"));
    await act(async () => tab.nerve.to("/api/v0/assets/file-a")[0]!.fail());
    await waitForPickerDOM(() => !!document.querySelector('[role="alert"]'), "unknown");
    page = { data: [], next_cursor: null };
    core = (call) => call.answer(json(200, { ...tab.issue, attachment_count: 0 }));
    const respond = tab.nerve.respond!;
    tab.nerve.respond = (call) => {
      if (call.path === "/api/v0/assets/file-a" && call.method === "GET") call.answer(problem(404, "asset.not_found"));
      else respond(call);
    };
    await click("content_files.verify");
    await waitForPickerDOM(() => document.activeElement?.textContent === "content_files.delete_gone", "gone");
    expect(names("button", dialog())).toEqual(["close"]);
    await click("close", dialog());
    await waitForPickerDOM(() => !dialog(), "closed");
    expect(widget()?.textContent).toBe("content_files.title0");
    expect(document.body.textContent).not.toContain("content_files.unknown_delete");
    expect(said()).toEqual([]);
    expect(document.body.textContent).not.toContain("file-a.txt");
    expect(tab.nerve.to("/api/v0/assets/file-a").map((call) => call.method)).toEqual(["DELETE", "GET"]);
  });
  it(`${kind}: says once in a toast that a file is uploaded, and that one is deleted, though the read after it fails`, async () => {
    await render(kind);
    await openFiles();
    let pending: Call | undefined;
    core = (call) => {
      pending = call;
    };
    await complete();
    await waitForPickerDOM(() => !!pending, "canonical verification");
    expect(said()).toEqual(["content_files.confirmed_upload"]);
    // The picker beside the files is the next one's, and says no second time that this one has come.
    expect(document.body.textContent).toContain("content_files.phases.idle");
    expect(document.body.textContent).not.toMatch(/content_files\.phases\.ready|note\.txt/);
    await act(async () => pending!.answer(json(200, tab.issue)));
    await waitForPickerDOM(() => document.activeElement === document.querySelector('input[type="file"]'), "picker");
    await click("content_files.remove file-a.txt");
    await waitForPickerDOM(() => !!dialog(), "dialog");
    core = (call) => call.answer(problem(503, "server_busy"));
    await click("content_files.confirm_delete");
    await act(async () => until(() => tab.nerve.to("/api/v0/assets/file-a").length === 1, "delete"));
    expect(said()).toHaveLength(1);
    await act(async () => tab.nerve.to("/api/v0/assets/file-a")[0]!.answer(noContent()));
    await waitForPickerDOM(() => !titleField(), "the body withdrawn");
    expect(said()).toEqual(["content_files.confirmed_upload", "content_files.confirmed_delete"]);
  });
  it(`${kind}: neither an upload nor a deletion takes the focus again as the files are shown once more`, async () => {
    await render(kind);
    await openFiles();
    const shownOnceMore = async () => {
      await toggleFiles();
      expect([document.querySelector('input[type="file"]'), document.activeElement]).toEqual([null, document.body]);
      await openFiles();
      await settle();
      expect(document.activeElement).toBe(document.body);
    };
    await complete();
    await waitForPickerDOM(() => document.activeElement === document.querySelector('input[type="file"]'), "picker");
    await shownOnceMore();
    await click("content_files.remove file-a.txt");
    await waitForPickerDOM(() => !!dialog(), "dialog");
    await click("content_files.confirm_delete");
    await act(async () => until(() => tab.nerve.to("/api/v0/assets/file-a").length === 1, "delete"));
    await act(async () => tab.nerve.to("/api/v0/assets/file-a")[0]!.answer(noContent()));
    await waitForPickerDOM(() => document.activeElement === button("content_files.refresh"), "refresh");
    await shownOnceMore();
  });
  it.each([401, 403, 404])(
    `${kind}: canonical %i clears retained input, and a later fresh owner never revives it`,
    async (status) => {
      await render(kind);
      await openFiles();
      await title("must be cleared");
      core = (call) => call.answer(problem(status, status === 404 ? "not_found" : "forbidden"));
      await complete();
      await waitForPickerDOM(
        () =>
          status === 404
            ? tab.app.issue.verification.isMissing(tab.issue.id)
            : !!tab.app.issue.verification.getError(tab.issue.id),
        "refused owner"
      );
      core = (call) => call.answer(json(200, tab.issue));
      await act(async () => {
        await tab.app.issue.issues.refreshAuthoritative(tab.issue.id);
      });
      await waitForPickerDOM(() => !!titleField(), "new owner");
      expect(titleField()!.value).toBe(tab.issue.name);
      expect(tab.nerve.calls.filter((c) => c.method === "PATCH")).toHaveLength(0);
    }
  );
}
it("the attachment widget keeps the authoritative count of 51 while reading only the first 50 rows", async () => {
  page = {
    data: Array.from({ length: 50 }, (_, i) => attachmentOf(i === 0 ? "file-a" : `file-${i}`)),
    next_cursor: "next",
  };
  core = (call) => call.answer(json(200, { ...tab.issue, attachment_count: 51 }));
  await tab.app.issue.issues.refreshAuthoritative(tab.issue.id);
  await render("detail");
  await openFiles();
  expect(widget()?.textContent).toContain("51");
  expect(tab.nerve.to(path)).toHaveLength(1);
  expect(buttonsTo("content_files.download")).toBe(50);
  expect(button("content_files.more")).toBeDefined();
});
it("files that cannot be read again after an upload are said to be so among those there, until they are read", async () => {
  await render("detail");
  await openFiles();
  const respond = tab.nerve.respond!;
  tab.nerve.respond = (call) => (call.path === path ? call.answer(problem(503, "server_busy")) : respond(call));
  await complete();
  await waitForPickerDOM(() => !!failure(), "the failure said");
  expect([failure(), said()]).toEqual(["errors.server_busy", ["content_files.confirmed_upload"]]);
  expect(shown("file-a.txt", "uploaded.txt")).toEqual(["file-a.txt"]);
  tab.nerve.respond = respond;
  page = { data: [attachmentOf("file-a"), attachmentOf("uploaded")], next_cursor: null };
  await click("content_files.refresh");
  await waitForPickerDOM(() => shown("file-a.txt", "uploaded.txt").length === 2, "the files read");
  expect(failure()).toBeUndefined();
});
it("a busy attachment confirmation prevents the underlying peek from closing on Escape or backdrop", async () => {
  await render("peek");
  await openFiles();
  await click("content_files.remove file-a.txt");
  await waitForPickerDOM(() => !!dialog(), "dialog");
  await click("content_files.confirm_delete");
  await act(async () => until(() => tab.nerve.to("/api/v0/assets/file-a").length === 1, "delete"));
  await key("Escape");
  const backdrop = document.querySelector<HTMLElement>('[data-headlessui-state][class*="bg-backdrop"]')!;
  await act(async () => {
    backdrop.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    backdrop.click();
  });
  expect(tab.app.issue.issueDetail.peekIssue?.issueId).toBe(tab.issue.id);
  expect(dialog()).not.toBeNull();
  await act(async () => tab.nerve.to("/api/v0/assets/file-a")[0]!.answer(noContent()));
  await waitForPickerDOM(() => !dialog(), "confirmed");
  expect(tab.nerve.to("/api/v0/assets/file-a")).toHaveLength(1);
});
it("closing a peek during transfer prevents a late complete from publishing into a reopened owner", async () => {
  await render("peek");
  await openFiles();
  await tab.select([new File(["body"], "note.txt", { type: "text/plain" })]);
  await click("content_files.upload");
  await act(async () => until(() => tab.puts.length === 1, "raw upload"));
  await click("close peek");
  await render("peek");
  await act(async () => tab.puts[0]!.answer(new Response(null, { status: 200 })));
  await settle();
  expect(tab.nerve.calls.filter((c) => c.path.endsWith("/complete"))).toHaveLength(0);
  expect(said()).toEqual([]);
});
it.each(["guest", "archived"] as const)("%s can read attachments but receives no write controls", async (kind) => {
  if (kind === "guest") {
    const responder = tab.nerve.respond;
    tab.nerve.respond = undefined;
    await loadWorkspaces(tab.nerve, tab.app.workspaceRoot, [{ ...tab.workspace, role: 5 }]);
    await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [{ ...tab.project, member_role: 5 }]);
    tab.nerve.respond = responder;
  }
  core = (call) =>
    call.answer(json(200, { ...tab.issue, archived_at: kind === "archived" ? "2026-11-01T00:00:00Z" : null }));
  await tab.app.issue.issues.refreshAuthoritative(tab.issue.id);
  await draw(<IssueDetailRoot workspaceSlug="ws" projectId="A" issueId={tab.issue.id} />, tab.app);
  await openFiles();
  expect(document.querySelector('input[type="file"]')).toBeNull();
  expect(buttonsTo("content_files.remove")).toBe(0);
  expect(button("content_files.download file-a.txt")).toBeDefined();
  expect(titleField()).toBeUndefined();
});

it("StrictMode preserves local input through verification, and a changed base requires an explicit decision", async () => {
  await render("detail", true);
  await openFiles();
  await title("my pending edit");
  core = (call) => call.answer(json(200, { ...tab.issue, name: "concurrent title" }));
  await complete();
  await waitForPickerDOM(
    () => document.body.textContent?.includes("content_files.input.conflict") ?? false,
    "conflict"
  );
  expect(titleField()!.value).toBe("my pending edit");
  await settle(3000);
  expect(tab.nerve.calls.filter((c) => c.method === "PATCH")).toHaveLength(0);
  await click("content_files.input.keep");
  await waitForPickerDOM(() => tab.nerve.calls.some((c) => c.method === "PATCH"), "explicit save");
  expect(tab.nerve.calls.filter((c) => c.method === "PATCH")).toHaveLength(1);
});
it("a known title 422 survives attachment verification and is not resent by remounting", async () => {
  await render("detail");
  await openFiles();
  await title("rejected edit");
  await settle(1500);
  const patch = tab.nerve.calls.find((c) => c.method === "PATCH");
  expect(patch).toBeDefined();
  await act(async () => patch!.answer(problem(422, "validation_error")));
  await waitForPickerDOM(() => !!document.querySelector('[role="alert"]'), "title refusal");
  core = (call) => call.answer(json(200, { ...tab.issue, name: "changed elsewhere" }));
  await complete();
  await waitForPickerDOM(
    () => document.body.textContent?.includes("content_files.input.conflict") ?? false,
    "preserved refusal"
  );
  expect(titleField()!.value).toBe("rejected edit");
  expect(document.querySelector('[role="alert"]')).not.toBeNull();
  expect(find("button", "common.retry")).toBeUndefined();
  await settle(3000);
  expect(tab.nerve.calls.filter((c) => c.method === "PATCH")).toHaveLength(1);
});
it("a newly archived owner displays its canonical title while keeping local input visibly read-only", async () => {
  await render("detail");
  await openFiles();
  await title("not saved");
  core = (call) => call.answer(json(200, { ...tab.issue, archived_at: "2026-11-01T00:00:00Z" }));
  await complete();
  await waitForPickerDOM(() => !!tab.app.issue.issues.getIssueDetailById(tab.issue.id)?.archived_at, "archived owner");
  expect(titleField()).toBeUndefined();
  expect(document.body.textContent).toContain("content_files.input.read_only");
  expect(document.body.textContent).toContain(tab.issue.name);
  expect(document.body.textContent).not.toContain("not saved");
  expect(tab.nerve.calls.filter((c) => c.method === "PATCH")).toHaveLength(0);
});

it("cancel releases only its attachment dialog and Escape can then close the peek", async () => {
  await render("peek");
  await openFiles();
  await click("content_files.remove file-a.txt");
  await waitForPickerDOM(() => !!dialog(), "dialog");
  await click("cancel");
  await waitForPickerDOM(() => !dialog(), "cancelled");
  await key("Escape");
  expect(tab.app.issue.issueDetail.peekIssue).toBeUndefined();
  expect(tab.nerve.calls.filter((c) => c.method === "DELETE")).toHaveLength(0);
});

it("content dialog leases release by identity and never erase a second open dialog", () => {
  const modals = new IssueDetailModals(() => undefined);
  modals.activate();
  const first = modals.retainContentDialog();
  const second = modals.retainContentDialog();
  first();
  expect(modals.isAnyModalOpen).toBe(true);
  second();
  expect(modals.isAnyModalOpen).toBe(false);
});

/** A panel's slide, which ends as the test says. */
function slide() {
  let done!: () => void;
  const finished = new Promise<void>((resolve) => (done = resolve));
  return { done, finished };
}
// The widget alone, so that all that is registered with the stores is what it holds: its view of the work item, with the
// session, and the files read through that, with the work items' store. The panel slides for as long as the test has it, as it does on a page.
describe("what the widget holds", () => {
  /** What was registered so far, and how often each was let go of. */
  let taken: { let_go: number }[];
  let slid: ReturnType<typeof slide>;
  let modals: IssueDetailModals;
  beforeEach(async () => {
    const style = document.head.appendChild(document.createElement("style"));
    style.textContent = "* { transition-duration: 200ms }";
    onTestFinished(() => style.remove());
    vi.spyOn(Element.prototype, "scrollHeight", "get").mockReturnValue(100);
    slid = slide();
    vi.spyOn(Element.prototype, "getAnimations").mockImplementation(() => [
      { finished: slid.finished, pending: false, playState: "running" } as unknown as Animation,
    ]);
    taken = [];
    modals = new IssueDetailModals(() => undefined);
    const { issue, session } = tab.app;
    const counted =
      <T,>(take: (what: T) => () => void) =>
      (what: T) => {
        const each = { let_go: 0 };
        taken.push(each);
        const letGo = take(what);
        return () => {
          each.let_go += 1;
          letGo();
        };
      };
    const [watch, register] = [session.watchPermissions.bind(session), issue.registerResource.bind(issue)];
    vi.spyOn(session, "watchPermissions").mockImplementation(counted(watch));
    vi.spyOn(issue, "registerResource").mockImplementation(counted(register));
  });
  const show = (issueId = tab.issue.id) =>
    draw(
      <StrictMode>
        <IssueDetailModalContext.Provider value={modals}>
          <IssueAttachments issueId={issueId} disabled={false} />
        </IssueDetailModalContext.Provider>
      </StrictMode>,
      tab.app
    );
  const held = () => taken.filter((each) => each.let_go === 0).length;
  /** Whether each of the first so many registered has been let go of, once. */
  const letGoOnce = (count = taken.length) => taken.slice(0, count).every((each) => each.let_go === 1);
  const slides = async () => {
    slid.done();
    await settle();
  };

  it("nothing while it is closed, and one view and one list of files once open", async () => {
    await show();
    expect(taken).toEqual([]);
    await openFiles();
    expect(held()).toBe(2);
  });
  it("its files are there until it has slid shut, and are then let go of, once", async () => {
    await show();
    await openFiles();
    await slides();
    slid = slide();
    await toggleFiles();
    await settle();
    expect([shown("file-a.txt"), held()]).toEqual([["file-a.txt"], 2]);
    await slides();
    expect([shown("file-a.txt"), held(), letGoOnce()]).toEqual([[], 0, true]);
    // opened again, it holds others
    const before = taken.length;
    await openFiles();
    expect([held(), letGoOnce(before)]).toEqual([2, true]);
  });
  it("opened again before it has slid shut, it goes on with what it holds", async () => {
    await show();
    await openFiles();
    await slides();
    slid = slide();
    await toggleFiles();
    await settle(50);
    const before = taken.length;
    await toggleFiles();
    await slides();
    expect([shown("file-a.txt"), held(), taken.length]).toEqual([["file-a.txt"], 2, before]);
  });
  it.each(["open", "sliding shut"])("let go of at once as another work item comes, while it is %s", async (state) => {
    const other = { ...tab.issue, id: "issue-2", sequence_id: 2 };
    const respond = tab.nerve.respond!;
    tab.nerve.respond = (call) =>
      call.path === "/api/v0/issues/issue-2" ? call.answer(json(200, other)) : respond(call);
    await act(async () => tab.app.issue.issues.refreshAuthoritative(other.id));
    await show();
    await openFiles();
    await slides();
    slid = slide();
    if (state !== "open") await toggleFiles();
    const before = taken.length;
    await show(other.id);
    expect(letGoOnce(before)).toBe(true);
    expect(held()).toBe(2);
  });
  it("let go of at once as the caller's role changes, and others taken once the work item is read again", async () => {
    await show();
    await openFiles();
    const before = taken.length;
    await act(
      async () =>
        void tab.app.projectRoot.project.confirmProject(tab.project, (project) => ({ ...project, member_role: 15 }))
    );
    expect([held(), letGoOnce(before)]).toEqual([0, true]);
    await act(async () => tab.app.issue.issues.refreshAuthoritative(tab.issue.id));
    expect([held(), letGoOnce(before)]).toEqual([2, true]);
  });
  it("let go of at once as the page goes while it slides shut", async () => {
    await show();
    await openFiles();
    await slides();
    slid = slide();
    await toggleFiles();
    await takeDown();
    expect([held(), letGoOnce()]).toEqual([0, true]);
  });
});
