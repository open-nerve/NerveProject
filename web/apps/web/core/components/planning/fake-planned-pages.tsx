/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act, useRef, type ComponentType, type ReactNode, type RefObject } from "react";
import { observable, runInAction } from "mobx";
import { observer } from "mobx-react";
import { MemoryRouter, Route, Routes, useParams } from "react-router";
import { vi } from "vitest";
import { settle } from "@/lib/fake-dom";
import { Where } from "@/components/common/fake-quick-actions";
import { heldChange, type HeldChange } from "@/lib/auth/fake-tab";
import type { PlanningDomain } from "@/lib/planning-switch";
import type { Planned } from "./planned";

// The pages of a project's cycles or modules as the quick actions of one are on them (P5a spec 2.5; P6a spec 2.6, 2.7),
// for their tests: the domain's list (those not archived), one's own page and the archive, each the page of the domain's
// host with a row for each it shows, its quick actions in it; and another page, elsewhere. The router's address is the
// test's to read and move (where, fake-quick-actions.tsx, with what a test does on the pages). fake-cycle-pages.tsx and
// fake-module-pages.tsx give the two domains'.

/**
 * A stand-in for a domain's store over its things: it gives them by id and lists them as their project's two lists do;
 * its changes (an archive, a restore, a deletion) go to nerve, which settles the last one sent when the test says
 * (answer, refuse); once answered, the store writes it, which takes the row away, then the change resolves.
 */
export function standInPlanned<T extends Planned>(things: T[]) {
  const held = observable.map(
    things.map((thing) => [thing.id, thing]),
    { deep: false }
  );
  const sent: HeldChange<void>[] = [];
  /** The thing of id once nerve has answered its change. */
  const answered = async (id: string): Promise<T> => {
    const change = heldChange<void>();
    sent.push(change);
    await change.sent;
    const thing = held.get(id);
    if (!thing) throw new Error(`${id} not found`);
    return thing;
  };
  const moved = (archived_at: string | null) =>
    vi.fn(async (id: string): Promise<T> => {
      const thing = { ...(await answered(id)), archived_at };
      runInAction(() => held.set(id, thing));
      return thing;
    });
  return {
    byId: (id: string | null | undefined) => (id ? held.get(id) : undefined),
    ids: (archived: boolean) =>
      [...held.values()].filter((thing) => (thing.archived_at !== null) === archived).map((thing) => thing.id),
    changes: {
      archive: moved("2026-11-11T09:00:00Z"),
      unarchive: moved(null),
      remove: vi.fn(async (id: string): Promise<void> => {
        await answered(id);
        runInAction(() => held.delete(id));
      }),
      /** nerve answers the change sent last. */
      answer: async () => {
        await act(async () => sent.at(-1)?.answer(undefined));
        await settle();
      },
      /** nerve refuses the change sent last, by error. */
      refuse: async (error: unknown) => {
        await act(async () => sent.at(-1)?.refuse(error));
        await settle();
      },
    },
  };
}

type OfProject = { workspaceSlug: string; projectId: string };

type Domain = {
  path: PlanningDomain;
  /** The param of its own page's address, as the app's routes name it. */
  param: string;
  /** What the store that the test gives the pages has of the domain. */
  useStore: () => Pick<ReturnType<typeof standInPlanned>, "byId" | "ids">;
  Host: ComponentType<OfProject & { children: ReactNode }>;
  QuickActions: ComponentType<OfProject & { id: string; parentRef: RefObject<HTMLElement | null> }>;
};

/** The pages of the project's cycles or modules, at path. */
export function plannedPages({ path: domain, param, useStore, Host, QuickActions }: Domain) {
  /** A row of a page: the name, and the quick actions, whose right-click menu is the row's. */
  const Row = observer(function Row({ id }: { id: string }) {
    const { workspaceSlug = "", projectId = "" } = useParams();
    const thing = useStore().byId(id);
    const ref = useRef<HTMLDivElement>(null);
    if (!thing) return null;
    return (
      <div ref={ref} data-row={id}>
        <span>{thing.name}</span>
        <QuickActions parentRef={ref} id={id} projectId={projectId} workspaceSlug={workspaceSlug} />
      </div>
    );
  });

  /** A list of the project's: those not archived, or its archive. */
  const List = observer(function List({ archived }: { archived: boolean }) {
    return useStore()
      .ids(archived)
      .map((id) => <Row key={id} id={id} />);
  });

  function OwnPage() {
    return <Row id={useParams()[param] ?? ""} />;
  }

  function Page({ children }: { children: ReactNode }) {
    const { workspaceSlug = "", projectId = "" } = useParams();
    return (
      <Host workspaceSlug={workspaceSlug} projectId={projectId}>
        {children}
      </Host>
    );
  }

  const project = ":workspaceSlug/projects/:projectId";
  const at = (path: string, page: ReactNode) => <Route path={`${project}/${path}`} element={<Page>{page}</Page>} />;
  return function Pages({ path }: { path: string }) {
    return (
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          {at(domain, <List archived={false} />)}
          {at(`${domain}/:${param}`, <OwnPage />)}
          {at(`archives/${domain}`, <List archived />)}
          <Route path="*" element={<p>elsewhere</p>} />
        </Routes>
        <Where />
      </MemoryRouter>
    );
  };
}
