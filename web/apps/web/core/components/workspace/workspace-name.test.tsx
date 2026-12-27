// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// A workspace's name in the forms that take one, a new workspace's, in its page and in the onboarding, and its
// settings': they check that it is filled in and no longer than nerve takes, counted as nerve counts it, and leave its
// other rules to nerve, whose refusal shows under the name. And the address a new workspace's name gives, until its
// creator types one. The forms, their fields, the stores and HTTP are real.
import { act } from "react";
import { Route, Routes } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { WorkspaceCreate, WorkspaceUpdate } from "@nerve/api-client";
import { profilePage } from "@/components/assets/fake-profile-page";
import { json } from "@/lib/auth/fake-nerve";
import { toasts } from "@/lib/fake-toast";
import { loadWorkspaces } from "@/store/workspace/fake-workspaces";
import type { RootStore } from "@/store/root.store";
import { WorkspaceCreateStep } from "@/components/onboarding/steps/workspace/create";
import { CreateWorkspaceForm } from "./create-workspace-form";
import { WorkspaceDetails } from "./settings/workspace-details";

vi.mock("@/lib/auth/api-client", () => ({
  tokenManager: {
    start: async () => {},
    state: { status: "signed-in", loginId: "workspace-name" },
    subscribe: () => () => {},
  },
  publicClient: {},
}));
vi.mock("@/hooks/store/store-context", async () => ({
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));

let tab: Awaited<ReturnType<typeof profilePage>>;
/** What nerve answers the next write of a workspace, if not that it did as asked. */
let refusal: Response | undefined;
beforeEach(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  vi.spyOn(Element.prototype, "getAnimations").mockReturnValue([]);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  tab = await profilePage();
  refusal = undefined;
  toasts.length = 0;
  tab.nerve.respond = (call) => {
    if (call.path.startsWith("/api/v0/workspace-slugs/")) call.answer(json(200, { available: true }));
    else if (call.method !== "GET" && call.path.startsWith("/api/v0/workspaces"))
      call.answer(refusal ?? json(200, { ...tab.workspace, ...(call.body as WorkspaceCreate | WorkspaceUpdate) }));
    else tab.answer(call);
  };
});
afterEach(async () => {
  await tab.dispose();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const input = (id: string) => tab.container.querySelector<HTMLInputElement>(`#${id}`)!;
const type = (id: string, value: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input(id), value);
    input(id).dispatchEvent(new Event("input", { bubbles: true }));
    await vi.advanceTimersByTimeAsync(20);
  });
/** What the field of id says of its value: whether it is refused, and the message that describes it. */
const saidUnder = (id: string) => ({
  invalid: input(id).getAttribute("aria-invalid"),
  message: (input(id).getAttribute("aria-describedby")?.split(/\s+/) ?? [])
    .map((described) => document.getElementById(described)?.textContent)
    .join(" "),
});
const SIZE = "workspace_creation.form.organization_size.sizes.11_50";
/** Picks the size of 11 to 50 people in the select whose button says shown. */
async function pickSize(shown: string) {
  await tab.click(shown);
  const option = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
    (item) => item.textContent === SIZE
  );
  await act(async () => {
    option!.click();
    await vi.advanceTimersByTimeAsync(20);
  });
}
/** The names the writes of a workspace sent, a new one's or the open one's. */
const sent = () =>
  tab.nerve.calls
    .filter(({ method, path }) => method !== "GET" && path.startsWith("/api/v0/workspaces"))
    .map(({ body }) => (body as WorkspaceUpdate).name);

const create = () => tab.click("workspace_creation.button.default");
/** The two forms of a new workspace: how each shows and takes its size, and the ids of its name's and address' fields. */
const CREATIONS = [
  {
    form: "a new workspace's page",
    id: "workspaceName",
    address: "workspaceUrl",
    show: () => tab.render(<CreateWorkspaceForm onCreated={async () => {}} />),
    size: () => pickSize("workspace_creation.form.organization_size.placeholder"),
  },
  {
    form: "the onboarding's step",
    id: "name",
    address: "slug",
    show: () => tab.render(<WorkspaceCreateStep onCreated={async () => {}} />),
    size: () => tab.click(SIZE),
  },
];
/** Each form: how it shows, its size picked; the id of its name's field; how a name is typed, and how it is sent. */
const FORMS = [
  ...CREATIONS.map(({ form, id, address, show, size }) => ({
    form,
    id,
    show: async () => {
      await show();
      await size();
    },
    fill: async (name: string) => {
      await type(id, name);
      await type(address, "acme");
    },
    send: create,
  })),
  {
    form: "a workspace's settings",
    id: "name",
    show: () =>
      tab.render(
        <Routes location="/ws/settings">
          <Route path="/:workspaceSlug/settings" element={<WorkspaceDetails />} />
        </Routes>
      ),
    fill: (name: string) => type("name", name),
    send: () => tab.click("workspace_settings.settings.general.update_workspace"),
  },
];
/** A rare character: one as nerve counts a name's, two in a string's length. */
const RARE = "\u{20BB7}";
const inEach = <T extends object>(cases: T[]) => FORMS.flatMap((form) => cases.map((of) => ({ ...form, ...of })));

