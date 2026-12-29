// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */

import type { Issue, IssueCreate } from "@nerve/api-client";
import { act, useState, type ReactNode } from "react";
import type { FieldValues, UseFormProps } from "react-hook-form";
import { MemoryRouter, useNavigate } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { EIssueLayoutTypes } from "@nerve/types";
import { answerLeave, GuardedPage, isHeld, leaveQuestion } from "@/components/common/fake-held-input";
import { all, button, click, draw, escape, host, takeDown, type } from "@/lib/fake-dom";
import { type FakeNerve, json } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { IssueApiService } from "@/services/issue/issue-api.service";
import { projectOf, loadProjects } from "@/store/project/fake-projects";
import { issueOf, issueDetailOf } from "@/store/issue/fake-issues";
import { issueStoreTab } from "@/store/issue/fake-issue-tab";
import { workspaceOf, loadWorkspaces } from "@/store/workspace/fake-workspaces";
import { KeptTitles } from "./kept-titles";
import { QuickAddIssueRoot } from "./root";
import { signedIn } from "@/lib/auth/fake-tab";

const observed = vi.hoisted(() => ({
  route: { workspaceSlug: "ws", projectId: "A" },
  submissions: [] as Promise<unknown>[],
  settledToast: vi.fn(),
}));
vi.mock("react-router", async (original) => {
  const { useSyncExternalStore } = await import("react");
  return {
    ...(await original<typeof import("react-router")>()),
    useParams: () =>
      useSyncExternalStore(
        (notify) => {
          window.addEventListener("routechange", notify);
          return () => window.removeEventListener("routechange", notify);
        },
        () => observed.route
      ),
  };
});
vi.mock("react-hook-form", async (original) => {
  const real = await original<typeof import("react-hook-form")>();
  return {
    ...real,
    useForm: <T extends FieldValues>(options: UseFormProps<T>) => {
      const form = real.useForm<T>(options);
      return {
        ...form,
        handleSubmit: (...args: Parameters<typeof form.handleSubmit>) => {
          const handler = form.handleSubmit(...args);
          return (...event: Parameters<typeof handler>) => {
            const pending = handler(...event);
            observed.submissions.push(pending);
            void pending.catch(() => {});
            return pending;
          };
        },
      };
    },
  };
});
vi.mock("@nerve/propel/toast", () => ({
  TOAST_TYPE: { SUCCESS: "success", ERROR: "error" },
  setToast: observed.settledToast,
}));
vi.mock("../../create-issue-toast-action-items", () => ({ CreateIssueToastActionItems: () => null }));
const projectA = projectOf("A", "workspace", { id: "A" });
const projectB = projectOf("B", "other-workspace", { id: "B" });
vi.mock("@/hooks/store/use-project", () => ({
  useProject: () => ({
    getProjectById: (id: string) => (id === projectA.id ? projectA : id === projectB.id ? projectB : undefined),
  }),
}));

let tab: Awaited<ReturnType<typeof issueStoreTab>>;
let nerve: FakeNerve;
let api: IssueApiService;
let workspace: ReturnType<typeof workspaceOf>;
beforeEach(async () => {
  vi.useFakeTimers();
  tab = await issueStoreTab();
  nerve = tab.nerve;
  workspace = workspaceOf("ws", { id: projectA.workspace_id });
  const other = workspaceOf("other", { id: projectB.workspace_id });
  await loadWorkspaces(nerve, tab.app.workspaceRoot, [workspace, other]);
  await loadProjects(nerve, tab.app.projectRoot.project, workspace, [projectA]);
  await loadProjects(nerve, tab.app.projectRoot.project, other, [projectB]);
  nerve.calls.length = 0;
  api = new IssueApiService(nerve.client());
  observed.route = { workspaceSlug: "ws", projectId: "A" };
  observed.submissions.length = 0;
  observed.settledToast.mockClear();
  signedIn("session-A");
});
afterEach(async () => {
  await takeDown();
  tab.app.dispose();
});
const input = () => host.querySelector("input")!;
const name = (value: string) => type(input(), value);
function submit() {
  host.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
}
async function expectPending(value: string) {
  expect(input().value).toBe(value);
  expect(input().readOnly).toBe(true);
  expect(host.querySelector('[role="status"]')?.textContent).toBe("issue.adding");
  await act(async () => {
    input().dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
  });
  expect(input().value).toBe(value);
}

