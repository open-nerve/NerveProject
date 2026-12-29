// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// What the app's two outer layouts begin anew, and when: the guard of what nerve does not have yet with each session,
// a workspace's frame, dialogs and page with each workspace. What the guard asks: components/common/leave-guard.test.tsx.
import { act, useState, type ComponentProps, type ReactNode } from "react";
import { createMemoryRouter, RouterProvider, useParams } from "react-router";
import { beforeEach, expect, it, vi } from "vitest";
import { draw, host } from "@/lib/fake-dom";
import { useLeaveSession } from "@/components/common/leave-guard";
import { heldChange } from "@/lib/auth/fake-tab";
import { track } from "@/lib/auth/fake-time";
import { UnansweredChanges } from "@/store/issue/unanswered-changes";
import WorkspaceLayout from "./[workspaceSlug]/layout";
import AppLayout from "./layout";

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
vi.mock("@/components/modals/global", () => ({ GlobalModals: () => <Mounted what="dialogs" /> }));
vi.mock("@/components/modals/workspace-dialogs", () => ({
  WorkspaceDialogs: ({ workspaceSlug }: { workspaceSlug: string }) => <Mounted what={`${workspaceSlug}'s commands'`} />,
}));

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

let router: ReturnType<typeof createMemoryRouter>;
beforeEach(() => {
  mounts = 0;
  router = createMemoryRouter(
    [
      {
        element: <AppLayout />,
        children: [
          {
            path: "/:workspaceSlug",
            element: <Workspace />,
            children: [
              { path: "settings", element: <Mounted what="settings" /> },
              { path: "*", element: <Page /> },
            ],
          },
        ],
      },
    ],
    { initialEntries: ["/acme/drafts"] }
  );
});
const session = () => ({ issue: { unanswered: new UnansweredChanges() } });
const renderIn = (stores: ReturnType<typeof session>) => draw(<RouterProvider router={router} />, stores as never);
const shown = () => [...host.querySelectorAll("p")].map((one) => one.textContent);

it("mounts the frame, the dialogs and the page of a workspace afresh as the user goes to another, not within one", async () => {
  await renderIn(session());
  const first = shown();
  expect(first).toHaveLength(4);
  await act(async () => router.navigate("/acme/projects"));
  expect(shown()).toEqual(first);
  await act(async () => router.navigate("/acme/settings"));
  expect(shown().slice(0, 3), "the settings' layout is another than its projects'").toEqual(first.slice(0, 3));
  await act(async () => router.navigate("/beta/projects"));
  expect(shown()).toHaveLength(4);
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