it.each(
  inEach([
    { called: "Acme, Inc.", name: "Acme, Inc." },
    { called: "R&D", name: "R&D" },
    { called: "研发部（上海）", name: "研发部（上海）" },
    { called: "of 45 rare characters", name: RARE.repeat(45) },
    { called: "of 80 rare characters", name: RARE.repeat(80) },
  ])
)("$form sends the name $called as typed", async ({ show, fill, send, name }) => {
  await show();
  await fill(name);
  await send();
  expect(sent()).toEqual([name]);
});

it.each(
  inEach([
    { called: "left empty", name: "", message: "common.errors.required" },
    { called: "of spaces", name: "   ", message: "common.errors.required" },
    {
      called: "of 81 characters",
      name: RARE.repeat(81),
      message: "workspace_creation.errors.validation.name_length",
    },
  ])
)("$form sends no name $called, and says why under it", async ({ id, show, fill, send, name, message }) => {
  await show();
  await fill("Acme Corp");
  await fill(name);
  await send();
  expect(sent()).toEqual([]);
  expect(saidUnder(id)).toEqual({ invalid: "true", message });
  expect(document.activeElement).toBe(input(id));
});

it.each(FORMS)("$form shows nerve's refusal of its name under it, and sends the next", async (form) => {
  await form.show();
  await form.fill("acme.example.com");
  refusal = json(422, {
    status: 422,
    code: "validation_failed",
    title: "",
    errors: [{ field: "name", code: "contains_url", message: "" }],
  });
  await form.send();
  expect(saidUnder(form.id)).toEqual({ invalid: "true", message: "errors.field.contains_url" });
  expect(document.activeElement).toBe(input(form.id));
  expect(toasts).toEqual([]);
  refusal = undefined;
  await form.fill("Acme");
  await form.send();
  expect(sent()).toEqual(["acme.example.com", "Acme"]);
});

it("the settings of a workspace named with punctuation change its size alone", async () => {
  const settings = FORMS.at(-1);
  const respond = tab.nerve.respond;
  tab.nerve.respond = undefined;
  await act(async () =>
    loadWorkspaces(tab.nerve, tab.app.workspaceRoot, [{ ...tab.workspace, name: "Acme, Inc. (R&D)" }])
  );
  tab.nerve.respond = respond;
  await settings!.show();
  await pickSize("workspace_settings.settings.general.errors.company_size.select_a_range");
  await settings!.send();
  expect(sent()).toEqual(["Acme, Inc. (R&D)"]);
  expect(tab.nerve.calls.at(-1)?.body).toMatchObject({ organization_size: "11-50" });
});

const leave = (id: string) =>
  act(async () => {
    input(id).focus();
    input(id).blur();
    await vi.advanceTimersByTimeAsync(20);
  });
const NOTHING_SAID = { invalid: null, message: "" };
const REQUIRED = { invalid: "true", message: "common.errors.required" };

it.each(CREATIONS)("$form takes its address from its name as the name changes, until one is typed", async (form) => {
  await form.show();
  await type(form.id, "Acme, Inc.");
  expect(input(form.address).value).toBe("acme-inc");
  await type(form.id, "Acme Two");
  expect(input(form.address).value).toBe("acme-two");
  await type(form.address, "Our Place");
  expect(input(form.address).value).toBe("our-place");
  await type(form.id, "Acme Three");
  expect(input(form.address).value).toBe("our-place");
  await type(form.address, "");
  await type(form.id, "Acme Four");
  expect(input(form.address).value).toBe("");
});

it.each(
  CREATIONS.flatMap((form) => [
    { ...form, once: "it is left", ask: () => leave(form.address) },
    { ...form, once: "the form is sent", ask: create },
  ])
)("$form asks for the address a name does not give only once $once", async ({ id, address, show, size, ask }) => {
  await show();
  await size();
  // an input method shows the letters it is given, then the characters they make
  await type(id, "yan'fa'bu");
  expect(input(address).value).toBe("yan-fa-bu");
  await type(id, "研发部（上海）");
  expect(input(address).value).toBe("");
  expect(saidUnder(address)).toEqual(NOTHING_SAID);
  await ask();
  expect(saidUnder(address)).toEqual(REQUIRED);
  // a name that gives one answers it
  await type(id, "研发部 Shanghai");
  expect(input(address).value).toBe("shanghai");
  expect(saidUnder(address)).toEqual(NOTHING_SAID);
  await create();
  expect(sent()).toEqual(["研发部 Shanghai"]);
});

it.each(CREATIONS)(
  "$form keeps what nerve said of its address when it is left",
  async ({ id, address, show, size }) => {
    await show();
    await size();
    await type(id, "Acme");
    const respond = tab.nerve.respond;
    tab.nerve.respond = (call) =>
      call.path === "/api/v0/workspace-slugs/acme"
        ? call.answer(json(200, { available: false, reason: "taken" }))
        : respond?.(call);
    await create();
    const taken = { invalid: "true", message: "workspace_creation.errors.validation.url_already_taken" };
    expect(saidUnder(address)).toEqual(taken);
    await leave(address);
    expect(saidUnder(address)).toEqual(taken);
    // a name that gives another address is not that one's
    await type(id, "Acme Two");
    expect(saidUnder(address)).toEqual(NOTHING_SAID);
  }
);
