// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { switchAccount } from "@/lib/auth/fake-tab";
import { FakeNerve, json, problem, refusedField } from "@/lib/auth/fake-nerve";
import { draw, get, pressButton, settle, takeDown, type } from "@/lib/fake-dom";
import { toasts } from "@/lib/fake-toast";
import { RootStore } from "@/store/root.store";
import { accountOf } from "@/store/member/fake-users";
import { seedAccount } from "@/store/user/fake-account";
import { GeneralProfileSettingsForm } from "./form";

// What the profile settings' general form says of how nerve settled the change of the names (M2 design 7.3, M3 design
// 7.1): the form and the stores are real, over a fake nerve; the test types the names and saves as a person would.

const ada = { ...accountOf("Ada"), first_name: "Ada", last_name: "Lovelace", display_name: "ada" };
const NAMES = { first_name: "Augusta", last_name: "King", display_name: "augusta" };
let nerve: FakeNerve, app: RootStore;
beforeEach(async () => {
  vi.useFakeTimers();
  nerve = new FakeNerve();
  app = new RootStore(nerve.client());
  await seedAccount(nerve, app.user, ada);
  nerve.calls.length = 0;
  await draw(
    <MemoryRouter>
      <GeneralProfileSettingsForm user={ada} />
    </MemoryRouter>,
    app
  );
});
afterEach(async () => {
  await takeDown();
  app.dispose();
});

const field = (name: string) => document.querySelector<HTMLInputElement>(`input[name="${name}"]`)!;
/** What the page says of a field, as a screen reader reads it with the field. */
const saidOf = (name: string) =>
  (field(name).getAttribute("aria-describedby") ?? "")
    .split(" ")
    .map((id) => document.getElementById(id)?.textContent ?? "")
    .join("");
const changes = () => nerve.calls.filter((call) => call.method === "PATCH");
/** Types the new names, and saves them. */
async function renamed() {
  await type(field("first_name"), NAMES.first_name);
  await type(field("last_name"), NAMES.last_name);
  await type(field("display_name"), NAMES.display_name);
  await pressButton("save_changes");
}
const answer = async (response: Response) => {
  await act(async () => changes()[0]!.answer(response));
  await settle();
};

it("sends the names, the address not among them, and says nerve made the change", async () => {
  await renamed();
  expect(changes()).toMatchObject([{ path: "/api/v0/me" }]);
  expect(changes()[0]!.body).toEqual(NAMES);
  expect((get("button", "saving") as HTMLButtonElement).disabled).toBe(true);
  await answer(json(200, { ...ada, ...NAMES }));
  expect(toasts).toEqual([{ type: "success", title: "toast.success", message: "profile_updated" }]);
  expect((get("button", "save_changes") as HTMLButtonElement).disabled).toBe(false);
});

it("sends nothing while a name asked for is empty, and says so under it", async () => {
  await type(field("first_name"), "");
  await pressButton("save_changes");
  expect([changes(), saidOf("first_name")]).toEqual([[], "common.errors.required"]);
  expect(document.activeElement).toBe(field("first_name"));
});

it("says a refusal under the field it names, which has the focus, and no toast", async () => {
  await renamed();
  await answer(refusedField("display_name", "too_long"));
  expect([saidOf("display_name"), saidOf("first_name"), toasts]).toEqual(["errors.field.too_long", "", []]);
  expect(field("display_name").getAttribute("aria-invalid")).toBe("true");
  expect(document.activeElement).toBe(field("display_name"));
});

it("says in a toast a refusal that names no field of the form", async () => {
  await renamed();
  await answer(problem(403, "forbidden"));
  expect(["first_name", "last_name", "display_name"].map(saidOf)).toEqual(["", "", ""]);
  expect(toasts).toEqual([{ type: "error", title: "toast.error", message: "errors.forbidden" }]);
});

it.each([
  { settles: "is answered", response: () => json(200, { ...ada, ...NAMES }) },
  {
    settles: "is refused",
    response: () => refusedField("display_name", "too_long"),
  },
])(
  "says nothing when the change $settles after another tab moved this one to another account",
  async ({ response }) => {
    await renamed();
    await act(async () => switchAccount());
    await answer(response());
    expect([saidOf("display_name"), toasts]).toEqual(["", []]);
  }
);