const createHTTP = () =>
  vi.fn(
    (project: string | null | undefined, body: IssueCreate): Promise<Issue | undefined> =>
      project ? api.create(project, body) : Promise.resolve(undefined)
  );
async function requestCount(count: number) {
  await act(async () => until(() => nerve.calls.length >= count, "quick-add HTTP"));
  expect(nerve.calls).toHaveLength(count);
}
async function answer(index: number, id: string, project = "A") {
  await act(async () => {
    nerve.calls[index]!.answer(
      json(201, {
        ...issueDetailOf(id, project),
        workspace_id: project === "A" ? projectA.workspace_id : projectB.workspace_id,
      })
    );
    await observed.submissions[index];
  });
}
/** Of a creation whose form is gone, only that nerve refused it is told, by its title: the user reads it nowhere else. */
function expectSaidByTitleOnceRefused(settling: string) {
  const said = { type: "error", title: "content_files.input.not_saved.issue", message: expect.any(String) };
  expect(observed.settledToast.mock.calls).toEqual(settling === "reject" ? [[said]] : []);
}

it.each(["resolve", "reject"])("retired session ignores late quick-add %s followers", async (settling) => {
  await draw(
    <QuickAddIssueRoot isQuickAddOpen layout={EIssueLayoutTypes.LIST} quickAddCallback={createHTTP()} />,
    tab.app
  );
  await name("First");
  await act(async () => submit());
  await requestCount(1);
  signedIn("session-B");
  await act(async () => {
    nerve.calls[0]!.answer(settling === "resolve" ? json(201, issueDetailOf("R1")) : json(403, { code: "forbidden" }));
    await observed.submissions[0];
  });
  expect(observed.settledToast).not.toHaveBeenCalled();
  expect(input().value).toBe("First");
});

it.each(Object.values(EIssueLayoutTypes))(
  "%s preserves first request owner after duplicate real RHF submit",
  async (layout) => {
    const create = createHTTP();
    await draw(
      <QuickAddIssueRoot
        isQuickAddOpen
        layout={layout}
        quickAddCallback={create}
        prePopulatedData={{ state_id: "state", label_ids: ["label"] }}
      />,
      tab.app
    );
    await name("First");
    await act(async () => {
      submit();
      submit();
      await Promise.resolve();
    });
    await requestCount(1);
    await act(async () => {
      await observed.submissions[1];
    });
    expect(nerve.calls[0]).toMatchObject({
      method: "POST",
      path: "/api/v0/projects/A/issues",
      body: { name: "First", state_id: "state", label_ids: ["label"] },
    });
    expect(create).toHaveBeenCalledTimes(1);
    expect(observed.submissions).toHaveLength(2);
    await expectPending("First");
    await answer(0, "R1");
    expect(input().value).toBe("");
    expect(input().readOnly).toBe(false);
    expect(host.querySelector('[role="status"]')).toBeNull();
  }
);

it("a press beside it closes an empty row, and leaves one that is written in, which the page holds until it is made", async () => {
  const beside = () =>
    act(async () => void document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true })));
  const field = () => host.querySelector("input");
  await draw(<QuickAddIssueRoot layout={EIssueLayoutTypes.LIST} quickAddCallback={createHTTP()} />, tab.app);
  await click("issue.new");
  expect(isHeld()).toBe(false);
  await beside();
  expect(field()).toBeNull();
  await click("issue.new");
  await name("First");
  await beside();
  expect([field()?.value, isHeld()]).toEqual(["First", true]);
  await act(async () => submit());
  await requestCount(1);
  expect(isHeld(), "it is on its way").toBe(false);
  await answer(0, "R1");
  expect([field()?.value, isHeld()]).toEqual(["", false]);
  await beside();
  expect(field()).toBeNull();
});

it("an Escape closes the row it is pressed in, written or not, and no other", async () => {
  const row = (group: string) => (
    <QuickAddIssueRoot scopeKey={group} layout={EIssueLayoutTypes.LIST} quickAddCallback={createHTTP()} />
  );
  const fields = () => [...host.querySelectorAll("input")];
  await draw(
    <>
      {row("a")}
      {row("b")}
      <button type="button">elsewhere</button>
    </>,
    tab.app
  );
  await click(all("button", host)[0]!);
  await type(fields()[0]!, "First");
  await click("issue.new");
  await escape({}, document.body);
  await escape({}, button("elsewhere"));
  expect(fields().map(({ value }) => value)).toEqual(["First", ""]);
  await escape({}, fields()[1]);
  expect(fields().map(({ value }) => value)).toEqual(["First"]);
  await escape({}, fields()[0]);
  expect(fields()).toEqual([]);
});

