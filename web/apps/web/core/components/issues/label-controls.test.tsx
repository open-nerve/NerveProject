// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { tab, host, renderer, changed, choices, namedButton, posts, open, enter } from "./fake-issue-properties";
import { act } from "react";
import { expect, it, vi } from "vitest";
import { issueDetailOf } from "@/store/issue/fake-issues";
import { labelOf } from "@/store/project/fake-projects";
import { json } from "@/lib/auth/fake-nerve";
import { toasts } from "@/lib/fake-toast";
import { IssuePropertyLabels } from "./issue-layouts/properties/labels";
import { ModalCore, ModalTitle } from "@nerve/ui";
import { until } from "@/lib/auth/fake-time";
import { heldChange } from "@/lib/auth/fake-tab";
it.each(choices)(
  "$name opens by keyboard, positions the whole popup, selects existing labels without creating, and restores the same trigger",
  async (choice) => {
    const existing = labelOf(tab.project, "Existing", 1);
    tab.nerve.respond = (call) => {
      if (call.method === "GET" && call.path.endsWith("/labels")) call.answer(json(200, { data: [existing] }));
    };
    await act(async () => renderer.render(choice.view()));
    const trigger = host.querySelector<HTMLButtonElement>("button")!;
    expect(trigger.tabIndex).toBe(0);
    expect(host.querySelector('div[tabindex="0"]')).toBeNull();
    await act(async () => {
      trigger.focus();
      trigger.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
      await vi.advanceTimersByTimeAsync(20);
    });
    await act(async () => until(() => tab.nerve.calls.length === 1, "keyboard label directory"));
    const input = document.querySelector<HTMLInputElement>('input[role="combobox"]')!;
    expect(input).not.toBeNull();
    expect(document.activeElement).toBe(input);
    const list = document.querySelector('[role="listbox"]')!;
    expect(list.closest("[data-popper-placement]")).not.toBeNull();
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "Existing");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => {
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }));
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    });
    expect(changed).toHaveBeenCalledExactlyOnceWith([existing.id]);
    expect(posts()).toHaveLength(0);
    await act(async () => {
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
      await vi.advanceTimersByTimeAsync(50);
    });
    expect(document.querySelector('[role="listbox"]')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  }
);

it.each(choices)(
  "$name keeps outer ModalCore background isolation while searching and dismissing the inner list",
  async (choice) => {
    await act(async () =>
      renderer.render(
        <ModalCore isOpen handleClose={undefined}>
          <ModalTitle>Edit labels</ModalTitle>
          {choice.view()}
        </ModalCore>
      )
    );
    const trigger = document.querySelector<HTMLButtonElement>('[role="dialog"] button')!;
    await act(async () => {
      trigger.focus();
      trigger.click();
      await vi.advanceTimersByTimeAsync(20);
    });
    const input = document.querySelector<HTMLInputElement>('input[role="combobox"]')!;
    expect(input).not.toBeNull();
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "Search");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(host.getAttribute("aria-hidden")).toBe("true");
    expect(document.querySelector('[role="dialog"]')?.getAttribute("aria-hidden")).not.toBe("true");
    await act(async () => {
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
      await vi.advanceTimersByTimeAsync(50);
    });
    expect(document.querySelector('[role="listbox"]')).toBeNull();
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
    expect(host.getAttribute("aria-hidden")).toBe("true");
  }
);

it("the real list labels trigger names its work item and has no unnamed root Tab stop", async () => {
  await act(async () =>
    renderer.render(<IssuePropertyLabels projectId="A" value={[]} onChange={changed} issueName="Fix race" />)
  );
  const trigger = host.querySelector<HTMLButtonElement>("button")!;
  expect(trigger.getAttribute("aria-label")).toBe("common.labels: Fix race");
  expect(host.querySelector('div[tabindex="0"]')).toBeNull();
});

