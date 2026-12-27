// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// Several labels, people and modules picked one after another in the dropdowns of a row and of a cell of the table,
// before nerve has answered the first: each is a change of its own, only those on their way wait, one that nerve
// refuses is taken back alone, and the dropdown stays open all along. The dropdowns, the stores and HTTP are real.
import { act, createElement } from "react";
import { observer } from "mobx-react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { json, problem } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { toasts } from "@/lib/fake-toast";
import { StoreContext } from "@/lib/store-context";
import { issueDetailOf, issueStoreTab } from "@/store/issue/fake-issues";
import { loadWorkspaceMembers, membershipOf } from "@/store/member/workspace/fake-members";
import { moduleRowOf } from "@/store/planning/fake-modules";
import { labelOf, moduleOf, projectMemberOf } from "@/store/project/fake-projects";
import type { RootStore } from "@/store/root.store";
import { IssueProperties } from "./issue-layouts/properties/all-properties";
import { IssueColumn } from "./issue-layouts/spreadsheet/issue-column";

vi.mock("@/lib/auth/api-client", () => ({ tokenManager: { state: { loginId: "picks" } }, publicClient: {} }));
vi.mock("@/lib/auth/use-session", () => ({ useSession: () => ({ status: "signed-in", loginId: "picks" }) }));
vi.mock("@/lib/store-context", async () => ({
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));
vi.mock("@/hooks/use-profile-image", () => import("@/lib/fake-profile-image"));
vi.mock("@/hooks/use-platform-os", () => ({ usePlatformOS: () => ({ isMobile: false }) }));

const NAMES = ["Ann", "Bo", "Cy"];
let tab: Awaited<ReturnType<typeof issueStoreTab>>;
let host: HTMLDivElement;
let view: ReturnType<typeof createRoot>;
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
  toasts.length = 0;
  tab = await issueStoreTab();
  const { nerve, app, project, workspace } = tab;
  await loadWorkspaceMembers(
    nerve,
    app.memberRoot,
    workspace,
    NAMES.map((name) => membershipOf(name, {}, "ws"))
  );
  const listed = {
    labels: NAMES.map((name, at) => labelOf(project, name, at + 1, { id: `l-${name}` })),
    members: NAMES.map((name) => projectMemberOf(project, name)),
    modules: NAMES.map((name) => moduleRowOf(moduleOf(project, name, { id: `m-${name}` }))),
  };
  nerve.respond = (call) => {
    if (call.method !== "GET") return;
    const list = Object.entries(listed).find(([name]) => call.path.endsWith(`/${name}`));
    call.answer(json(200, { data: list?.[1] ?? [], next_cursor: null }));
  };
  app.issue.issues.acceptRead(issueDetailOf("x"), app.issue.captureRead());
  host = document.createElement("div");
  document.body.append(host);
  view = createRoot(host);
});
afterEach(async () => {
  await act(async () => view.unmount());
  host.remove();
  tab.app.dispose();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const SETS = {
  labels: { shown: "labels", name: "common.labels", ids: "label_ids", prefix: "l-" },
  assignees: { shown: "assignee", name: "common.assignees", ids: "assignee_ids", prefix: "u-" },
  modules: { shown: "modules", name: "common.modules", ids: "module_ids", prefix: "m-" },
} as const;
type Shown = (typeof SETS)[keyof typeof SETS]["shown"];
const update = (
  project: string | null,
  id: string,
  change: Parameters<typeof tab.app.issue.projectIssues.updateIssue>[3]
) => tab.app.issue.projectIssues.updateIssue("ws", project!, id, change);
const issue = () => tab.app.issue.issues.getIssueById("x")!;
const Row = observer(function Row({ shown }: { shown: Shown }) {
  return (
    <IssueProperties
      issue={issue()}
      displayProperties={{ [shown]: true }}
      isReadOnly={false}
      className=""
      activeLayout="list"
      updateIssue={update}
    />
  );
});
const Cell = observer(function Cell({ shown }: { shown: Shown }) {
  return (
    <table>
      <tbody>
        <tr>
          <IssueColumn
            issueDetail={issue()}
            displayProperties={{ [shown]: true }}
            property={shown}
            disableUserActions={false}
            updateIssue={update}
          />
        </tr>
      </tbody>
    </table>
  );
});

const pass = () => act(async () => void (await vi.advanceTimersByTimeAsync(100)));
const options = () => [...document.querySelectorAll<HTMLElement>('[role="option"]')];
/** The name an option is of: a person's follows the letter of their avatar. */
const nameOf = (option: HTMLElement) => NAMES.find((name) => option.textContent?.endsWith(name));
const those = (attribute: string) =>
  options()
    .filter((option) => option.getAttribute(attribute) === "true")
    .map(nameOf)
    .toSorted();
const press = (name: string) =>
  act(async () => {
    const option = options().find((one) => nameOf(one) === name)!;
    option.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }));
    option.click();
  });
const changes = () => tab.nerve.calls.filter(({ method }) => method === "PATCH");
const search = () => document.querySelector<HTMLInputElement>('input[role="combobox"]');

describe.each([
  ["a row", Row],
  ["a cell of the table", Cell],
])("in %s", (_where, Drawn) => {
  it.each(Object.keys(SETS) as (keyof typeof SETS)[])("%s picked one after another all count", async (set) => {
    const { shown, ids, prefix } = SETS[set];
    // a click on a row, or a card, opens its work item in the peek
    const opened = vi.fn();
    await act(async () =>
      view.render(
        <StoreContext.Provider value={tab.app}>
          <MemoryRouter initialEntries={["/ws/projects/A/issues"]}>
            <Routes>
              <Route
                path="/:workspaceSlug/projects/:projectId/issues"
                element={createElement("div", { onClick: opened }, <Drawn shown={shown} />)}
              />
            </Routes>
          </MemoryRouter>
        </StoreContext.Provider>
      )
    );
    await pass();
    await act(async () => host.querySelector<HTMLButtonElement>("button")!.click());
    await act(async () => until(() => options().length === 3, "the options"));
    const input = search()!;

    await press("Ann");
    await press("Bo");
    await pass();
    expect(
      changes().map(({ body }) => body),
      "the second waits for its turn"
    ).toEqual([{ [`add_${ids}`]: [`${prefix}Ann`] }]);
    expect(those("aria-disabled")).toEqual(["Ann", "Bo"]);
    await act(async () => changes()[0]!.answer(problem(403, "forbidden")));
    await act(async () => until(() => changes().length === 2, "the second"));
    expect([those("aria-disabled"), those("aria-selected")]).toEqual([["Bo"], []]);
    expect(toasts.map(({ message }) => message)).toEqual(["errors.forbidden"]);

    await press("Cy");
    const answer = async (at: number, names: string[]) => {
      const held = { [ids]: names.map((name) => `${prefix}${name}`) };
      const updated_at = `2026-11-0${at}T00:00:00Z`;
      await act(async () => changes()[at]!.answer(json(200, { ...issueDetailOf("x"), ...held, updated_at })));
      await pass();
    };
    await answer(1, ["Bo"]);
    expect([search(), those("aria-disabled"), those("aria-selected")]).toEqual([input, ["Cy"], ["Bo"]]);
    await answer(2, ["Bo", "Cy"]);
    expect([search(), those("aria-disabled"), those("aria-selected")]).toEqual([input, [], ["Bo", "Cy"]]);
    if (Drawn === Row) expect(opened).not.toHaveBeenCalled();
    expect(changes().map(({ body }) => body)).toEqual(NAMES.map((name) => ({ [`add_${ids}`]: [`${prefix}${name}`] })));
  });
});
