// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { IssueDetailHost } from "../detail-host";
import React, { act, useState } from "react";
import { all, draw, find, host, press, takeDown } from "@/lib/fake-dom";
import { beforeEach, afterEach, expect, it, vi } from "vitest";
import type { Issue } from "@nerve/api-client";
import type { IssuesModalProps } from "../issue-modal/modal";
import { issueDetailOf } from "@/store/issue/fake-issues";
import { issueStoreTab } from "@/store/issue/fake-issue-tab";
import { json, problem } from "@/lib/auth/fake-nerve";
import { track, until } from "@/lib/auth/fake-time";
import { RelationsCollapsibleContent } from "../issue-detail-widgets/relations/content";
import { RelationIssueListItem } from "./issue-list-item";
import { loadProjects, projectOf } from "@/store/project/fake-projects";

const binding = vi.hoisted(() => ({ tab: undefined as Awaited<ReturnType<typeof issueStoreTab>> | undefined }));
vi.mock("@/components/issues/peek-overview/use-issue-peek-overview-redirection", () => ({
  default: () => ({ handleRedirection: () => {} }),
}));
vi.mock("./properties", () => ({ RelationIssueProperty: () => null }));
vi.mock("@makeplane/propel/components/tooltip", () => ({
  Tooltip: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("@nerve/ui", () => ({
  ControlLink: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  CustomMenu: Object.assign(({ children }: { children: React.ReactNode }) => <div>{children}</div>, {
    MenuItem: ({
      children,
      onClick,
    }: {
      children: React.ReactNode;
      onClick: React.MouseEventHandler<HTMLButtonElement>;
    }) => <button onClick={onClick}>{children}</button>,
  }),
}));
vi.mock("@makeplane/propel/components/collapsible", () => ({
  Collapsible: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("./issue-list", () => ({
  RelationIssueList: ({ openRowDialog }: { openRowDialog: (kind: string, issue: Issue) => void }) => (
    <button onClick={() => openRowDialog("update", binding.tab!.app.issue.issues.getIssueById("target")!)}>
      Edit target
    </button>
  ),
}));
// The child modal boundary has its change confirmed, then closes: its parent must not make another write of that.
vi.mock("../issue-modal/modal", () => ({
  CreateUpdateIssueModal: (props: IssuesModalProps) => {
    const [error, setError] = useState(false);
    const submit = async () => {
      try {
        await binding.tab!.app.issue.writes.updateIssue(
          "target",
          () => ({ name: "Edited title" }),
          undefined,
          binding.tab!.app.issue.scope("ws", "A")
        );
        props.onClose();
      } catch {
        setError(true);
      }
    };
    return (
      <div role="dialog">
        <input aria-label="name" defaultValue="Edited title" />
        <button onClick={() => void submit()}>Save</button>
        {error && <span role="alert">refused</span>}
      </div>
    );
  },
}));
/** Draws a part of the work item source's page in its host. */
const render = (part: React.ReactNode) =>
  draw(
    <IssueDetailHost workspaceSlug="ws" projectId="A" issueId="source">
      {part}
    </IssueDetailHost>,
    binding.tab!.app
  );
beforeEach(async () => {
  vi.useFakeTimers();
  binding.tab = await issueStoreTab();
  const { app, nerve } = binding.tab;
  for (const id of ["source", "target"]) app.issue.issues.acceptRead(issueDetailOf(id), app.issue.captureRead());
  nerve.respond = (call) => {
    if (call.path.endsWith("/relations"))
      call.answer(
        json(200, {
          data: [
            {
              id: "relation",
              relation_type: "blocking",
              issue: issueDetailOf("target"),
              created_at: "2026-10-29T00:00:00Z",
            },
          ],
        })
      );
  };
  await app.issue.issueDetail.relation.fetchRelations("ws", "A", "source");
  nerve.calls.length = 0;
  await render(<RelationsCollapsibleContent workspaceSlug="ws" issueId="source" disabled={false} />);
  await act(async () => (host.querySelector("button") as HTMLButtonElement).click());
});
afterEach(async () => {
  await takeDown();
  binding.tab?.app.dispose();
});
const save = () => [...host.querySelectorAll("button")].find((button) => button.textContent === "Save")!.click();
it("the editor opened from a relation's row sends one change, and closes once it is made", async () => {
  const { nerve } = binding.tab!;
  await act(async () => save());
  expect(nerve.calls.map((call) => [call.method, call.path, call.body])).toEqual([
    ["PATCH", "/api/v0/issues/target", { name: "Edited title" }],
  ]);
  await act(async () =>
    nerve.calls[0]!.answer(
      json(200, { ...issueDetailOf("target"), name: "Edited title", updated_at: "2026-10-29T00:00:00Z" })
    )
  );
  expect(nerve.calls.filter((call) => call.method === "PATCH")).toHaveLength(1);
  expect(host.querySelector('[role="dialog"]')).toBeNull();
});
it("keeps the editor's input on a refused mutation", async () => {
  const { nerve } = binding.tab!;
  await act(async () => save());
  await act(async () => nerve.calls[0]!.answer(problem(403, "forbidden")));
  expect(host.querySelector<HTMLInputElement>("input")?.value).toBe("Edited title");
  expect(host.querySelector('[role="alert"]')?.textContent).toBe("refused");
  expect(nerve.calls).toHaveLength(1);
});
it("offers a working read-only retry when confirmed relations make endpoint details uncertain", async () => {
  const { app, nerve } = binding.tab!;
  nerve.respond = undefined;
  let saving!: Promise<void>;
  await act(async () => {
    saving = app.issue.issueDetail.relation.createRelation("ws", "A", "source", "blocking", ["target"]);
  });
  await act(async () =>
    nerve.calls[0]!.answer(
      json(200, {
        data: [
          {
            id: "relation",
            relation_type: "blocking",
            issue: issueDetailOf("target"),
            created_at: "2026-10-29T00:00:00Z",
          },
        ],
      })
    )
  );
  await act(async () => {
    nerve.to("/api/v0/issues/source")[0]!.answer(problem(500, "unavailable"));
    nerve.to("/api/v0/issues/target")[0]!.answer(problem(500, "unavailable"));
    await saving;
  });
  expect(app.issue.issues.getIssueById("source")).toBeUndefined();
  expect(host.querySelector('[role="alert"]')).not.toBeNull();
  const retry = [...host.querySelectorAll("button")].find((button) => button.textContent === "common.retry")!;
  await act(async () => retry.click());
  expect(nerve.to("/api/v0/issues/source")).toHaveLength(2);
  await act(async () => {
    nerve.to("/api/v0/issues/source")[1]!.answer(json(200, issueDetailOf("source")));
    nerve.to("/api/v0/issues/target")[1]!.answer(json(200, issueDetailOf("target")));
  });
  expect(nerve.calls.filter((call) => call.method === "POST")).toHaveLength(1);
  expect(host.querySelector('[role="alert"]')).toBeNull();
});
it("a first read that fails is said to have, with a retry that shows the relations once they are read", async () => {
  const { app, nerve } = binding.tab!;
  app.issue.issues.acceptRead(issueDetailOf("other"), app.issue.captureRead());
  nerve.respond = undefined;
  const reads = () => nerve.to("/api/v0/issues/other/relations");
  const first = track(app.issue.issueDetail.relation.fetchRelations("ws", "A", "other"));
  await until(() => reads().length === 1, "the first read");
  reads()[0]!.answer(problem(503, "server_busy"));
  await until(() => first.settled, "its failure");
  await draw(
    <IssueDetailHost workspaceSlug="ws" projectId="A" issueId="other">
      <RelationsCollapsibleContent workspaceSlug="ws" issueId="other" disabled={false} />
    </IssueDetailHost>,
    app
  );
  expect(host.textContent).toBe("errors.server_busy common.retry");
  await press("common.retry");
  const related = { id: "r", relation_type: "blocking", issue: issueDetailOf("target"), created_at: "2026-10-29" };
  await act(async () => reads()[1]!.answer(json(200, { data: [related] })));
  expect(all("alert")).toEqual([]);
  expect(find("button", "Edit target")).toBeDefined();
});
it("the actual cross-project row removes its relation in the source project's scope", async () => {
  const { app, nerve, project, workspace } = binding.tab!;
  await act(async () =>
    loadProjects(nerve, app.projectRoot.project, workspace, [project, projectOf("B", workspace.id, { id: "B" })])
  );
  nerve.respond = (call) => {
    if (call.method === "GET" && call.path.endsWith("/relations"))
      call.answer(
        json(200, {
          data: [
            {
              id: "relation-cross",
              relation_type: "blocking",
              issue: issueDetailOf("cross", "B"),
              created_at: "2026-10-29T00:00:00Z",
            },
          ],
        })
      );
    if (call.path === "/api/v0/workspaces/ws/states" || /\/projects\/B\/(members|labels)$/.test(call.path))
      call.answer(json(200, { data: [] }));
  };
  await act(async () => app.issue.issueDetail.relation.fetchRelations("ws", "A", "source"));
  nerve.calls.length = 0;
  await render(
    <RelationIssueListItem
      workspaceSlug="ws"
      issueId="source"
      relationKey="blocking"
      relationIssueId="cross"
      disabled={false}
      openRowDialog={() => {}}
    />
  );
  const button = [...host.querySelectorAll("button")].find(
    (item) => item.textContent === "common.actions.remove_relation"
  )!;
  await act(async () => button.click());
  expect(nerve.calls.map((call) => [call.method, call.path])).toEqual([
    ["DELETE", "/api/v0/issue-relations/relation-cross"],
  ]);
  await act(async () => nerve.calls[0]!.answer(problem(403, "forbidden")));
  expect(app.issue.issueDetail.relation.getRelationsByIssueId("source")?.blocking).toEqual(["cross"]);
});
