// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { tab, view, container, dragSources, mount } from "./fake-kanban";
import { act } from "react";
import { expect, it, vi } from "vitest";
import { CustomMenu } from "@nerve/ui";
import { restoreIssuePeekFocus } from "../../peek-overview/selection";

it.each(["Enter", " "])(
  "the actual card opens its menu by %s without opening peek, then returns focus",
  async (key) => {
    await mount(undefined, ({ customActionButton }) => (
      <CustomMenu customButton={customActionButton} ariaLabel="Card options">
        <CustomMenu.MenuItem>Copy</CustomMenu.MenuItem>
      </CustomMenu>
    ));
    const button = container.querySelector<HTMLButtonElement>('[aria-label="Card options"]')!;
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

it("unmounting the actual drag source releases its delete-banner state", async () => {
  await mount();
  const source = [...dragSources.values()][0];
  await act(async () => source.onDragStart!({} as never));
  expect(tab.app.issue.issueKanBanView.draggedIssueId).toBe(source.getInitialData!({} as never).id);
  await act(async () => view.render(null));
  expect(tab.app.issue.issueKanBanView.draggedIssueId).toBeUndefined();
});
it("a stale source drop cannot clear a newer drag's state", async () => {
  await mount();
  const [oldSource, newSource] = [...dragSources.values()];
  await act(async () => oldSource.onDragStart!({} as never));
  await act(async () => newSource.onDragStart!({} as never));
  await act(async () => oldSource.onDrop!({} as never));
  expect(tab.app.issue.issueKanBanView.draggedIssueId).toBe(newSource.getInitialData!({} as never).id);
  await act(async () => newSource.onDrop!({} as never));
  expect(tab.app.issue.issueKanBanView.draggedIssueId).toBeUndefined();
  await act(async () => view.render(null));
  expect(tab.app.issue.issueKanBanView.draggedIssueId).toBeUndefined();
});

it("the actual card records its own link for peek focus restoration", async () => {
  await mount();
  const link = container.querySelector<HTMLAnchorElement>('a[href*="/browse/"]')!;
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
