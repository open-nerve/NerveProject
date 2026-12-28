// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { all, allNamed, get, press } from "@/lib/fake-dom";
import { json, noContent, problem } from "@/lib/auth/fake-nerve";
import { toasts } from "@/lib/fake-toast";
import { issueDetailOf, issueLinkOf } from "@/store/issue/fake-issues";
import { clickSelection, issueSelectionTab } from "@/components/core/modals/fake-issue-selection";
import { IssueDetailHost } from "../../detail-host";
import { IssueDetailWidgets } from "../root";
import { IssueLinksCollapsibleContent } from "./content";

let tab: Awaited<ReturnType<typeof issueSelectionTab>>;
const kept = { ...issueLinkOf("kept"), url: "https://kept.test/", metadata: { title: null } };
const gone = { ...issueLinkOf("gone"), url: "https://gone.test/", metadata: { title: null } };
beforeEach(async () => {
  tab = await issueSelectionTab();
  tab.app.issue.issues.acceptRead(issueDetailOf("x"), tab.app.issue.captureRead());
});
afterEach(async () => tab.close());

const shown = () => [...document.querySelectorAll("a")].map((link) => link.getAttribute("href"));

const section = () =>
  tab.render(
    <IssueDetailHost workspaceSlug="ws" projectId="A" issueId="x">
      <IssueLinksCollapsibleContent workspaceSlug="ws" projectId="A" issueId="x" disabled={false} active />
    </IssueDetailHost>
  );

it("says that a first read has failed, with a retry that shows the links once they are read", async () => {
  tab.nerve.respond = (call) => call.answer(problem(503, "server_busy"));
  await expect(tab.app.issue.issueDetail.link.fetchLinks("ws", "A", "x")).rejects.toMatchObject({ status: 503 });
  await section();
  expect(all("alert").map(({ textContent }) => textContent)).toEqual(["errors.server_busy common.retry"]);
  tab.nerve.respond = (call) => call.answer(json(200, { data: [kept] }));
  await press("common.retry");
  expect(all("alert")).toEqual([]);
  expect(shown()).toEqual([kept.url]);
});

it("says a link is deleted once its work item is read again, with the other links in place all along", async () => {
  tab.nerve.respond = (call) => call.answer(json(200, { data: [kept, gone] }));
  await tab.app.issue.issueDetail.link.fetchLinks("ws", "A", "x");
  tab.nerve.respond = undefined;
  await section();
  const other = document.querySelector(`a[href="${kept.url}"]`);
  const menus = [...document.querySelectorAll<HTMLElement>('button[aria-haspopup="menu"]')];
  menus[1]!.id = "options";
  await clickSelection("#options");
  const remove = [...document.querySelectorAll('[role="menuitem"]')].find(
    (item) => item.textContent === "common.actions.delete"
  )!;
  await act(async () => (remove as HTMLElement).click());
  await act(async () => tab.nerve.to(`/api/v0/issue-links/${gone.id}`)[0]!.answer(noContent()));

  expect(shown(), "while the work item is read again").toEqual([kept.url]);
  expect(document.querySelector(`a[href="${kept.url}"]`)).toBe(other);
  expect(toasts).toHaveLength(0);
  await act(async () =>
    tab.nerve
      .to("/api/v0/issues/x")
      .at(-1)!
      .answer(json(200, issueDetailOf("x")))
  );
  await act(async () => vi.advanceTimersByTimeAsync(0));
  expect(toasts.map(({ message }) => message)).toEqual(["links.toasts.removed.message"]);
  expect(document.querySelector(`a[href="${kept.url}"]`)).toBe(other);
});

it("hands the focus on as the link that has it is deleted: to the link beside it, then to what adds one", async () => {
  let links = [kept, gone];
  const issue = () => ({ ...issueDetailOf("x"), link_count: links.length });
  tab.nerve.respond = (call) => {
    if (call.method === "DELETE") call.answer(noContent());
    else call.answer(json(200, call.path.endsWith("/links") ? { data: links } : issue()));
  };
  await tab.app.issue.issueDetail.link.fetchLinks("ws", "A", "x");
  tab.app.issue.issues.acceptRead(issue(), tab.app.issue.captureRead());
  await tab.render(
    <IssueDetailHost workspaceSlug="ws" projectId="A" issueId="x">
      <IssueDetailWidgets workspaceSlug="ws" projectId="A" issueId="x" disabled={false} />
    </IssueDetailHost>
  );
  const options = () => allNamed("button", "common.item_options");
  const removeLast = async () => {
    const last = options().at(-1)!;
    last.focus();
    await press(last);
    links = links.slice(0, -1);
    await press(get("menuitem", "common.actions.delete"));
  };
  await removeLast();
  expect(shown()).toEqual([kept.url]);
  expect(document.activeElement).toBe(options()[0]);
  await removeLast();
  expect(shown()).toEqual([]);
  expect(document.activeElement).toBe(get("button", "issue.add.link"));
});
