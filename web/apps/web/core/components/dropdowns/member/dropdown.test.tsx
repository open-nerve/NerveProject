// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// Whom a picker of a work item's assignees lists: the project's members but its guests, and whoever is on the work item
// without being one of them any more, chosen, to be taken off it: nerve keeps such a person on what they are on and
// assigns them nothing anew. So a second press must not take off the next of them: while the list is open they keep
// their places, taken off or not. The picker, its select, the stores and HTTP are real.
import { act, type ReactElement, useState } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { json } from "@/lib/auth/fake-nerve";
import { StoreContext } from "@/hooks/store/store-context";
import { issueStoreTab } from "@/store/issue/fake-issues";
import { loadWorkspaceMembers, membershipOf } from "@/store/member/workspace/fake-members";
import { loadProjectMembers, projectMemberOf } from "@/store/project/fake-projects";
import type { RootStore } from "@/store/root.store";
import { MemberDropdown } from "./dropdown";

vi.mock("@/lib/auth/api-client", () => ({ tokenManager: { state: { loginId: "picker" } }, publicClient: {} }));
vi.mock("@/hooks/store/store-context", async () => ({
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@/hooks/use-profile-image", () => import("@/lib/fake-profile-image"));

let tab: Awaited<ReturnType<typeof issueStoreTab>>;
let host: HTMLDivElement;
let view: ReturnType<typeof createRoot>;
const picked = vi.fn<(value: string[] | string | null) => void>();
const closed = vi.fn<() => void>();
beforeEach(async () => {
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
  picked.mockClear();
  closed.mockClear();
  tab = await issueStoreTab();
  // Leo left the project and Gil is its guest; Cat left the workspace, yet its project's list has her still, and Dan
  // left both. No profile names u-Gone.
  const ended = { is_active: false };
  const profiles = ["Ann", "Bo", "Leo", "Gil"].map((name) => membershipOf(name, {}, "ws"));
  profiles.push(membershipOf("Cat", ended, "ws"), membershipOf("Dan", ended, "ws"));
  await loadWorkspaceMembers(tab.nerve, tab.app.memberRoot, tab.workspace, profiles);
  const members = ["Ann", "Bo", "Cat"].map((name) => projectMemberOf(tab.project, name));
  tab.nerve.respond = (call) => {
    if (call.path === "/api/v0/projects/A/members")
      call.answer(json(200, { data: [...members, projectMemberOf(tab.project, "Gil", 5)] }));
  };
  host = document.createElement("div");
  document.body.append(host);
  view = createRoot(host);
});
afterEach(async () => {
  await act(async () => view.unmount());
  host.remove();
  tab.app.dispose();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const common = { projectId: "A", buttonVariant: "border-with-text", placeholder: "Assignees" } as const;
/** The assignees of a work item, which keeps what is picked. */
function Assignees({ on }: { on: string[] }) {
  const [value, setValue] = useState(on);
  const change = (ids: string[]) => {
    picked(ids);
    setValue(ids);
  };
  return <MemberDropdown {...common} multiple value={value} onChange={change} onClose={closed} />;
}
/** Draws the picker and opens its list, which reads the project's members. */
async function open(picker: ReactElement) {
  await act(async () =>
    view.render(
      <StoreContext.Provider value={tab.app}>
        <MemoryRouter initialEntries={["/ws"]}>
          <Routes>
            <Route path="/:workspaceSlug" element={picker} />
          </Routes>
        </MemoryRouter>
      </StoreContext.Provider>
    )
  );
  await act(async () => {
    host.querySelector<HTMLButtonElement>("button")!.click();
    await vi.advanceTimersByTimeAsync(50);
  });
}
const options = () => [...document.querySelectorAll<HTMLElement>('[role="option"]')];
/** What a row says beside its avatar: the person's name, and that they are suspended. */
const said = (option: HTMLElement) =>
  [...option.querySelector("div")!.children]
    .slice(1)
    .map((part) => part.textContent)
    .join(" ");
/** The people listed, in order: whether each is chosen, and whether a press on them does anything. */
const listed = () =>
  options().map((option) => [
    said(option),
    option.getAttribute("aria-selected") === "true" ? "chosen" : "not chosen",
    option.getAttribute("aria-disabled") === "true" ? "kept from a press" : "pressed",
  ]);
/** Presses the person's row, as a pointer does; the list of several stays open. */
const press = (name: string) =>
  act(async () => {
    const option = options().find((one) => said(one) === name)!;
    option.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }));
    option.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    await vi.advanceTimersByTimeAsync(50);
  });
/** Presses a key where the focus is, which the open list gives to its search. */
const key = (name: string) =>
  act(async () => {
    const event = new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true });
    document.activeElement!.dispatchEvent(event);
    await vi.advanceTimersByTimeAsync(50);
  });
/** Closes the list, which its caller is told, and opens it again. */
async function reopen() {
  expect(closed).not.toHaveBeenCalled();
  await key("Escape");
  expect(options()).toEqual([]);
  expect(closed).toHaveBeenCalledTimes(1);
  await act(async () => {
    host.querySelector<HTMLButtonElement>("button")!.click();
    await vi.advanceTimersByTimeAsync(50);
  });
}

