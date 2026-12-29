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
/** nerve has taken what the form shows, and answers settings, which the store has then. */
let saved: (settings: Settings) => void;

/** The settings' form, whose name nerve refuses as it is sent. */
function Form() {
  const [held, setHeld] = useState<Settings>({ name: "Acme", zone: "UTC" });
  changeElsewhere = setHeld;
  const { form, follow } = useFollowingForm(held);
  saved = (settings) => {
    setHeld(settings);
    follow(settings, form.getValues());
  };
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

it("keeps what was typed here when the store came to the very same, as it changes again; put back by hand, it follows", async () => {
  await draw(<Form />);
  await type(field("name"), "Same");
  await act(async () => changeElsewhere({ name: "Same", zone: "UTC" }));
  await act(async () => changeElsewhere({ name: "Same", zone: "Asia/Shanghai" }));
  await act(async () => changeElsewhere({ name: "Other", zone: "Asia/Shanghai" }));
  expect(shown()).toEqual(["Same", "Asia/Shanghai", ""]);
  await type(field("name"), "Other");
  await act(async () => changeElsewhere({ name: "Another", zone: "UTC" }));
  expect(shown()).toEqual(["Another", "UTC", ""]);
});

it("keeps what was typed here to the very same and so not sent, whatever the answer to a save of another field brings", async () => {
  await draw(<Form />);
  await type(field("name"), "Same");
  await act(async () => changeElsewhere({ name: "Same", zone: "UTC" }));
  await type(field("zone"), "Asia/Shanghai");
  await act(async () => saved({ name: "Other", zone: "Asia/Shanghai" }));
  expect(shown()).toEqual(["Same", "Asia/Shanghai", ""]);
  await act(async () => changeElsewhere({ name: "Another", zone: "Europe/Paris" }));
  expect(shown()).toEqual(["Same", "Europe/Paris", ""]);
});

it("follows again in a field once that is saved, one typed to the very same before as well", async () => {
  await draw(<Form />);
  await type(field("name"), "Same");
  await act(async () => changeElsewhere({ name: "Same", zone: "UTC" }));
  await type(field("name"), "Mine");
  await act(async () => saved({ name: "Mine", zone: "UTC" }));
  await act(async () => changeElsewhere({ name: "Other", zone: "UTC" }));
  expect(shown()).toEqual(["Other", "UTC", ""]);
});
