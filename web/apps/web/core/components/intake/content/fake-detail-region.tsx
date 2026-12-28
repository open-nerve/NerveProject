/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// The detail region of a project's intake page in a test of it (P5a spec 2.5–2.8; re-94 m4): a stand-in page that
// selects the work item its address names (?inboxIssueId) and gives the detail region the landing's leave, under the
// page's layout state, its stores, SWR and router real (a fake nerve; the test's SWR cache), the router a data router
// on the browser's history (createBrowserRouter, on jsdom's), as the app's is, made after the address is set to i-x's
// before each test and disposed of after it (M8 P5 spec §2.11). The test file mocks the session's modules, the
// header, the detail and the modals, whose stand-ins fixture.draw draws, and the work item's read (useIssueOperations'
// fetch), which fixture.reads holds until the test answers it. Moved out of root.test.tsx (M8 P4 spec §2.2).

import { act, createContext, useContext, type ComponentProps, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { observer } from "mobx-react";
import {
  createBrowserRouter,
  RouterProvider,
  useLocation,
  useNavigate,
  useNavigationType,
  useSearchParams,
} from "react-router";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, expect, vi } from "vitest";
import type { IssueDetail } from "@nerve/api-client";
import { until } from "@/lib/auth/fake-time";
import { toasts } from "@/lib/fake-toast";
import { IssueDetailInputContext } from "@/hooks/issue-detail/use-issue-detail-input";
import { useIntakeLanding } from "../landing";
import { IntakePageStateProvider } from "../page-state";
import { acme, detailOf, intakeTab } from "@/store/issue/intake/fake-intake";
import { loadProjects, projectOf } from "@/store/project/fake-projects";
import type { IntakeDetail } from "./detail";
import type { IntakeHeader } from "./header/root";
import type { IntakeActions } from "./header/intake-actions";
import { IntakeContentRoot } from "./root";

export type Read = { id: string; answer: (detail: IssueDetail) => void; fail: (error: unknown) => void };
export const fixture = {
  reads: [] as Read[],
  swr: [] as [fetch: unknown, config: unknown][],
  /** Draws a stand-in, by its name, for the work item of issueId, its header's actions, or its modal's submission. */
  draw: (() => null) as (name: string, issueId?: string, actions?: IntakeActions, submit?: () => unknown) => ReactNode,
};

/** The detail, drawn while its work item is held; it says whether it is inside the detail host. */
const Detail = observer(function Detail({ issueId }: Pick<ComponentProps<typeof IntakeDetail>, "issueId">) {
  const input = useContext(IssueDetailInputContext);
  return tab.app.issue.issues.getIssueDetailById(issueId) ? <p data-body={issueId} data-host={!!input} /> : null;
});
/** A header whose buttons take each action the model offers, drawn while the work item is held. */
const Header = observer(function Header({
  issueId,
  actions,
}: Pick<ComponentProps<typeof IntakeHeader>, "issueId" | "actions">) {
  const name = useContext(HeaderName);
  if (!tab.app.issue.issues.getIssueDetailById(issueId)) return null;
  return (
    <div data-header={name}>
      {actions.offered.map((action) => (
        <button key={action} type="button" onClick={() => actions.take(action)}>
          {`${name} ${action}`}
        </button>
      ))}
    </div>
  );
});
/** Which header a stand-in draws: the wide or the narrow. */
const HeaderName = createContext("");
fixture.draw = (name, issueId, actions, submit) => {
  if (name === "detail") return <Detail issueId={issueId!} />;
  if (actions)
    return (
      <HeaderName.Provider value={name}>
        <Header issueId={issueId!} actions={actions} />
      </HeaderName.Provider>
    );
  // a modal, whose one button submits it
  return (
    <div role="dialog" aria-label={name}>
      <button type="button" onClick={() => void submit?.()}>
        {`confirm ${name}`}
      </button>
    </div>
  );
};

export let tab: Awaited<ReturnType<typeof intakeTab>>;
export let host: HTMLDivElement;
let root: Root, cache: Map<string, unknown>, router: ReturnType<typeof createBrowserRouter>;
export const held: { where?: { search: string; type: string }; navigate?: ReturnType<typeof useNavigate> } = {};
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

function Page() {
  const [params] = useSearchParams();
  const location = useLocation();
  held.where = { search: location.search, type: useNavigationType() };
  held.navigate = useNavigate();
  const landing = useIntakeLanding({ list: true, first: undefined });
  const selected = params.get("inboxIssueId");
  const port = { kind: "page", neighbour: () => undefined, navigation: () => null } as const;
  return selected ? (
    <IntakeContentRoot
      workspaceSlug="acme"
      projectId="p-web"
      intakeIssueId={selected}
      selection={{ ...port, leave: landing.leave, region: landing.detail }}
    />
  ) : (
    <p data-nothing />
  );
}
const address = (id: string) => `/acme/projects/p-web/intake?currentTab=open&inboxIssueId=${id}`;

beforeEach(async () => {
  vi.useFakeTimers();
  toasts.length = 0;
  fixture.reads = [];
  fixture.swr = [];
  tab = await intakeTab();
  await loadProjects(tab.nerve, tab.app.projectRoot.project, acme, [
    projectOf("WEB", acme.id, { intake_view: true, member_role: 20 }),
  ]);
  tab.nerve.calls.length = 0;
  cache = new Map();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  window.history.replaceState(null, "", address("i-x"));
  router = createBrowserRouter([
    {
      path: "/:workspaceSlug/projects/:projectId/intake",
      element: (
        <IntakePageStateProvider>
          <Page />
        </IntakePageStateProvider>
      ),
    },
  ]);
  await act(async () =>
    root.render(
      <SWRConfig value={{ provider: () => cache as never }}>
        <RouterProvider router={router} />
      </SWRConfig>
    )
  );
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  router.dispose();
  tab.app.dispose();
  vi.useRealTimers();
});

/** The selection's read of id, once it is out (the n-th of that work item's). */
export async function readOf(id: string, n = 1) {
  await act(async () => until(() => fixture.reads.filter((read) => read.id === id).length >= n, `read ${n} of ${id}`));
  return fixture.reads.filter((read) => read.id === id)[n - 1]!;
}
export const settled = () => act(async () => void (await vi.advanceTimersByTimeAsync(50)));
export const region = () => host.querySelector<HTMLElement>('section[aria-label="intake_issue.a11y.detail"]');
export const body = () => host.querySelector<HTMLElement>("[data-body]");
export const status = () => host.querySelector('[role="status"]');
export const alert = () => host.querySelector('[role="alert"]');
export const modal = (name: string) => host.querySelector(`[role="dialog"][aria-label="${name}"]`);
export const click = (text: string) =>
  act(async () => [...host.querySelectorAll("button")].find((button) => button.textContent === text)!.click());
export const select = (id: string) => act(async () => void held.navigate!(address(id)));
export const selected = () => new URLSearchParams(held.where!.search).get("inboxIssueId");
/** The work item answered and shown. */
export async function shown(id = "i-x", n = 1) {
  (await readOf(id, n)).answer(detailOf(id.slice(2)));
  await settled();
  expect(body()?.dataset.body).toBe(id);
}
