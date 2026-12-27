// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { observer } from "mobx-react";
import { MemoryRouter, Route, Routes } from "react-router";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { WEB_SWR_CONFIG } from "@nerve/constants";
import { FakeNerve, json } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { StoreContext } from "@/hooks/store/store-context";
import { useIntake } from "@/hooks/store/use-intake";
import { acme, countsOf } from "@/store/issue/intake/fake-intake";
import { accountOf } from "@/store/member/fake-users";
import { loadProjects, projectOf } from "@/store/project/fake-projects";
import { RootStore } from "@/store/root.store";
import { profileOf } from "@/store/user/fake-account";
import { loadWorkspaces } from "@/store/workspace/fake-workspaces";
import { useCurrentUserFetch } from "./use-current-user-fetch";
import { useIntakeCounts } from "./use-intake-counts";

// The pending work items of the caller's intakes are fetched again as the tab regains focus (M8 P5 spec §2.10; M8
// design §15 D1), with SWR real over the app's configuration, a cache of its own, and a session's stores real over a
// fake nerve that answers each read: the sidebar's count shows the new number. The account read the same page makes
// (useCurrentUserFetch), a read of the session's that does not ask for it, is not made again. SWR leaves the focus
// alone for 5 seconds after a read mounts, and fetches only past them (a strict >), so the fake clock moves well past
// them first.

vi.mock("@/lib/auth/api-client", () => ({
  tokenManager: { start: async () => {}, state: { status: "signed-in", loginId: "one" }, subscribe: () => () => {} },
  publicClient: {},
}));
vi.mock("@/hooks/store/store-context", async () => ({
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));

/** The sidebar's count of web's intake, as a page of acme shows it, beside the page's read of the account. */
const Counted = observer(function Counted() {
  useIntakeCounts();
  useCurrentUserFetch();
  const pending = useIntake().pendingCount(acme.slug, "p-web");
  return <p>{pending === undefined ? "not counted" : `${pending} pending`}</p>;
});

let nerve: FakeNerve, app: RootStore, host: HTMLDivElement, root: Root;
/** What nerve counts of web's intake, as each read is answered. */
let pending = 3;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
beforeEach(async () => {
  vi.useFakeTimers();
  nerve = new FakeNerve();
  app = new RootStore(nerve.client());
  await loadWorkspaces(nerve, app.workspaceRoot, [acme]);
  await loadProjects(nerve, app.projectRoot.project, acme, [projectOf("WEB", acme.id, { intake_view: true })]);
  nerve.calls.length = 0;
  pending = 3;
  nerve.respond = (call) => {
    if (call.path === "/api/v0/workspaces/acme/intake-counts") call.answer(json(200, countsOf({ "p-web": pending })));
    else if (call.path === "/api/v0/me") call.answer(json(200, accountOf("caller")));
    else if (call.path === "/api/v0/me/profile") call.answer(json(200, profileOf()));
  };
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  const cache = new Map();
  await act(async () =>
    root.render(
      <SWRConfig value={{ ...WEB_SWR_CONFIG, provider: () => cache }}>
        <StoreContext.Provider value={app}>
          <MemoryRouter initialEntries={["/acme/projects/p-web/issues"]}>
            <Routes>
              <Route path="/:workspaceSlug/*" element={<Counted />} />
            </Routes>
          </MemoryRouter>
        </StoreContext.Provider>
      </SWRConfig>
    )
  );
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  app.dispose();
  vi.useRealTimers();
});

/** The reads of path nerve was asked for so far. */
const reads = (path: string) => nerve.calls.filter((call) => call.method === "GET" && call.path === path);

it("fetches the intake's pending counts again as the tab shows again, past SWR's 5 seconds, and shows the new count", async () => {
  await act(async () => until(() => host.textContent === "3 pending", "the count"));
  expect(reads("/api/v0/workspaces/acme/intake-counts")).toHaveLength(1);
  expect(reads("/api/v0/me")).toHaveLength(1);

  pending = 4;
  await act(async () => vi.advanceTimersByTimeAsync(6_000));
  await act(async () => {
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(100);
  });
  expect(reads("/api/v0/workspaces/acme/intake-counts"), "the counts, read again").toHaveLength(2);
  expect(host.textContent, "the new count, shown").toBe("4 pending");
  expect(reads("/api/v0/me"), "the account, not read again").toHaveLength(1);
});
