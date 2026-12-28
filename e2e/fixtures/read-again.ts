/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// What the stories on reading again share (stories/issue/read-again-*.spec.ts): the project, the reads that follow a
// change, and whether what the page shows stays as they come.
import type { ElementHandle, Locator, Page, TestInfo } from "@playwright/test";

import { addProjectMembers, changeProject, inviteAndAccept, type Api } from "./api";
import { accountId, emailFor } from "./auth";
import type { recordApi } from "./cycle-pages";
import { issueListProject } from "./issue-list-page";
import type { Issue } from "./issues";
import { registerOnboarded } from "./settings-pages";
import { expect } from "./test";
import { readsSettled } from "./workspace-view-pages";

export type Recorded = ReturnType<typeof recordApi>;

/** Makes count things one after another, so that they stand in the order of their numbers, from 1. */
export async function inTurn<T>(count: number, make: (n: number) => Promise<T>): Promise<T[]> {
  const made: T[] = [];
  await Array.from({ length: count }, (_, index) => index + 1).reduce(async (previous, n) => {
    await previous;
    made.push(await make(n));
  }, Promise.resolve());
  return made;
}

/**
 * The project of the list page's stories, private; its page is another member's than the owner's, who makes what is in
 * it.
 */
export async function memberProject(api: Api, info: TestInfo) {
  const { member: owner, ...seed } = await issueListProject(api, info);
  expect((await changeProject(api, owner.token, seed.project.id, { network: 0 })).status).toBe(200);
  const email = emailFor(info, "reader");
  const { access_token: token } = await registerOnboarded(api, email);
  const member = { email, token, id: await accountId(api, token) };
  await inviteAndAccept(api, owner.token, seed.slug, member, 15);
  await addProjectMembers(api, owner.token, seed.project.id, [{ member_id: member.id, role: 15 }]);
  return { ...seed, owner, member };
}
export type MemberProject = Awaited<ReturnType<typeof memberProject>>;

/** The reads that follow a change of what hangs on the work item: the work item's own, and its timeline's. */
export const readsAfter = (issue: Issue) =>
  ["", "/activities", "/comments"].map((of) => `/api/v0/issues/${issue.id}${of}`);

/** Runs act, and waits until nerve has answered each of reads, which follow it, and page asks nothing more. */
export async function readAgain(page: Page, recorded: Recorded, reads: readonly string[], act: () => Promise<void>) {
  await Promise.all([
    ...reads.map((path) =>
      page.waitForResponse(
        (response) => response.request().method() === "GET" && new URL(response.url()).pathname === path
      )
    ),
    act(),
  ]);
  await readsSettled(recorded);
}

/** The nearest element around inner that scrolls up and down. */
export const scrollerOf = (inner: Locator) =>
  inner.evaluateHandle((element) => {
    let box = element.parentElement;
    while (box && !(/auto|scroll/.test(getComputedStyle(box).overflowY) && box.scrollHeight > box.clientHeight))
      box = box.parentElement;
    if (!box) throw new Error("nothing around it scrolls");
    return box;
  });

/** How far box is scrolled, and how much it holds, once it is at rest: what a scroll brings near is drawn by then. */
export const atRest = (box: ElementHandle<Element>) =>
  box.evaluate((element) => {
    const now = () => ({ top: element.scrollTop, left: element.scrollLeft, height: element.scrollHeight });
    const rest = async (before: ReturnType<typeof now>): Promise<ReturnType<typeof now>> => {
      await new Promise((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(resolve));
      });
      const after = now();
      return JSON.stringify(after) === JSON.stringify(before) ? after : rest(after);
    };
    return rest(now());
  });

/**
 * Follows region from now on through its every change, where a look made later would miss what came and went: the
 * function returned tells which of kept left the page, though the like of it was drawn at once, and what was shown of a
 * read: a skeleton, a spinner, or the words of one.
 */
export async function follow(
  region: Locator,
  kept: Record<string, ElementHandle<Element>>
): Promise<() => Promise<string[]>> {
  const record = await region.evaluateHandle((root, elements) => {
    const seen = new Set<string>();
    const look = (node: Node) => {
      for (const words of ["Loading", "Reading files…"]) if (node.textContent?.includes(words)) seen.add(`"${words}"`);
      if (!(node instanceof Element)) return;
      for (const [name, marks] of [
        ["a skeleton", ".animate-pulse"],
        ["a spinner", ".animate-spin"],
      ] as const)
        if (node.matches(marks) || node.querySelector(marks)) seen.add(name);
    };
    const tell = () => {
      for (const [name, element] of Object.entries(elements)) if (!element.isConnected) seen.add(`another ${name}`);
      return [...seen];
    };
    new MutationObserver((mutations) => {
      for (const { addedNodes, target, type } of mutations)
        if (type === "characterData") look(target);
        else addedNodes.forEach(look);
      tell();
    }).observe(root, { subtree: true, childList: true, characterData: true });
    return tell;
  }, kept);
  return () => record.evaluate((tell) => tell());
}