it.each(choices)("$name does not attach a creation from a dismissed popup to its next opening", async (choice) => {
  await open(choice);
  await enter();
  const old = posts()[0]!;
  await act(async () => {
    document
      .querySelector("input")!
      .dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    await vi.advanceTimersByTimeAsync(50);
  });
  expect(document.querySelector('[role="listbox"]')).toBeNull();
  await act(async () => {
    host.querySelector<HTMLButtonElement>("button")!.click();
    await vi.advanceTimersByTimeAsync(20);
  });
  const nextInput = document.querySelector<HTMLInputElement>("input")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(nextInput, "Next query");
    nextInput.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => {
    old.answer(json(201, labelOf(tab.project, "Old created", 1)));
    await vi.advanceTimersByTimeAsync(20);
  });
  expect(changed).not.toHaveBeenCalled();
  expect(nextInput.value).toBe("Next query");
  expect(toasts).toHaveLength(0);
  expect(document.querySelector('[role="listbox"]')).not.toBeNull();
});

it("searching a grouped child keeps its parent heading and selects that child without creating a duplicate", async () => {
  const parent = labelOf(tab.project, "Parent", 1);
  const child = labelOf(tab.project, "Needle", 2, { parent_id: parent.id });
  tab.nerve.respond = (call) => {
    if (call.method === "GET" && call.path.endsWith("/labels")) call.answer(json(200, { data: [parent, child] }));
  };
  await open(choices[0]!);
  const input = document.querySelector<HTMLInputElement>("input")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "Needle");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  expect(document.querySelector('[role="listbox"]')?.textContent).toContain("Parent");
  expect(document.querySelectorAll('[role="option"]')).toHaveLength(1);
  await act(async () => {
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }));
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
  });
  expect(changed).toHaveBeenCalledExactlyOnceWith([child.id]);
  expect(posts()).toHaveLength(0);
});

it("a refused label replacement of a row leaves the confirmed selection unchanged, and is the row's to tell", async () => {
  const existing = labelOf(tab.project, "Existing", 1);
  tab.nerve.respond = (call) => {
    if (call.method === "GET" && call.path.endsWith("/labels")) call.answer(json(200, { data: [existing] }));
  };
  changed.mockImplementation(async () => {
    throw new Error("refused label change");
  });
  await open(choices[1]!);
  const input = document.querySelector<HTMLInputElement>("input")!;
  await act(async () => {
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }));
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
  });
  expect(changed).toHaveBeenCalledExactlyOnceWith([existing.id]);
  expect(toasts).toHaveLength(0);
  expect(document.querySelector('[role="option"]')?.getAttribute("aria-selected")).toBe("false");
});

const options = () => [...document.querySelectorAll<HTMLElement>('[role="option"]')];
/** Picks the option named name as a pointer does: Headless UI's options select on the left button's mousedown. */
const press = (name: string) =>
  act(async () => {
    options()
      .find((option) => option.textContent === name)!
      .dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }));
  });
const unavailable = (controls: HTMLElement[]) => controls.map((control) => control.getAttribute("aria-disabled"));
it.each(choices.slice(0, 2))(
  "$name shows its options disabled while a selection is out, then takes the next",
  async (choice) => {
    const labels = [labelOf(tab.project, "First", 1), labelOf(tab.project, "Second", 2)];
    const write = heldChange<void>();
    changed.mockReturnValueOnce(write.sent);
    tab.nerve.respond = (call) => {
      if (call.method === "GET" && call.path.endsWith("/labels")) call.answer(json(200, { data: labels }));
    };
    await open(choice);
    await press("First");
    expect(changed).toHaveBeenCalledExactlyOnceWith([labels[0]!.id]);
    // One write at a time: while it is out the picker takes no selection, and each option says so.
    expect(unavailable(options())).toEqual(["true", "true"]);
    // The search keeps the focus, for the next one, and neither it nor the button that opened the list turns grey.
    const [search, trigger] = [document.querySelector("input")!, host.querySelector("button")!];
    expect([search.disabled, document.activeElement === search, trigger.disabled]).toEqual([false, true, false]);
    await press("Second");
    expect(changed).toHaveBeenCalledTimes(1);
    await act(async () => write.answer());
    expect(unavailable(options())).toEqual([null, null]);
    await press("Second");
    expect(changed).toHaveBeenCalledTimes(2);
    expect(changed).toHaveBeenLastCalledWith([labels[1]!.id]);
  }
);

/** The labels the picker says a change of is on its way, by their names. */
const waiting = () =>
  options()
    .filter((option) => option.getAttribute("aria-disabled") === "true")
    .map((option) => option.textContent)
    .toSorted();
