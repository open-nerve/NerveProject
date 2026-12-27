// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// What the app's two outer layouts begin anew, and when: the guard of what nerve does not have yet with each session,
// a workspace's frame, dialogs and page with each workspace. What the guard asks: components/common/leave-guard.test.tsx.
import { act, useState, type ComponentProps, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { createMemoryRouter, RouterProvider, useParams } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useLeaveSession } from "@/components/common/leave-guard";
import { heldChange } from "@/lib/auth/fake-tab";
import { track } from "@/lib/auth/fake-time";
import { StoreContext } from "@/hooks/store/store-context";
import { UnansweredChanges } from "@/store/issue/unanswered-changes";
import WorkspaceLayout from "./[workspaceSlug]/layout";
import AppLayout from "./layout";

vi.mock("@/hooks/store/store-context", async () => ({
  StoreContext: (await import("react")).createContext(undefined),
}));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
/** What it wraps, as it is. */
function through({ children }: { children: ReactNode }) {
  return children;
}
vi.mock("@/layouts/wrappers/authentication-wrapper", () => ({ AuthenticationWrapper: through }));
vi.mock("@/layouts/auth-layout/workspace-wrapper", () => ({ WorkspaceAuthWrapper: through }));
vi.mock("@/components/workspace/content-wrapper", () => ({
  WorkspaceContentWrapper: ({ children }: { children: ReactNode }) => (
    <>
      <Mounted what="frame" />
      {children}
    </>
  ),
}));
vi.mock("@/components/common/modal/global", () => ({ GlobalModals: () => <Mounted what="dialogs" /> }));

let mounts = 0;
/** Says which mount of it this is. */
function Mounted({ what }: { what: string }) {
  const [mount] = useState(() => ++mounts);
  return <p>{`${what} ${mount}`}</p>;
}
const Workspace = () => <WorkspaceLayout {...({ params: useParams() } as ComponentProps<typeof WorkspaceLayout>)} />;
let leaves: ReturnType<typeof useLeaveSession>;
function Page() {
  leaves = useLeaveSession();
  return <Mounted what="page" />;
}

let host: HTMLDivElement, root: Root;
let router: ReturnType<typeof createMemoryRouter>;
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  mounts = 0;
  host = document.createElement("div");
  root = createRoot(host);
  router = createMemoryRouter(
    [
      {
        element: <AppLayout />,
        children: [{ path: "/:workspaceSlug", element: <Workspace />, children: [{ path: "*", element: <Page /> }] }],
      },
    ],
    { initialEntries: ["/acme/drafts"] }
  );
});
afterEach(async () => act(async () => root.unmount()));
const session = () => ({ issue: { unanswered: new UnansweredChanges() } });
const renderIn = (stores: ReturnType<typeof session>) =>
  act(async () =>
    root.render(
      <StoreContext.Provider value={stores as never}>
        <RouterProvider router={router} />
      </StoreContext.Provider>
    )
  );
const shown = () => [...host.querySelectorAll("p")].map((one) => one.textContent);

it("mounts the frame, the dialogs and the page of a workspace afresh as the user goes to another, not within one", async () => {
  await renderIn(session());
  const first = shown();
  expect(first).toHaveLength(3);
  await act(async () => router.navigate("/acme/projects"));
  expect(shown()).toEqual(first);
  await act(async () => router.navigate("/beta/projects"));
  expect(shown()).toHaveLength(3);
  expect(shown().filter((one) => first.includes(one))).toEqual([]);
  await act(async () => router.navigate(-1));
  expect(
    shown().filter((one) => first.includes(one)),
    "back again"
  ).toEqual([]);
});

it("guards what each session has yet to be told of alone: another account waits for none of the one before", async () => {
  const mine = session();
  await renderIn(mine);
  const change = heldChange<void>();
  const counted = mine.issue.unanswered.count(() => change.sent);
  const before = track(leaves(() => undefined));
  await act(async () => undefined);
  expect(before.settled).toBe(false);
  await renderIn(session());
  expect(before.value).toBe(false);
  expect(await leaves(() => undefined)).toBe(true);
  change.answer();
  await counted;
});
