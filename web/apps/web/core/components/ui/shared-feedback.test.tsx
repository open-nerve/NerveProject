// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { initPromise, setLanguage } from "@nerve/i18n";
import { Toast, dismissToast, retitleToast, setToast, TOAST_TYPE } from "@nerve/propel/toast";
import { EmojiReactionGroup } from "@nerve/propel/emoji-reaction";
import { Tooltip } from "@nerve/propel/tooltip";

let root: Root;
let host: HTMLElement;
beforeAll(() => initPromise);
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it.each(["Close", "关闭"])("names the toast close button as %s and lets it dismiss the message", async (closeLabel) => {
  const props = { theme: "light" as const, label: "Notifications", closeLabel };
  await act(async () => root.render(<Toast {...props} />));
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
  await act(async () => root.render(<Toast theme="light" label="Notifications" closeLabel="Close" />));
  let going = "";
  await act(async () => {
    going = setToast({ type: TOAST_TYPE.LOADING, title: "Going on" });
    setToast({ type: TOAST_TYPE.SUCCESS, title: "Done" });
  });
  const pass = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
  expect(shown()).toEqual(["Going on", "Done"]);
  await pass(60_000);
  expect(shown()).toEqual(["Going on"]);
  await act(async () => dismissToast(going));
  await pass(1_000);
  expect(shown()).toEqual([]);
});

it("has the toast of what is going on say another thing where it is, and stay as before", async () => {
  vi.useFakeTimers();
  await act(async () => root.render(<Toast theme="light" label="Notifications" closeLabel="Close" />));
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
  await act(async () => root.render(<Toast theme="light" label="Notifications" closeLabel="Close" />));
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

it("keeps two that say the same thing, and lead to different places", async () => {
  await act(async () => root.render(<Toast theme="light" label="Notifications" closeLabel="Close" />));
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
  await act(async () =>
    root.render(
      <EmojiReactionGroup
        reactions={[{ emoji: "👍", count: 6, reacted: true, users: ["Ada", "Bo", "Cal", "Di", "Eve", "Fay"] }]}
        maxDisplayUsers={2}
        addReactionLabel="Add reaction"
        showAddButton={false}
      />
    )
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
  await act(async () =>
    root.render(
      <EmojiReactionGroup
        reactions={[{ emoji: "👍", count: 1, reacted }]}
        addReactionLabel="Add reaction"
        showAddButton={false}
      />
    )
  );
  expect(host.querySelector("button")?.getAttribute("aria-pressed")).toBe(String(reacted));
});

it("keeps the tooltip popup role separate from its positioner and accepts block content", async () => {
  await act(async () =>
    root.render(
      <Tooltip tooltipContent={<div>Reaction people</div>}>
        <button type="button" aria-describedby="existing-description">
          Reaction
        </button>
      </Tooltip>
    )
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
