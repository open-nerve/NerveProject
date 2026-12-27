// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act, useState, type FormEvent, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, afterEach, describe, it, expect, vi } from "vitest";
import { CustomSelect } from "./custom-select";
import { CustomSearchSelect } from "./custom-search-select";
import { CustomMenu } from "./custom-menu";

let host: HTMLDivElement, root: ReturnType<typeof createRoot>;
const changed = vi.fn(),
  opened = vi.fn(),
  closed = vi.fn();
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  vi.spyOn(Element.prototype, "getAnimations").mockReturnValue([]);
  changed.mockClear();
  opened.mockClear();
  closed.mockClear();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
async function render(content: ReactNode) {
  await act(async () => root.render(content));
}
async function tick() {
  await act(async () => vi.advanceTimersByTimeAsync(50));
}
async function click(element: HTMLElement) {
  await act(async () => {
    element.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
    element.click();
  });
  await tick();
}
function trigger() {
  return host.querySelector<HTMLButtonElement>("button")!;
}
function option(text: string) {
  const found = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
    (item) => item.textContent === text
  );
  if (!found) throw new Error(`Missing option: ${text}`);
  return found;
}
function popup() {
  return document.querySelector('[role="listbox"], [role="menu"]');
}
function list() {
  return document.querySelector('[role="listbox"]');
}
async function type(value: string) {
  const input = document.querySelector<HTMLInputElement>('input[role="combobox"]')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
async function key(element: HTMLElement, pressed: string, keyCode = 0) {
  await act(async () =>
    element.dispatchEvent(new KeyboardEvent("keydown", { key: pressed, keyCode, bubbles: true, cancelable: true }))
  );
  await tick();
}

it.each([0, ""])(
  "preservesEmptyAndZeroSelections: %s is selected, emitted once and closes the search popup",
  async (value) => {
    await render(
      <CustomSearchSelect
        value={null}
        options={[{ value, query: "Pick", content: "Pick" }]}
        onChange={changed}
        onOpen={opened}
        onClose={closed}
        label="Select"
      />
    );
    const button = trigger();
    await click(button);
    await click(option("Pick"));
    expect(changed.mock.calls).toEqual([[value]]);
    expect(list()).toBeNull();
    expect(opened).toHaveBeenCalledTimes(1);
    expect(closed).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(button);
  }
);

it.each([null, [0]])(
  "multiSelectionStaysOpenAndReturnsAnArray from %j without mutating the caller's array",
  async (initial) => {
    const options = [
      { value: 0, query: "Zero", content: "Zero" },
      { value: 1, query: "One", content: "One" },
    ];
    function Multi() {
      const [value, setValue] = useState(initial);
      return (
        <CustomSearchSelect
          multiple
          value={value}
          options={options}
          label="Members"
          onChange={(values: number[]) => {
            changed(values);
            setValue(values);
          }}
          onOpen={opened}
          onClose={closed}
        />
      );
    }
    await render(<Multi />);
    await click(trigger());
    await click(option("One"));
    const picked = initial ? [0, 1] : [1];
    expect(changed.mock.calls).toEqual([[picked]]);
    expect(changed.mock.calls[0][0]).not.toBe(initial);
    expect(initial).toEqual(initial ? [0] : null);
    expect(list()).not.toBeNull();
    await click(option("One"));
    expect(changed.mock.calls.at(-1)).toEqual([initial ?? []]);
    expect(list()).not.toBeNull();
    expect(opened).toHaveBeenCalledTimes(1);
    expect(closed).not.toHaveBeenCalled();
  }
);

it("clearing only the search never emits a null selection or closes the popup", async () => {
  await render(
    <CustomSearchSelect
      value="one"
      options={[{ value: "one", query: "One", content: "One" }]}
      onChange={changed}
      onClose={closed}
      label="Search"
    />
  );
  await click(trigger());
  await type("missing");
  expect(document.querySelectorAll('[role="option"]')).toHaveLength(0);
  await type("");
  expect(changed).not.toHaveBeenCalled();
  expect(option("One")).not.toBeNull();
  expect(closed).not.toHaveBeenCalled();
  expect(list()).not.toBeNull();
});

it("objectSelectionReturnsTheOriginalThemeOption and nullable current selection does not transform it", async () => {
  const theme = { name: "Dark", colors: ["black", "white"] };
  await render(
    <CustomSelect value={null} label="Theme" onChange={changed}>
      <CustomSelect.Option value={theme}>Dark</CustomSelect.Option>
    </CustomSelect>
  );
  await click(trigger());
  await click(option("Dark"));
  expect(changed).toHaveBeenCalledTimes(1);
  expect(changed.mock.calls[0][0]).toBe(theme);
  expect(list()).toBeNull();
});

it.each([false, 0, ""])("CustomSelect preserves a falsy value %s without submitting its form", async (value) => {
  const submit = vi.fn();
  await render(
    <form
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <CustomSelect value={null} label="Value" onChange={changed}>
        <CustomSelect.Option value={value}>Pick</CustomSelect.Option>
      </CustomSelect>
    </form>
  );
  const button = trigger();
  await act(async () => button.focus());
  await key(button, "Enter", 229);
  expect(list()).toBeNull();
  await key(button, "Enter");
  expect(list()).not.toBeNull();
  await click(option("Pick"));
  expect(changed.mock.calls).toEqual([[value]]);
  expect(submit).not.toHaveBeenCalled();
});

it("loading, disabled options, footer, defaultOpen and query reset retain their contracts", async () => {
  const control = (options?: { value: number; query: string; content: string; disabled?: boolean }[]) => (
    <CustomSearchSelect
      value={null}
      options={options}
      label="Options"
      onChange={changed}
      defaultOpen
      loadingMessage="Loading choices"
      noResultsMessage="No choice"
      footerOption={<button type="button">Footer</button>}
      onOpen={opened}
      onClose={closed}
    />
  );
  await render(control());
  await tick();
  expect(list()?.textContent).toContain("Loading choices");
  expect(list()?.textContent).toContain("Footer");
  await render(control([{ value: 0, query: "Disabled", content: "Disabled", disabled: true }]));
  await click(option("Disabled"));
  expect(changed).not.toHaveBeenCalled();
  await type("absent");
  expect(list()?.textContent).toContain("No choice");
  const input = document.querySelector<HTMLInputElement>('input[role="combobox"]')!;
  await key(input, "Escape", 229);
  expect(list()).not.toBeNull();
  await key(input, "Escape");
  expect(list()).toBeNull();
  await click(trigger());
  expect(option("Disabled")).not.toBeNull();
  expect(opened).toHaveBeenCalledTimes(2);
  expect(closed).toHaveBeenCalledTimes(1);
});

it.each([
  { mode: "one value", chosen: undefined },
  { mode: "several values, to pick it", chosen: [] },
  { mode: "several values, to take it off", chosen: [0] },
])("Enter leaves alone an option disabled while the keyboard is on it: $mode", async ({ chosen }) => {
  const control = (disabled: boolean) => {
    const options = [
      { value: 1, query: "One", content: "One" },
      { value: 0, query: "Zero", content: "Zero", disabled },
    ];
    return chosen ? (
      <CustomSearchSelect multiple value={chosen} options={options} label="Members" onChange={changed} />
    ) : (
      <CustomSearchSelect value={null} options={options} label="Members" onChange={changed} />
    );
  };
  await render(control(false));
  await click(trigger());
  const input = document.querySelector<HTMLInputElement>('input[role="combobox"]')!;
  await key(input, "ArrowDown");
  await key(input, "ArrowDown");
  await render(control(true));
  expect(input.getAttribute("aria-activedescendant")).toBe(option("Zero").id);
  await key(input, "Enter");
  expect(changed).not.toHaveBeenCalled();
  expect(list()).not.toBeNull();
  await key(input, "ArrowUp");
  await key(input, "Enter");
  expect(changed.mock.calls).toEqual([[chosen ? [...chosen, 1] : 1]]);
});

it("a menu's opening notification has no arguments and its item receives the clicked button event", async () => {
  let eventTarget: HTMLButtonElement | null = null;
  await render(
    <CustomMenu label="Menu" menuButtonOnClick={opened}>
      <CustomMenu.MenuItem
        onClick={(event) => {
          eventTarget = event.currentTarget;
          changed(event.type);
        }}
      >
        Action
      </CustomMenu.MenuItem>
    </CustomMenu>
  );
  await click(trigger());
  const button = document.querySelector<HTMLButtonElement>('[role="menuitem"]')!;
  await click(button);
  expect(opened.mock.calls).toEqual([[]]);
  expect(changed.mock.calls).toEqual([["click"]]);
  expect(eventTarget).toBe(button);
});

// A change picked in it is on its way: it takes no other, says so, and keeps the keyboard's focus, which the native
// disabled would take from it.
describe("while busy", () => {
  const options = [
    { value: 0, query: "Zero", content: "Zero" },
    { value: 1, query: "One", content: "One" },
  ];
  const kinds = {
    select: (busy: boolean) => (
      <CustomSelect value={0} label="Pick" onChange={changed} busy={busy}>
        <CustomSelect.Option value={1}>One</CustomSelect.Option>
      </CustomSelect>
    ),
    "select by its caller's button": (busy: boolean) => (
      <CustomSelect value={0} customButton="Pick" onChange={changed} busy={busy}>
        <CustomSelect.Option value={1}>One</CustomSelect.Option>
      </CustomSelect>
    ),
    "search select": (busy: boolean) => (
      <CustomSearchSelect value={0} options={options} label="Pick" onChange={changed} busy={busy} />
    ),
    "search select by its caller's button": (busy: boolean) => (
      <CustomSearchSelect value={0} options={options} customButton="Pick" onChange={changed} busy={busy} />
    ),
    menu: (busy: boolean) => (
      <CustomMenu label="Pick" busy={busy}>
        <CustomMenu.MenuItem onClick={changed}>One</CustomMenu.MenuItem>
      </CustomMenu>
    ),
    "menu by its caller's button": (busy: boolean) => (
      <CustomMenu customButton="Pick" busy={busy}>
        <CustomMenu.MenuItem onClick={changed}>One</CustomMenu.MenuItem>
      </CustomMenu>
    ),
    "menu of dots": (busy: boolean) => (
      <CustomMenu ellipsis busy={busy}>
        <CustomMenu.MenuItem onClick={changed}>One</CustomMenu.MenuItem>
      </CustomMenu>
    ),
  };
  /** What the button says of itself to a screen reader, and by the pointer. */
  const says = () => {
    const button = trigger();
    return [button.disabled, button.getAttribute("aria-disabled"), button.getAttribute("aria-busy")];
  };
  it.each(Object.keys(kinds) as (keyof typeof kinds)[])("a %s opens nothing, and keeps the focus", async (kind) => {
    const submit = vi.fn((event: FormEvent) => event.preventDefault());
    const inForm = (busy: boolean) => <form onSubmit={submit}>{kinds[kind](busy)}</form>;
    await render(inForm(false));
    expect(says()).toEqual([false, null, null]);
    trigger().focus();
    await render(inForm(true));
    expect([says(), document.activeElement]).toEqual([[false, "true", "true"], trigger()]);
    await click(trigger());
    for (const pressed of ["Enter", " ", "ArrowDown"]) {
      // oxlint-disable-next-line no-await-in-loop -- one key after the other
      await key(trigger(), pressed);
    }
    expect([popup(), submit.mock.calls.length]).toEqual([null, 0]);
    const tab = new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true });
    await act(async () => trigger().dispatchEvent(tab));
    expect(tab.defaultPrevented, "Tab moves on").toBe(false);
    await render(inForm(false));
    await click(trigger());
    expect([says(), !!popup()]).toEqual([[false, null, null], true]);
  });
  it("the open list of several values stays, its search with the focus, and takes no pick", async () => {
    const several = (busy: boolean) => (
      <CustomSearchSelect multiple value={[0]} options={options} label="Pick" onChange={changed} busy={busy} />
    );
    await render(several(false));
    await click(trigger());
    const input = document.querySelector<HTMLInputElement>('input[role="combobox"]')!;
    await key(input, "ArrowDown");
    await key(input, "ArrowDown");
    await render(several(true));
    expect([document.activeElement, input.disabled]).toEqual([input, false]);
    expect(option("One").getAttribute("aria-disabled")).toBe("true");
    await click(option("One"));
    await key(input, "Enter");
    expect([changed.mock.calls, !!list()]).toEqual([[], true]);
    await render(several(false));
    await click(option("One"));
    expect(changed.mock.calls).toEqual([[[0, 1]]]);
  });
});
