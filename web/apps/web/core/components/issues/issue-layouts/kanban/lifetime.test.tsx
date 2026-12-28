// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { tab, mount } from "./fake-kanban";
import { act } from "react";
import { expect, it, vi } from "vitest";
import { CustomMenu } from "@nerve/ui";
import { restoreIssuePeekFocus } from "../../peek-overview/selection";
import { draw, host } from "@/lib/fake-dom";
import { dragBy } from "@/lib/fake-drag";
import { deletedIssue } from "@/store/issue/fake-issue-tab";
import { cardOf } from "../fake-issue-drag";

it.each(["Enter", " "])(
  "the actual card opens its menu by %s without opening peek, then returns focus",
  async (key) => {
    await mount(undefined, ({ customActionButton }) => (
      <CustomMenu customButton={customActionButton} ariaLabel="Card options">
        <CustomMenu.MenuItem>Copy</CustomMenu.MenuItem>
      </CustomMenu>
    ));
    const button = host.querySelector<HTMLButtonElement>('[aria-label="Card options"]')!;
    await act(async () => {
      button.focus();
      button.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
      await vi.advanceTimersByTimeAsync(50);
    });
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(tab.app.issue.issueDetail.peekIssue).toBeUndefined();
    await act(async () => {
      document
        .querySelector('[role="menu"]')!
        .dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
      await vi.advanceTimersByTimeAsync(50);
    });
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(button);
  }
);

const dragged = () => tab.app.issue.issueKanBanView.draggedIssueId;
it("is no longer dragged once the card has gone from the page", async () => {
  await mount();
  await dragBy(cardOf("first"));
  expect(dragged()).toBe("first");
  await draw(null);
  expect(dragged()).toBeUndefined();
});
it("a card dragged before that goes from the page leaves the one dragged now as it is", async () => {
  await mount();
  const before = await dragBy(cardOf("a"));
  await before!.cancel();
  expect(dragged()).toBeUndefined();
  const now = await dragBy(cardOf("first"));
  await act(async () => deletedIssue(tab, "a"));
  expect(host.querySelector('[data-issue-id="a"]')).toBeNull();
  expect(dragged()).toBe("first");
  await now!.cancel();
  expect(dragged()).toBeUndefined();
});

it("the actual card records its own link for peek focus restoration", async () => {
  await mount();
  const link = host.querySelector<HTMLAnchorElement>('a[href*="/browse/"]')!;
  expect(link).not.toBeNull();
  await act(async () => link.click());
  const selected = tab.app.issue.issueDetail.peekIssue;
  expect(selected).toBeDefined();
  const other = document.createElement("button");
  document.body.append(other);
  try {
    other.focus();
    restoreIssuePeekFocus(selected);
    expect(document.activeElement).toBe(link);
  } finally {
    other.remove();
  }
});
