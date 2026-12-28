// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// What a form of settings shows as what it is of changes elsewhere: the store's value in a field left alone, and in one
// changed here what was typed, with nerve's reason under it while it was refused. The form is react-hook-form's, drawn.
import { act, useState } from "react";
import { afterEach, expect, it } from "vitest";
import { click, draw, get, host, takeDown, type } from "@/lib/fake-dom";
import { useFollowingForm } from "./use-following-form";

type Settings = { name: string; zone: string };
let changeElsewhere: (settings: Settings) => void;

/** The settings' form, whose name nerve refuses as it is sent. */
function Form() {
  const [held, setHeld] = useState<Settings>({ name: "Acme", zone: "UTC" });
  changeElsewhere = setHeld;
  const { form } = useFollowingForm(held);
  const refuse = form.handleSubmit(() => form.setError("name", { type: "server", message: "refused" }));
  return (
    <form onSubmit={(event) => void refuse(event)}>
      <input aria-label="name" {...form.register("name", { required: "required" })} />
      <input aria-label="zone" {...form.register("zone")} />
      <p>{form.formState.errors.name?.message}</p>
      <button type="submit">save</button>
    </form>
  );
}
const field = (name: string) => get("textbox", name) as HTMLInputElement;
const shown = () => [field("name").value, field("zone").value, host.querySelector("p")?.textContent];

afterEach(takeDown);

it("keeps the reason under a field refused as the store changes another, until the field is typed in", async () => {
  await draw(<Form />);
  await type(field("name"), "Taken");
  await click(get("button", "save"));
  expect(shown()).toEqual(["Taken", "UTC", "refused"]);
  await act(async () => changeElsewhere({ name: "Acme", zone: "Asia/Shanghai" }));
  expect(shown()).toEqual(["Taken", "Asia/Shanghai", "refused"]);
  await type(field("name"), "Free");
  expect(shown()).toEqual(["Free", "Asia/Shanghai", ""]);
});
