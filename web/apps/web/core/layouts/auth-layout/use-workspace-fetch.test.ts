/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Workspace } from "@nerve/api-client";
import { emptyStores, stores } from "@/hooks/store/fake-store-hooks";
import { drawnOnce } from "@/lib/fake-component";
import { refusal } from "@/lib/fake-refusal";
import { fetchHanded, handed, response } from "@/lib/fake-session-swr";
import { workspaceOf } from "@/store/workspace/fake-workspaces";

// A page of a workspace fetches what its caller may read (M3 design 3.1, 7.1), and its wrapper shows what his
// workspaces decide (8.3), with fake-session-swr.ts's stand-in for useSessionSWR and fake-store-hooks.ts's for the
// stores: the caller's list has acme alone, unless a test says otherwise.

vi.mock("@/lib/use-session-swr", () => import("@/lib/fake-session-swr"));
vi.mock("@/hooks/store/use-workspace", () => import("@/hooks/store/fake-store-hooks"));
vi.mock("@/hooks/store/use-member", () => import("@/hooks/store/fake-store-hooks"));
vi.mock("@/hooks/store/use-project", () => import("@/hooks/store/fake-store-hooks"));
vi.mock("@/hooks/store/use-project-state", () => import("@/hooks/store/fake-store-hooks"));

const { useWorkspaceFetch } = await import("./use-workspace-fetch");

const acme = workspaceOf("acme");

beforeEach(() => {
  handed.length = 0;
  response.current = {};
  emptyStores();
  stores.workspaces = [acme];
});

/** The directories' reads, which the pages inside say failed (the test below has what is in them). */
const READS = expect.any(Object);

const unreachable = new Error("nerve cannot be reached");

describe("useWorkspaceFetch", () => {
  it("fetches the caller's workspaces and, in one of his, its members, his settings, its projects, their states", async () => {
    drawnOnce(() => useWorkspaceFetch("acme"));
    expect(handed.map(([fetch]) => fetch)).toEqual([
      ["WORKSPACES"],
      ["WORKSPACE_MEMBERS", "id-acme", "acme"],
      ["WORKSPACE_PREFERENCES", "id-acme", "acme"],
      ["PROJECTS", "id-acme", "acme"],
      ["WORKSPACE_STATES", "id-acme", "acme"],
    ]);
    await fetchHanded();
    expect(stores.fetched).toEqual([
      "the workspaces",
      "the members of acme (id-acme)",
      "the settings in acme (id-acme)",
      "the projects of acme (id-acme)",
      "the states of acme (id-acme)",
    ]);
  });

  it("gives the pages inside each directory's read, for them to say one failed: none is dropped", () => {
    response.current = { error: unreachable, mutate: () => Promise.resolve() };
    const access = drawnOnce(() => useWorkspaceFetch("acme"));
    const reads = access.kind === "ready" ? Object.values(access.reads) : [];
    // each fetch but the workspaces', which decides the access
    expect(reads).toHaveLength(handed.length - 1);
    for (const read of reads) expect(read).toEqual({ error: unreachable, mutate: expect.any(Function) });
  });

  it("fetches only the caller's workspaces where the address names none of his", () => {
    drawnOnce(() => useWorkspaceFetch("elsewhere"));
    expect(handed.map(([fetch]) => fetch)).toEqual([["WORKSPACES"], null, null, null, null]);
  });

  it.each<{ when: string; workspaces: Workspace[] | undefined; error?: Error; shows: object }>([
    {
      when: "nerve cannot give the first list",
      workspaces: undefined,
      error: unreachable,
      shows: { kind: "unavailable", retry: expect.any(Function) },
    },
    {
      when: "nerve cannot give the list again, and the one held has the address's",
      workspaces: [acme],
      error: unreachable,
      shows: { kind: "ready", workspace: acme, reads: READS },
    },
    {
      when: "nerve cannot give the list again, and the one held has not the address's, which the next may",
      workspaces: [workspaceOf("beta")],
      error: unreachable,
      shows: { kind: "unavailable", retry: expect.any(Function) },
    },
    {
      when: "nerve denies him the list, though the one held has the address's",
      workspaces: [acme],
      error: refusal(403, "forbidden"),
      shows: { kind: "unavailable", retry: expect.any(Function) },
    },
    { when: "the list is not there yet", workspaces: undefined, shows: { kind: "loading" } },
    {
      when: "the list has others, not the address's",
      workspaces: [workspaceOf("beta")],
      shows: { kind: "not-found", hasWorkspaces: true },
    },
    { when: "the list has none", workspaces: [], shows: { kind: "not-found", hasWorkspaces: false } },
    { when: "the list has the address's", workspaces: [acme], shows: { kind: "ready", workspace: acme, reads: READS } },
  ])("shows the wrapper what to render when $when", ({ workspaces, error, shows }) => {
    stores.workspaces = workspaces;
    response.current = { error };
    expect(drawnOnce(() => useWorkspaceFetch("acme"))).toEqual(shows);
  });

  it("fetches the list again when the page's retry asks", () => {
    stores.workspaces = undefined;
    const mutate = vi.fn(() => Promise.resolve(undefined));
    response.current = { error: new Error("nerve cannot be reached"), mutate };
    const access = drawnOnce(() => useWorkspaceFetch("acme"));
    if (access.kind === "unavailable") access.retry();
    expect(mutate).toHaveBeenCalledOnce();
  });
});