describe("a row drawn anew by its list, which was read again, is in another layout, or had its group closed", () => {
  const Row = ({ layout = EIssueLayoutTypes.LIST, group = "a" }) => (
    <QuickAddIssueRoot scopeKey={group} layout={layout} quickAddCallback={createHTTP()} />
  );
  /** A day's: whoever draws it says whether it is open. */
  function Day() {
    const [isOpen, setIsOpen] = useState(false);
    return (
      <QuickAddIssueRoot
        isQuickAddOpen={isOpen}
        setIsQuickAddOpen={setIsOpen}
        layout={EIssueLayoutTypes.CALENDAR}
        prePopulatedData={{ target_date: "2026-12-01" }}
        quickAddCallback={createHTTP()}
      />
    );
  }
  let show: (rows: ReactNode) => Promise<void>;
  let goTo: (path: string) => Promise<void>;
  function List({ first }: { first: ReactNode }) {
    const [rows, setRows] = useState(first);
    const navigate = useNavigate();
    goTo = (path) => act(async () => void navigate(path));
    show = (next) => act(async () => setRows(next));
    return (
      <KeptTitles>
        <button type="button">elsewhere</button>
        {rows}
      </KeptTitles>
    );
  }
  const list = (first: ReactNode) =>
    draw(
      <MemoryRouter>
        <List first={first} />
      </MemoryRouter>,
      tab.app
    );
  const fields = () => [...host.querySelectorAll("input")].map(({ value }) => value);

  it.each([
    ["the same", <Row key="1" />, <Row key="2" />],
    ["another layout's", <Row key="1" />, <Row key="2" layout={EIssueLayoutTypes.KANBAN} />],
    ["a day's", <Day key="1" />, <Day key="2" />],
  ])("%s row is open again with what was written in it, and leaves the focus where it is", async (_, first, second) => {
    await list(first);
    await click("issue.new");
    await name("First");
    await show(null);
    expect([fields(), isHeld()], "the page holds it without its row").toEqual([[], true]);
    button("elsewhere").focus();
    await show(second);
    expect([fields(), isHeld(), document.activeElement]).toEqual([["First"], true, button("elsewhere")]);
    await escape({}, input());
    expect([fields(), isHeld()], "closed, it is let go").toEqual([[], false]);
    await show(null);
    await show(first);
    expect([fields(), isHeld()]).toEqual([[], false]);
    await click("issue.new");
    expect([input().value, document.activeElement]).toEqual(["", input()]);
  });
  it("in the place of the first at once, it has it too; another group's has not", async () => {
    await list(<Row key="1" />);
    await click("issue.new");
    await name("First");
    await show(<Row key="2" />);
    expect(fields()).toEqual(["First"]);
    await show(<Row key="3" group="b" />);
    expect([fields(), isHeld()]).toEqual([[], true]);
  });
  it.each([
    ["on another page, a cycle's of the same project say", () => goTo("/ws/projects/A/cycles/next")],
    [
      "once the caller's permission in the project is another",
      () =>
        act(async () => {
          for (const projects of [[], [projectA]])
            // oxlint-disable-next-line no-await-in-loop -- one after another
            await loadProjects(nerve, tab.app.projectRoot.project, workspace, projects);
        }),
    ],
  ])("the title is kept no more %s", async (_, change) => {
    await list(<Row key="1" />);
    await click("issue.new");
    await name("First");
    await show(null);
    expect(isHeld()).toBe(true);
    await change();
    expect(isHeld()).toBe(false);
    await show(<Row key="2" />);
    expect([fields(), button("issue.new")]).toEqual([[], expect.anything()]);
  });
  it("the question about leaving stays open as its row goes and is drawn anew: the title is held all along", async () => {
    await draw(
      <GuardedPage at="/ws/projects/A/issues">
        <List first={<Row key="1" />} />
      </GuardedPage>,
      tab.app
    );
    await click("issue.new");
    await name("First");
    await goTo("/ws/projects");
    const question = leaveQuestion();
    expect(question).toBeDefined();
    await show(null);
    expect(leaveQuestion(), "without its row").toBe(question);
    await show(<Row key="2" />);
    expect(leaveQuestion(), "in another").toBe(question);
    await answerLeave("common.cancel");
    expect([fields(), isHeld()]).toEqual([["First"], true]);
  });
  it("nothing is kept of an empty row, nor of one on its way to nerve", async () => {
    await list(<Row key="1" />);
    await click("issue.new");
    await show(<Row key="2" />);
    expect(fields()).toEqual([]);
    await click("issue.new");
    await name("First");
    await act(async () => submit());
    await requestCount(1);
    await show(<Row key="3" />);
    expect([fields(), isHeld()]).toEqual([[], false]);
    await answer(0, "R1");
    expect(fields()).toEqual([]);
  });
});