/** Draws the labels of a work item which has those named its, of the project's labels, names; gives the ids of these. */
async function detailWith(names: string[], its: string[]) {
  const labels = names.map((name, at) => labelOf(tab.project, name, at + 1));
  tab.nerve.respond = (call) => {
    if (call.method === "GET" && call.path.endsWith("/labels")) call.answer(json(200, { data: labels }));
  };
  await tab.app.label.fetchProjectLabels("A");
  tab.nerve.calls.length = 0;
  const label_ids = labels.filter(({ name }) => its.includes(name)).map(({ id }) => id);
  tab.app.issue.issues.acceptRead({ ...issueDetailOf("x"), label_ids }, tab.app.issue.captureRead());
  await act(async () => renderer.render(choices[2]!.view()));
  return labels.map(({ id }) => id);
}
const openPicker = () =>
  act(async () => {
    host.querySelector<HTMLButtonElement>('button[aria-label^="common.labels"]')!.click();
    await vi.advanceTimersByTimeAsync(20);
  });
it("detail takes the next while a label's change is out, each in its turn: only what waits says so, picked or taken off", async () => {
  const [, second, third, kept] = await detailWith(["First", "Second", "Third", "Kept"], ["First", "Kept"]);
  const writes = [heldChange<void>(), heldChange<void>(), heldChange<void>()];
  for (const { sent } of writes) changed.mockReturnValueOnce(sent);
  const chip = namedButton("First");
  await act(async () => {
    chip.focus();
    chip.click();
  });
  expect([document.activeElement === chip, ...unavailable([chip, namedButton("Kept")])]).toEqual([true, "true", null]);
  await openPicker();
  expect([options().length, waiting()]).toEqual([4, ["First"]]);
  await press("First");
  await press("Third");
  await press("Third");
  await press("Second");
  expect(waiting()).toEqual(["First", "Second", "Third"]);
  expect(changed.mock.calls).toEqual([[[kept]]]);
  const answer = async (at: number) => {
    await act(async () => writes[at]!.answer());
    return waiting();
  };
  expect(await answer(0)).toEqual(["Second", "Third"]);
  expect(await answer(1)).toEqual(["Second"]);
  expect(await answer(2)).toEqual([]);
  expect(changed.mock.calls).toEqual([[[kept]], [[kept, third]], [[kept, third, second]]]);
  expect(["Kept", "Third", "Second"].map((name) => !!namedButton(name))).toEqual([true, true, true]);
});
it("detail's picker takes off a label the work item has, and once that is refused, on the next press of it", async () => {
  const [first] = await detailWith(["First", "Kept"], ["First", "Kept"]);
  const write = heldChange<void>();
  changed.mockReturnValueOnce(write.sent);
  await openPicker();
  await press("Kept");
  expect([waiting(), changed.mock.calls]).toEqual([["Kept"], [[[first]]]]);
  await act(async () => write.refuse(new Error("refused")));
  expect([waiting(), toasts.length, !!namedButton("Kept")]).toEqual([[], 1, true]);
  await press("Kept");
  expect(changed.mock.calls).toEqual([[[first]], [[first]]]);
  expect(["First", "Kept"].map((name) => !!namedButton(name))).toEqual([true, false]);
});

it("a row replacement refused after its popup closed leaves the next opening as it is", async () => {
  const existing = labelOf(tab.project, "Existing", 1);
  const write = heldChange<void>();
  changed.mockReturnValue(write.sent);
  tab.nerve.respond = (call) => {
    if (call.method === "GET" && call.path.endsWith("/labels")) call.answer(json(200, { data: [existing] }));
  };
  await open(choices[1]!);
  const input = document.querySelector<HTMLInputElement>("input")!;
  await act(async () => {
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }));
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
  });
  expect(changed).toHaveBeenCalledTimes(1);
  await act(async () => {
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    await vi.advanceTimersByTimeAsync(50);
  });
  await act(async () => {
    host.querySelector<HTMLButtonElement>("button")!.click();
    await vi.advanceTimersByTimeAsync(20);
  });
  await act(async () => write.refuse(new Error("late refusal")));
  expect(document.querySelector('[role="listbox"]')).not.toBeNull();
  expect(unavailable(options())).toEqual([null]);
});
