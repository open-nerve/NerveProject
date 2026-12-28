// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { E_SORT_ORDER } from "@nerve/constants";
import { draw, host, strike, takeDown } from "@/lib/fake-dom";
import { IssueActivity } from "./root";

vi.mock("@/hooks/store/use-project", () => ({ useProject: () => ({ getProjectById: () => ({ id: "p" }) }) }));
vi.mock("./helper", () => ({ useWorkItemCommentOperations: () => ({}) }));
vi.mock("@/components/comments/comment-create", () => ({ CommentCreate: () => null }));
vi.mock("./activity-comment-root", () => ({ IssueActivityCommentRoot: () => null }));
beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
});
afterEach(async () => {
  await takeDown();
  localStorage.clear();
});
const render = () => draw(<IssueActivity workspaceSlug="ws" projectId="p" issueId="i" />);
const trigger = () => host.querySelector<HTMLButtonElement>("button[aria-expanded]")!;
const option = (key: string) =>
  [...host.querySelectorAll<HTMLButtonElement>("button[aria-pressed]")].find((item) =>
    item.textContent?.includes(`common.${key}`)
  )!;
it("filtersKeepOneChoiceAndReturnFocus with named native controls and persisted sorting", async () => {
  await render();
  expect(host.querySelector("button button")).toBeNull();
  expect(trigger().textContent).toContain("common.filters");
  await strike(trigger(), "Enter");
  expect(host.querySelectorAll('button[aria-pressed="true"]')).toHaveLength(4);
  await strike(option("updates"), " ");
  expect(option("updates").getAttribute("aria-pressed")).toBe("false");
  await strike(option("state"), "Enter");
  await strike(option("assignee"), " ");
  expect(option("comments").getAttribute("aria-disabled")).toBe("true");
  await strike(option("comments"), "Enter");
  expect(option("comments").getAttribute("aria-pressed")).toBe("true");
  expect(JSON.parse(localStorage.getItem("issue_activity_filters")!)).toEqual(["COMMENT"]);
  await strike(option("comments"), "Escape");
  expect(trigger().getAttribute("aria-expanded")).toBe("false");
  expect(document.activeElement).toBe(trigger());
  const sort = host.querySelector<HTMLButtonElement>('button[aria-label="aria_labels.toggle_sort_order"]')!;
  await strike(sort, " ");
  expect(JSON.parse(localStorage.getItem("activity_sort_order")!)).toBe(E_SORT_ORDER.DESC);
  await draw(null);
  await render();
  await strike(trigger(), " ");
  expect(host.querySelectorAll('button[aria-pressed="true"]')).toHaveLength(1);
  expect(option("comments").getAttribute("aria-pressed")).toBe("true");
  await strike(option("updates"), "Enter");
  expect(option("comments").getAttribute("aria-disabled")).toBe("false");
  await strike(option("updates"), "Escape");
  expect(document.activeElement).toBe(trigger());
  await strike(host.querySelector<HTMLButtonElement>('button[aria-label="aria_labels.toggle_sort_order"]')!, "Enter");
  expect(JSON.parse(localStorage.getItem("activity_sort_order")!)).toBe(E_SORT_ORDER.ASC);
});