it.each(["reject", "undefined"])("%s retains input for retry", async (failure) => {
  const create = createHTTP();
  if (failure === "undefined") create.mockImplementationOnce(() => Promise.resolve(undefined));
  await draw(<QuickAddIssueRoot isQuickAddOpen layout={EIssueLayoutTypes.LIST} quickAddCallback={create} />, tab.app);
  await name("First");
  await act(async () => submit());
  if (failure === "reject") {
    await requestCount(1);
    await act(async () => {
      nerve.calls[0]!.answer(json(403, { code: "forbidden" }));
      await observed.submissions[0];
    });
  } else
    await act(async () => {
      await observed.submissions[0];
    });
  expect(input().value).toBe("First");
  expect(input().readOnly).toBe(false);
  await act(async () => submit());
  await requestCount(failure === "reject" ? 2 : 1);
  await act(async () => {
    nerve.calls.at(-1)!.answer(json(201, issueDetailOf("retry")));
    await observed.submissions[1];
  });
  expect(input().value).toBe("");
});

it.each(["resolve", "reject"])("A %s cannot reset B, nor release B's pending owner", async (settling) => {
  const create = createHTTP();
  await draw(<QuickAddIssueRoot isQuickAddOpen layout={EIssueLayoutTypes.LIST} quickAddCallback={create} />, tab.app);
  await name("First");
  await act(async () => submit());
  await requestCount(1);
  await act(async () => {
    observed.route = { workspaceSlug: "other", projectId: "B" };
    window.dispatchEvent(new Event("routechange"));
  });
  expect(input().value).toBe("");
  await name("Second");
  await act(async () => submit());
  await requestCount(2);
  expect(nerve.calls.map((call) => call.path)).toEqual(["/api/v0/projects/A/issues", "/api/v0/projects/B/issues"]);
  await act(async () => {
    nerve.calls[0]!.answer(settling === "resolve" ? json(201, issueDetailOf("A1")) : json(403, { code: "forbidden" }));
    await observed.submissions[0];
  });
  expectSaidByTitleOnceRefused(settling);
  await expectPending("Second");
  await act(async () => {
    submit();
    await Promise.resolve();
  });
  await act(async () => {
    await observed.submissions[2];
  });
  expect(nerve.calls).toHaveLength(2);
  await expectPending("Second");
  await answer(1, "B1", "B");
  expect(input().value).toBe("");
});

it.each(["resolve", "reject"])("once unmounted, a late HTTP %s has no effect here", async (settling) => {
  await draw(
    <QuickAddIssueRoot isQuickAddOpen layout={EIssueLayoutTypes.LIST} quickAddCallback={createHTTP()} />,
    tab.app
  );
  await name("First");
  await act(async () => submit());
  await requestCount(1);
  await draw(null);
  await act(async () => {
    nerve.calls[0]!.answer(settling === "resolve" ? json(201, issueDetailOf("R1")) : json(403, { code: "forbidden" }));
    await observed.submissions[0];
  });
  expect(host.childElementCount).toBe(0);
  expectSaidByTitleOnceRefused(settling);
});

it("editablePrefillEmitsOnlyIssueCreateFieldsAndOmitsNullDatesAndParent", async () => {
  await draw(
    <QuickAddIssueRoot
      isQuickAddOpen
      layout={EIssueLayoutTypes.LIST}
      prePopulatedData={{ ...issueOf("local-id", projectA.id, projectA.workspace_id) }}
      quickAddCallback={createHTTP()}
    />,
    tab.app
  );
  await name("First");
  await act(async () => submit());
  await requestCount(1);
  expect(nerve.calls[0]!.body).toEqual({
    name: "First",
    state_id: "state",
    priority: "none",
    assignee_ids: [],
    label_ids: [],
  });
  await answer(0, "R1");
});
