// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { heldChange, switchAccount } from "@/lib/auth/fake-tab";
import { FakeNerve, json, problem, refusedField } from "@/lib/auth/fake-nerve";
import { draw, get, press, settle, takeDown, type } from "@/lib/fake-dom";
import { toasts } from "@/lib/fake-toast";
import { RootStore } from "@/store/root.store";
import { accountOf } from "@/store/member/fake-users";
import { seedAccount } from "@/store/user/fake-account";
import { ProfileSetupStep } from "./root";

// When the onboarding's profile step hands the onboarding on, and what it says of nerve's refusal of the names (M2
// design 7.3, M3 design 7.1, 7.4): the step, its form and the stores are real, over a fake nerve.

const ada = { ...accountOf("ada"), first_name: "", last_name: "Lovelace" };
/** The step hands the onboarding on: the root's part. */
const onDone = vi.fn<() => Promise<void> | undefined>();
let nerve: FakeNerve, app: RootStore;
beforeEach(async () => {
  vi.useFakeTimers();
  onDone.mockReset();
  nerve = new FakeNerve();
  app = new RootStore(nerve.client());
  await seedAccount(nerve, app.user, ada);
  nerve.calls.length = 0;
  await draw(
    <MemoryRouter>
      <ProfileSetupStep onDone={onDone} />
    </MemoryRouter>,
    app
  );
  await settle();
});
afterEach(async () => {
  await takeDown();
  app.dispose();
});

const field = () => document.querySelector<HTMLInputElement>('input[name="first_name"]')!;
/** What the page says of the name, as a screen reader reads it with the field. */
const said = () =>
  (field().getAttribute("aria-describedby") ?? "")
    .split(" ")
    .map((id) => document.getElementById(id)?.textContent ?? "")
    .join("");
const goesOn = () => !(get("button", "continue") as HTMLButtonElement).disabled;
const changes = () => nerve.calls.filter((call) => call.method === "PATCH");
/** Types the name, and goes on. */
async function named() {
  await type(field(), "Ada");
  await settle();
  await press("continue");
}
const answer = async (response: Response) => {
  await act(async () => changes()[0]!.answer(response));
  await settle();
};

describe("ProfileSetupStep", () => {
  it("asks for the name first, and goes on only with one", async () => {
    expect([document.activeElement === field(), goesOn()]).toEqual([true, false]);
    await type(field(), "Ada");
    await settle();
    expect(goesOn()).toBe(true);
  });

  it("sends the names, then hands the onboarding on, busy until the root is done with it", async () => {
    // its end, for one who has a workspace
    const ending = heldChange<undefined>();
    onDone.mockReturnValueOnce(ending.sent);
    await named();
    expect(changes()).toMatchObject([{ path: "/api/v0/me" }]);
    expect(changes()[0]!.body).toEqual({ first_name: "Ada", last_name: "Lovelace" });
    await press("continue");
    expect(onDone).not.toHaveBeenCalled();
    await answer(json(200, { ...ada, first_name: "Ada" }));
    await press("continue");
    expect(onDone).toHaveBeenCalledOnce();
    await act(async () => ending.answer(undefined));
    await settle();
    expect(changes(), "sent once until then").toHaveLength(1);
    await press("continue");
    expect(changes()).toHaveLength(2);
  });

  it("stays when nerve refuses the names, its refusal of the name said under it", async () => {
    await named();
    await answer(refusedField("first_name", "required"));
    expect([onDone.mock.calls, said(), toasts]).toEqual([[], "errors.field.required", []]);
    expect(document.activeElement).toBe(field());
  });

  it("says in a toast a refusal that is not of the name", async () => {
    await named();
    await answer(problem(403, "forbidden"));
    expect([onDone.mock.calls, said(), toasts.map((toast) => toast.type)]).toEqual([[], "", ["error"]]);
  });

  it.each([
    { settles: "is answered", response: () => json(200, { ...ada, first_name: "Ada" }) },
    { settles: "is refused", response: () => refusedField("first_name", "required") },
  ])(
    "hands nothing on and says nothing when the names' change $settles after another tab moved this one to another account",
    async ({ response }) => {
      await named();
      await act(async () => switchAccount());
      await answer(response());
      expect([onDone.mock.calls, said(), toasts]).toEqual([[], "", []]);
    }
  );
});
