// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { all, host } from "@/lib/fake-dom";
import { labelOf, stateOf } from "@/store/project/fake-projects";
import { loadLabels, loadStates } from "@/store/fake-project-lists";
import { its, type Caller } from "@/store/user/fake-permissions";
import { openSettings, REFUSED } from "./fake-settings-page";
import LabelsPage from "./labels/page";
import StatesPage from "./states/page";

vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n-values"));

// Whom a project's state and label settings show what (M3 design 2 P6, P7, W11, 9.2): its states and its labels to
// those nerve lets list them, but its guests, whom each page tells they may not (state.list and label.list: its
// members, whatever their role; design 2 W11); the controls that change them to those nerve lets change them
// (state.create, label.create and the others: its admins, and its members who are the workspace's admins, its guests
// among them).

beforeEach(() => {
  vi.useFakeTimers();
});
const changers = [its.admin, its.memberAdmin, its.guestAdmin];
/** The buttons in use that change something, by their names; what only shows or hides a group is not one. */
const changes = (...words: string[]) =>
  all("button", host)
    .filter((button) => !(button as HTMLButtonElement).disabled)
    .map((button) => button.getAttribute("aria-label") ?? button.textContent ?? "")
    .filter((name) => words.some((word) => name.includes(word)));

describe("the state settings page", () => {
  const open = (caller: Caller) =>
    openSettings(caller, "states", StatesPage, ({ nerve, app, web }) =>
      loadStates(
        nerve,
        app.state,
        [stateOf(web, "Backlog", "backlog", 10000), stateOf(web, "In Progress", "started", 20000)],
        web
      )
    );
  const controls = () => changes("edit", "delete", "add", "mark_as_default");

  it.each(changers)("shows $who the states and their controls", async (caller) => {
    const { web } = await open(caller);
    expect(document.title).toBe(`${web.name} - common.states`);
    expect(host.textContent).toMatch(/Backlog.*In Progress/);
    expect(controls().length).toBeGreaterThan(0);
  });

  it("shows its member the states, and no control", async () => {
    await open(its.member);
    expect(host.textContent).toMatch(/Backlog.*In Progress/);
    expect(controls()).toEqual([]);
  });

  it("tells its guest he may not see them", async () => {
    await open(its.guest);
    expect([document.title, host.textContent]).toEqual([REFUSED, REFUSED]);
  });
});

describe("the label settings page", () => {
  const open = (caller: Caller, labels = ["Bug"]) =>
    openSettings(caller, "labels", LabelsPage, ({ nerve, app, web }) =>
      loadLabels(
        nerve,
        app.label,
        labels.map((name, n) => labelOf(web, name, n)),
        web
      )
    );
  const controls = () => changes("add_label", "item_options", "delete_item", "cta_primary");
  const ADD = "common.add_label";

  it.each(changers)("shows $who the labels, their controls and its button", async (caller) => {
    const { web } = await open(caller);
    expect([document.title, controls()]).toEqual([
      `${web.name} - common.labels`,
      [ADD, "common.item_options Bug", "common.delete_item Bug"],
    ]);
  });

  it("shows its member the labels, and no control", async () => {
    await open(its.member);
    expect(host.textContent).toContain("Bug");
    expect(controls()).toEqual([]);
  });

  it("tells its guest he may not see them", async () => {
    await open(its.guest);
    expect([document.title, host.textContent]).toEqual([REFUSED, REFUSED]);
  });

  it("shows the button of its empty state, with no label, to those who may add one alone", async () => {
    await open(its.admin, []);
    expect(controls()).toEqual([ADD, "settings_empty_state.labels.cta_primary"]);
    await open(its.member, []);
    expect(controls()).toEqual([]);
  });
});