const SUSPENDED = "workspace_settings.settings.members.suspended";
const members = [
  ["Ann", "not chosen", "pressed"],
  ["Bo", "not chosen", "pressed"],
  [`Cat ${SUSPENDED}`, "not chosen", "kept from a press"],
];
it.each([
  { who: "one who left the project", on: "u-Leo", name: "Leo" },
  { who: "one who is its guest now", on: "u-Gil", name: "Gil" },
  { who: "one who left the workspace", on: "u-Dan", name: `Dan ${SUSPENDED}` },
  { who: "one no profile names", on: "u-Gone", name: "—" },
])("lists $who, on the work item, to be taken off it, and no more once the list closes", async ({ on, name }) => {
  await open(<Assignees on={[on]} />);
  expect(listed()).toEqual([[name, "chosen", "pressed"], ...members]);
  await press(name);
  expect(listed()).toEqual([[name, "not chosen", "kept from a press"], ...members]);
  await press(name);
  expect(picked.mock.calls).toEqual([[[]]]);
  await reopen();
  expect(listed()).toEqual(members);
});

it("moves none of those who left as one of them is taken off, or a member is picked or taken off", async () => {
  await open(<Assignees on={["u-Bo", "u-Leo", "u-Gil"]} />);
  const first = (count: number) => listed().slice(0, count);
  expect(first(3)).toEqual([
    ["Leo", "chosen", "pressed"],
    ["Gil", "chosen", "pressed"],
    ["Bo", "chosen", "pressed"],
  ]);
  await press("Ann");
  await press("Bo");
  await press("Leo");
  expect(picked.mock.calls.at(-1)).toEqual([["u-Gil", "u-Ann"]]);
  expect(first(3)).toEqual([
    ["Leo", "not chosen", "kept from a press"],
    ["Gil", "chosen", "pressed"],
    ["Ann", "chosen", "pressed"],
  ]);
  await reopen();
  expect(first(2)).toEqual([
    ["Gil", "chosen", "pressed"],
    ["Ann", "chosen", "pressed"],
  ]);
});

it("lists one taken off who is back in the project once, to be picked again", async () => {
  await open(<Assignees on={["u-Leo", "u-Gil"]} />);
  await press("Leo");
  tab.nerve.respond = undefined;
  await act(async () =>
    loadProjectMembers(tab.nerve, tab.app.memberRoot, "A", [
      projectMemberOf(tab.project, "Ann"),
      projectMemberOf(tab.project, "Leo"),
    ])
  );
  expect(listed()).toEqual([
    ["Gil", "chosen", "pressed"],
    ["Ann", "not chosen", "pressed"],
    ["Leo", "not chosen", "pressed"],
  ]);
});

it("takes one who left off at Enter, and does nothing more at the next, which is on their row still", async () => {
  await open(<Assignees on={["u-Leo", "u-Gil"]} />);
  await key("ArrowDown");
  await key("Enter");
  expect(picked.mock.calls).toEqual([[["u-Gil"]]]);
  await key("Enter");
  expect(picked.mock.calls).toHaveLength(1);
  // the keyboard goes on from there
  await key("ArrowDown");
  await key("Enter");
  expect(picked.mock.calls.slice(1)).toEqual([[[]]]);
});

it("takes one the project's list has still, though they left the workspace, off the work item, and never on it", async () => {
  await open(<Assignees on={["u-Cat", "u-Ann"]} />);
  const cat = `Cat ${SUSPENDED}`;
  expect(listed()).toEqual([
    ["Ann", "chosen", "pressed"],
    [cat, "chosen", "pressed"],
    ["Bo", "not chosen", "pressed"],
  ]);
  await press(cat);
  expect(picked.mock.calls).toEqual([[["u-Ann"]]]);
  await press(cat);
  expect(picked.mock.calls).toEqual([[["u-Ann"]]]);
  expect(listed().at(-1)).toEqual([cat, "not chosen", "kept from a press"]);
});

it("lists the members alone where one is picked in another's place, none who is suspended to be pressed", async () => {
  await open(<MemberDropdown {...common} multiple={false} value="u-Leo" onChange={picked} />);
  expect(listed()).toEqual(members);
  await open(<MemberDropdown {...common} key="cat" multiple={false} value="u-Cat" onChange={picked} />);
  expect(listed()[0]).toEqual([`Cat ${SUSPENDED}`, "chosen", "kept from a press"]);
});

it("of no project, lists the members of the workspace its address names, though the router store names another", async () => {
  tab.app.router.setQuery({ workspaceSlug: "elsewhere" });
  tab.nerve.respond = (call) => call.answer(json(200, { data: [membershipOf("Ann", {}, "ws")] }));
  await open(<MemberDropdown multiple={false} buttonVariant="border-with-text" value={null} onChange={picked} />);
  expect(options().map(said)).toContain("Ann");
});
