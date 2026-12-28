// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { beforeAll, expect, it, vi } from "vitest";
import { initPromise, setLanguage } from "@nerve/i18n";
import { Toast, dismissToast, retitleToast, setToast, TOAST_TYPE } from "@nerve/propel/toast";
import { EmojiReactionGroup } from "@nerve/propel/emoji-reaction";
import { draw, host } from "@/lib/fake-dom";
import { Tooltip } from "@nerve/propel/tooltip";

// the texts and the toasts are the app's own
vi.unmock("@nerve/i18n");
vi.unmock("@nerve/propel/toast");

beforeAll(() => initPromise);

it.each(["Close", "关闭"])("names the toast close button as %s and lets it dismiss the message", async (closeLabel) => {
  const props = { theme: "light" as const, label: "Notifications", closeLabel };
  await draw(<Toast {...props} />);
  await act(async () => {
    setToast({ type: TOAST_TYPE.SUCCESS, title: "Saved feedback" });
  });
  const button = document.body.querySelector<HTMLButtonElement>("button")!;
  expect(button).not.toBeNull();
  expect(button.getAttribute("aria-label")).toBe(closeLabel);
  await act(async () => button.click());
  await vi.waitFor(() => expect(document.body.textContent).not.toContain("Saved feedback"));
});

const shown = () => ["Going on", "Done"].filter((title) => document.body.textContent!.includes(title));
it("keeps the toast of what is going on until it is dismissed, while any other goes by itself", async () => {
  vi.useFakeTimers();
  await draw(<Toast theme="light" label="Notifications" closeLabel="Close" />);
  let going = "";
  await act(async () => {
    going = setToast({ type: TOAST_TYPE.LOADING, title: "Going on" });
    setToast({ type: TOAST_TYPE.SUCCESS, title: "Done" });
  });
  const pass = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
  expect(shown()).toEqual(["Going on", "Done"]);
  await pass(60_000);
  // its way out comes with the frames after it is told to go
  await pass(1_000);
  expect(shown()).toEqual(["Going on"]);
  await act(async () => dismissToast(going));
  await pass(1_000);
  expect(shown()).toEqual([]);
});

it("has the toast of what is going on say another thing where it is, and stay as before", async () => {
  vi.useFakeTimers();
  await draw(<Toast theme="light" label="Notifications" closeLabel="Close" />);
  let going = "";
  await act(async () => {
    going = setToast({ type: TOAST_TYPE.LOADING, title: "Going on" });
  });
  const dialog = document.querySelector('[role="dialog"]')!;
  await act(async () => retitleToast(going, "Done"));
  await act(async () => void (await vi.advanceTimersByTimeAsync(60_000)));
  expect([...document.querySelectorAll('[role="dialog"]')]).toEqual([dialog]);
  expect(dialog.textContent).toBe("Done");
});

/** What the toasts not leaving say, the newest first. */
const says = () =>
  [...document.querySelectorAll('[role="dialog"]:not([data-ending-style])')].map((toast) => toast.textContent);
it("says the same thing once at a time: at once, or again as the one before still says it", async () => {
  vi.useFakeTimers();
  await draw(<Toast theme="light" label="Notifications" closeLabel="Close" />);
  const pass = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
  const busy = { type: TOAST_TYPE.ERROR, title: "Error", message: "Busy" } as const;
  await act(async () => {
    setToast(busy);
    setToast(busy);
    setToast({ ...busy, message: "Gone" });
    setToast({ ...busy, type: TOAST_TYPE.WARNING });
    setToast(busy);
  });
  expect(says()).toEqual(["ErrorBusy", "ErrorGone", "ErrorBusy"]);
  await pass(4_000);
  const [, , first] = document.querySelectorAll('[role="dialog"]');
  await act(async () => void setToast(busy));
  expect([says(), first!.hasAttribute("data-ending-style")]).toEqual([["ErrorBusy", "ErrorBusy", "ErrorGone"], true]);
  await pass(4_000);
  expect(says(), "for as long as any other, from the last time").toEqual(["ErrorBusy"]);
  await pass(2_000);
  expect(says()).toEqual([]);
  await act(async () => void setToast(busy));
  expect(says()).toEqual(["ErrorBusy"]);
});

/** Draws the toasts, with a frame between what is done to them and what is seen. */
const drawToasts = async () => {
  vi.useFakeTimers();
  await draw(<Toast theme="light" label="Notifications" closeLabel="Close" />);
  const region = document.querySelector('[aria-label="Notifications"]')!;
  const pass = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
  const say = (title: string) => setToast({ type: TOAST_TYPE.SUCCESS, title });
  /** A dialog opens or closes, and in the same moment more is done. */
  const dialog = async (isOpen: boolean, more?: () => void) => {
    await act(async () => {
      more?.();
      document.documentElement.toggleAttribute("data-dialog-open", isOpen);
    });
    await pass(20);
  };
  return { region, pass, say, dialog, isAtTop: () => region.hasAttribute("data-from-top") };
};

