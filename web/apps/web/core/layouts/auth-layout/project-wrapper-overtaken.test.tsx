// @vitest-environment jsdom
/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { act } from "react";
import { createRoot } from "react-dom/client";
import { SWRConfig, type Cache } from "swr";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { emptyStores, stores } from "@/hooks/store/fake-store-hooks";
import { json } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { acme, beta, web } from "@/store/fake-project-lists";
import { projectTab } from "@/store/project/fake-projects";
import { ProjectAuthWrapper } from "./project-wrapper";

// The wrapper's read of the project when another read of it overtakes it (M3 design 3.19, 7.6; v0 design 7.7): the
// project store's read that a newer one overtook gives no answer (Reconciled), and SWR keeps that as the read's
// answer, so the wrapper reads the project again, its read then the newest, and nerve's answer to it decides the
// page. The other read here is the one a work item's page makes as it opens before the project's own answer
// (issue.store.ts). The wrapper, its hook and SWR are real; the project store is real over a fake nerve that answers
// when the test says; the member's own reads (tab bar, labels, members, states, cycles, modules) are stand-ins.

type Tab = Awaited<ReturnType<typeof projectTab>>;
const held = vi.hoisted(() => ({ tab: undefined as unknown as Tab }));
vi.mock("react-router", () => ({ useParams: () => ({ workspaceSlug: "acme" }), useNavigate: () => vi.fn() }));
vi.mock("@/lib/auth/use-session", () => ({ useSession: () => ({ status: "signed-in", loginId: "one" }) }));
vi.mock("@/lib/auth/api-client", () => import("@/lib/auth/fake-tab"));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));
vi.mock("@/hooks/store/use-project", () => ({ useProject: () => held.tab.projectRoot.project }));
vi.mock("@/hooks/store/use-workspace", () => import("@/hooks/store/fake-store-hooks"));
vi.mock("@/hooks/store/use-project-preferences", () => import("@/hooks/store/fake-store-hooks"));
vi.mock("@/hooks/store/use-label", () => import("@/hooks/store/fake-store-hooks"));
vi.mock("@/hooks/store/use-member", () => import("@/hooks/store/fake-store-hooks"));
vi.mock("@/hooks/store/use-project-state", () => import("@/hooks/store/fake-store-hooks"));
vi.mock("@/hooks/store/use-cycles", () => import("@/hooks/store/fake-store-hooks"));
vi.mock("@/hooks/store/use-modules", () => import("@/hooks/store/fake-store-hooks"));

const PAGES = "the pages of the project";
let host: HTMLDivElement;
let renderer: ReturnType<typeof createRoot>;
let cache: Cache<unknown>;

beforeEach(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  emptyStores();
  stores.workspaces = [acme, beta];
  held.tab = await projectTab({ workspace: acme }, { workspace: beta });
  cache = new Map();
  host = document.createElement("div");
  document.body.append(host);
  renderer = createRoot(host);
});
afterEach(async () => {
  await act(async () => renderer.unmount());
  host.remove();
  vi.useRealTimers();
});

/** Mounts the wrapper of web, its page a paragraph, as a page of the project mounts it. */
const mount = () =>
  act(async () =>
    renderer.render(
      <SWRConfig value={{ provider: () => cache }}>
        <ProjectAuthWrapper projectId={web.id}>
          <p>{PAGES}</p>
        </ProjectAuthWrapper>
      </SWRConfig>
    )
  );
/** The reads of the project nerve was asked for, in order. */
const reads = () =>
  held.tab.nerve.calls.filter(({ method, path }) => method === "GET" && path === `/api/v0/projects/${web.id}`);
/** Waits until nerve was asked for count reads of the project. */
const asked = (count: number) => act(async () => until(() => reads().length === count, `read ${count} of the project`));
/** Nerve answers the read of the project at index with web. */
const answer = (index: number) => act(async () => reads()[index]!.answer(json(200, web)));
/** Lets three seconds of the fake time pass, past SWR's deduping window, for anything more to be sent or shown. */
const later = () => act(async () => vi.advanceTimersByTimeAsync(3_000));

it("shows the member his pages once nerve answers its read, and reads the project no more", async () => {
  await mount();
  await asked(1);
  expect(host.textContent).toBe("");
  await answer(0);
  await later();
  expect([host.textContent, reads().length]).toEqual([PAGES, 1]);
});

it("reads the project once more when another read overtook its own, and shows the member his pages on its answer", async () => {
  await mount();
  await asked(1);
  // another read of the project, made while the wrapper's is out, answers first: the wrapper's is overtaken
  const other = held.tab.projectRoot.project.fetchProject(web.id);
  await asked(2);
  await answer(1);
  expect(await act(async () => other)).toEqual(web);
  await answer(0);
  await later();
  // the overtaken read is no answer: the wrapper still shows nothing, and has read the project again
  expect([host.textContent, reads().length]).toEqual(["", 3]);
  await answer(2);
  await later();
  expect([host.textContent, reads().length]).toEqual([PAGES, 3]);
});
