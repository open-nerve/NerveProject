// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// The workspace's filters' options (M7/P6b spec 2.4, 2.9): on a workspace's view's page the state filter offers the
// states of each project of the workspace the caller is a member of, unarchived, as the state store gives them (the
// workspace's states the shell reads, each project's own once read); a state of another project is none of them. The
// page, the stores, SWR and HTTP are real (fake-workspace-view-saving.tsx); the app's header a frame.
import { act, type ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Project, State } from "@nerve/api-client";
import { COLLECTION_OPERATOR, FILTER_FIELD_TYPE } from "@nerve/types";
import { answered, json } from "@/lib/auth/fake-nerve";
import { labelOf, projectOf, stateOf } from "@/store/project/fake-projects";
import { workspaceSavingTab } from "./fake-workspace-view-saving";

vi.mock("@/components/issues/peek-overview", () => ({ IssuePeekOverview: () => null }));
vi.mock("@/components/core/app-header", () => ({
  AppHeader: (props: { header: ReactNode }) => <header>{props.header}</header>,
}));

let page: Awaited<ReturnType<typeof workspaceSavingTab>>;
beforeEach(() => {
  window.localStorage.clear();
});
afterEach(async () => page.close());

/** nerve gives the workspace's states, as the shell reads them (the tab's own answer of a project's states set aside). */
async function readStates(states: State[]) {
  const respond = page.nerve.respond;
  page.nerve.respond = undefined;
  await answered(
    page.nerve,
    () => page.app.state.fetchWorkspaceStates({ id: page.workspace.id, slug: "ws" }),
    ["GET", "/api/v0/workspaces/ws/states"],
    { data: states },
    "the workspace's states"
  );
  page.nerve.respond = respond;
}
/** The options of a filter on the page of all the workspace's work items. */
async function optionsOf(word: "state_id" | "label_id") {
  const config = page
    .filter("all-issues")
    .configManager.getConfigByProperty(word)
    ?.getOperatorConfig(COLLECTION_OPERATOR.IN);
  expect(config?.type).toBe(FILTER_FIELD_TYPE.MULTI_SELECT);
  if (config?.type !== FILTER_FIELD_TYPE.MULTI_SELECT) throw new Error(`No filter by ${word}`);
  return typeof config.getOptions === "function" ? config.getOptions() : config.getOptions;
}
const stateOptions = () => optionsOf("state_id");

it("offers the states of the caller's projects of the workspace as the state filter's options", async () => {
  page = await workspaceSavingTab();
  const b = page.app.projectRoot.project.getProjectById("B")!;
  const other = projectOf("Z", page.workspace.id, { id: "Z" });
  await readStates([
    stateOf(page.project, "Todo", "unstarted", 1, { id: "s-a" }),
    stateOf(b, "Doing", "started", 1, { id: "s-b" }),
    stateOf(other, "Done", "completed", 1, { id: "s-z" }),
  ]);
  await page.open("all-issues");
  const options = await stateOptions();
  expect(options.map((option) => option.value).toSorted()).toEqual(["s-a", "s-b"]);
});

it("tells the states and the labels of several projects apart by their project", async () => {
  page = await workspaceSavingTab();
  const b = page.app.projectRoot.project.getProjectById("B")!;
  await readStates([
    stateOf(page.project, "Todo", "unstarted", 1, { id: "s-a" }),
    stateOf(b, "Todo", "unstarted", 1, { id: "s-b" }),
  ]);
  await page.open("all-issues");
  const bug = (project: Project) => labelOf(project, "Bug", 1, { id: `l-${project.id}` });
  await act(async () => page.catalogReads()[0]!.answer(json(200, { data: [bug(page.project), bug(b)] })));
  const labels = async (word: "state_id" | "label_id") => (await optionsOf(word)).map((option) => option.label);
  expect(await labels("state_id")).toEqual([`Todo · ${page.project.name}`, `Todo · ${b.name}`]);
  expect(await labels("label_id")).toEqual(["common.none", `Bug · ${page.project.name}`, `Bug · ${b.name}`]);
});

it("registers a filter again only once what it offers has changed", async () => {
  page = await workspaceSavingTab();
  const states = (name: string) => [stateOf(page.project, name, "unstarted", 1, { id: "s-a" })];
  await readStates(states("Todo"));
  await page.open("all-issues");
  /** The filters registered anew since the last call: each registration gives its filter's operators a new map. */
  let held = new Map<string, unknown>();
  const registered = () => {
    const configs = [...page.filter("all-issues").configManager.filterConfigs.values()];
    const now = new Map<string, unknown>(configs.map((config) => [config.id, config.supportedOperatorConfigsMap]));
    const anew = [...now.keys()].filter((id) => now.get(id) !== held.get(id));
    held = now;
    return anew;
  };
  expect(registered()).toContain("state_id");
  await page.addUrgent("all-issues");
  expect(registered()).toEqual([]);
  await act(async () => readStates(states("Todo")));
  expect(registered()).toEqual([]);
  await act(async () => readStates(states("Ready")));
  expect(registered()).toEqual(["state_id"]);
  expect((await stateOptions()).map((option) => option.label)).toEqual([`Ready · ${page.project.name}`]);
});