it("says over a dialog what is said at the top, and leaves it there as the dialog closes, with what comes before it is gone", async () => {
  const { pass, say, dialog, isAtTop } = await drawToasts();
  await act(async () => void say("Before"));
  await pass(20);
  expect(isAtTop()).toBe(false);
  await dialog(true);
  expect(isAtTop(), "off the dialog's buttons").toBe(true);
  await dialog(false);
  expect(isAtTop(), "where it was seen").toBe(true);
  await act(async () => void say("Next"));
  await pass(20);
  expect([says(), isAtTop()]).toEqual([["Next", "Before"], true]);
  await pass(10_000);
  // the way out of the last comes with the frames after it is told to go
  await pass(1_000);
  expect([says(), isAtTop()]).toEqual([[], false]);
});

it("says at the foot what comes with the closing of a dialog that nothing was said over", async () => {
  const { say, dialog, isAtTop } = await drawToasts();
  await dialog(true);
  expect(isAtTop()).toBe(true);
  await dialog(false, () => void say("Saved"));
  expect([says(), isAtTop()]).toEqual([["Saved"], false]);
});

it("is held by a pointer that goes over it, not by one at rest that it comes under", async () => {
  const { region, pass, say } = await drawToasts();
  const mouse = (name: string) =>
    act(async () => void region.firstElementChild!.dispatchEvent(new MouseEvent(name, { bubbles: true })));
  await act(async () => void say("Comes under it"));
  await mouse("mouseover");
  await pass(6_000);
  expect(says()).toEqual([]);

  await act(async () => void say("Read"));
  await mouse("mouseover");
  await mouse("mousemove");
  await pass(60_000);
  expect(says()).toEqual(["Read"]);
  await mouse("mouseout");
  await pass(6_000);
  expect(says()).toEqual([]);
});

it("keeps two that say the same thing, and lead to different places", async () => {
  await draw(<Toast theme="light" label="Notifications" closeLabel="Close" />);
  await act(async () => {
    for (const to of ["one", "other"])
      setToast({ type: TOAST_TYPE.SUCCESS, title: "Created", actionItems: <a href={to}>{to}</a> });
  });
  expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(2);
});

it.each([
  ["en", "Ada, Bo and 4 more"],
  ["zh-CN", "Ada, Bo 和另外 4 人"],
] as const)("a reaction reports users beyond the display limit, in %s", async (language, said) => {
  await setLanguage(language);
  await draw(
    <EmojiReactionGroup
      reactions={[{ emoji: "👍", count: 6, reacted: true, users: ["Ada", "Bo", "Cal", "Di", "Eve", "Fay"] }]}
      maxDisplayUsers={2}
      addReactionLabel="Add reaction"
      showAddButton={false}
    />
  );
  const button = host.querySelector("button")!;
  expect(button).not.toBeNull();
  await act(async () => {
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }));
    button.focus();
  });
  await vi.waitFor(() => expect(document.body.textContent).toContain("Ada, Bo"));
  expect(document.body.textContent).toContain(said);
  await setLanguage("en");
});

it.each([false, true])("a reaction exposes reacted=%s as its selected state", async (reacted) => {
  await draw(
    <EmojiReactionGroup
      reactions={[{ emoji: "👍", count: 1, reacted }]}
      addReactionLabel="Add reaction"
      showAddButton={false}
    />
  );
  expect(host.querySelector("button")?.getAttribute("aria-pressed")).toBe(String(reacted));
});

it("keeps the tooltip popup role separate from its positioner and accepts block content", async () => {
  await draw(
    <Tooltip tooltipContent={<div>Reaction people</div>}>
      <button type="button" aria-describedby="existing-description">
        Reaction
      </button>
    </Tooltip>
  );
  await act(async () => {
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }));
    host.querySelector("button")!.focus();
  });
  await vi.waitFor(() => expect(document.body.textContent).toContain("Reaction people"));
  const popup = document.querySelector('[role="tooltip"]');
  expect(popup?.textContent).toBe("Reaction people");
  expect(popup?.id).toBeTruthy();
  expect(host.querySelector("button")?.getAttribute("aria-describedby")).toContain(popup!.id);
  expect(host.querySelector("button")?.getAttribute("aria-describedby")).toContain("existing-description");
  expect(document.querySelector("p div")).toBeNull();
});
