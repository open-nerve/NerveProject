// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { draw, host, takeDown } from "@/lib/fake-dom";
import { issueStoreTab } from "@/store/issue/fake-issue-tab";
import { loadProjects } from "@/store/project/fake-projects";
import { json, problem } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { StateDropdown } from "@/components/dropdowns/state/dropdown";
import { MemberDropdown } from "@/components/dropdowns/member/dropdown";
import { IssueLabelSelect } from "./select/dropdown";
import { IssueLabelSelect as DetailLabels } from "./issue-detail/label/select/label-select";
import { LabelDropdown } from "./issue-layouts/properties/label-dropdown";

vi.mock("react-router", () => ({ useParams: () => ({ workspaceSlug: "ws" }) }));
vi.mock("@/hooks/store/user", () => ({
  useUserPermissions: () => tab.app.user.permission,
  useUser: () => ({ data: { id: "actor" } }),
}));
let tab: Awaited<ReturnType<typeof issueStoreTab>>;
beforeEach(async () => {
  vi.useFakeTimers();
  tab = await issueStoreTab();
});
afterEach(async () => {
  await takeDown();
  tab.app.dispose();
});
const noop = () => undefined;
const choices = [
  {
    name: "state",
    path: "states",
    view: () => <StateDropdown projectId="A" value={null} onChange={noop} buttonVariant="border-with-text" />,
  },
  {
    name: "member",
    path: "members",
    view: () => (
      <MemberDropdown projectId="A" value={null} multiple={false} onChange={noop} buttonVariant="border-with-text" />
    ),
  },
  { name: "modal labels", path: "labels", view: () => <IssueLabelSelect projectId="A" value={[]} onChange={noop} /> },
  {
    name: "detail labels",
    path: "labels",
    view: () => (
      <DetailLabels
        changing={new Set()}
        workspaceSlug="ws"
        projectId="A"
        issueId="x"
        values={[]}
        onSelect={async () => undefined}
        onAddLabel={async () => {
          throw new Error("Unexpected creation");
        }}
      />
    ),
  },
  {
    name: "workspace member",
    path: "workspace-members",
    view: () => <MemberDropdown value={null} multiple={false} onChange={noop} buttonVariant="border-with-text" />,
  },
  {
    name: "row labels",
    path: "labels",
    view: () => <LabelDropdown projectId="A" value={[]} onChange={noop} label="labels" />,
  },
];
/** Opens the dropdown, whose directory's read nerve answers with a problem of status and code; the read's endpoint. */
async function opened({ path, view }: (typeof choices)[number], status: number, code: string) {
  const endpoint = path === "workspace-members" ? "/api/v0/workspaces/ws/members" : `/api/v0/projects/A/${path}`;
  await draw(view(), tab.app);
  await act(async () => {
    host.querySelector<HTMLButtonElement>("button")!.click();
    await until(() => tab.nerve.calls.length === 1, "directory GET");
  });
  expect(tab.nerve.calls.map((call) => [call.method, call.path])).toEqual([["GET", endpoint]]);
  await act(async () => {
    tab.nerve.calls[0]!.answer(problem(status, code));
    await vi.advanceTimersByTimeAsync(20);
  });
  expect(document.body.textContent).not.toContain("common.loading");
  return endpoint;
}
it.each(choices)("$name shows a current directory refusal and ends loading, with no retry", async (choice) => {
  await opened(choice, 403, "forbidden");
  expect(document.body.querySelector('[role="alert"]')?.textContent?.trim()).toBe("errors.forbidden");
});
it.each(choices)(
  "$name says why its directory could not be read, ends loading and retries only GET",
  async (choice) => {
    const endpoint = await opened(choice, 503, "server_busy");
    expect(document.body.querySelector('[role="alert"]')?.textContent).toContain("errors.server_busy");
    await act(async () => {
      [...document.body.querySelectorAll("button")].find((button) => button.textContent === "common.retry")!.click();
      await until(() => tab.nerve.calls.length === 2, "retry GET");
      tab.nerve.calls[1]!.answer(json(200, { data: [] }));
      await vi.advanceTimersByTimeAsync(20);
    });
    expect(tab.nerve.calls.map((call) => [call.method, call.path])).toEqual(
      Array.from({ length: 2 }, () => ["GET", endpoint])
    );
    expect(document.body.querySelector('[role="alert"]')).toBeNull();
    expect(document.body.textContent).not.toContain("common.loading");
  }
);

it("state has a single native trigger button, so keyboard focus and hydration do not diverge", async () => {
  await draw(choices[0]!.view(), tab.app);
  expect(host.querySelectorAll("button button")).toHaveLength(0);
});

it("does not display the old directory refusal after permission loss and recovery", async () => {
  await draw(choices[0]!.view(), tab.app);
  await act(async () => {
    host.querySelector<HTMLButtonElement>("button")!.click();
    await until(() => tab.nerve.calls.length === 1, "states");
  });
  const old = tab.nerve.calls[0]!;
  await act(async () => {
    await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, []);
    await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [tab.project]);
    old.answer(problem(403, "forbidden"));
    await vi.advanceTimersByTimeAsync(20);
  });
  expect(document.body.querySelector('[role="alert"]')).toBeNull();
});

it("the background state trigger forwards native attributes without leaking private presentation props", async () => {
  const errors = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    await draw(
      <StateDropdown projectId="A" value={null} onChange={noop} buttonVariant="background-with-text" tabIndex={0} />,
      tab.app
    );
    expect(host.querySelector("button")?.tabIndex).toBe(0);
    expect(errors.mock.calls).toEqual([]);
  } finally {
    errors.mockRestore();
  }
});

it.each(["state", "member"])(
  "%s opens from its only native keyboard trigger and starts the directory read",
  async (kind) => {
    await draw(
      kind === "state" ? (
        <StateDropdown projectId="A" value={null} onChange={noop} buttonVariant="border-with-text" tabIndex={0} />
      ) : (
        <MemberDropdown
          projectId="A"
          value={null}
          multiple={false}
          onChange={noop}
          buttonVariant="border-with-text"
          tabIndex={0}
        />
      ),
      tab.app
    );
    const button = host.querySelector<HTMLButtonElement>("button")!;
    expect(button.tabIndex).toBe(0);
    expect(document.querySelectorAll("button")).toHaveLength(1);
    await act(async () => {
      button.focus();
      button.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      await until(() => tab.nerve.calls.length === 1, "keyboard directory read");
    });
    expect(tab.nerve.calls[0]!.path).toBe(`/api/v0/projects/A/${kind === "state" ? "states" : "members"}`);
  }
);

vi.mock("@/hooks/use-profile-image", () => import("@/lib/fake-profile-image"));
