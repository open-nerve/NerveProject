// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { expect, it, vi } from "vitest";
import { button, draw } from "@/lib/fake-dom";
import { SwitchAccountDropdown } from "./switch-account-dropdown";

const ann = { display_name: "ann", first_name: "Ann", last_name: "Lee", email: "ann@example.com" };
const account = vi.hoisted(() => ({ data: undefined as { first_name: string; email: string } | undefined }));
vi.mock("@/hooks/store/user", () => ({ useUser: () => account }));
const picture = vi.hoisted(() => ({ url: undefined as string | undefined }));
vi.mock("@/hooks/use-profile-image", () => ({ useProfileImage: () => picture }));
vi.mock("./switch-account-modal", () => ({ SwitchAccountModal: () => null }));

it.each([
  { shows: "the account's picture", url: "blob:ann" },
  { shows: "a letter in its place", url: undefined },
])("the button that shows $shows is named by the account once", async ({ url }) => {
  account.data = ann;
  picture.url = url;
  await draw(<SwitchAccountDropdown />);
  // the button's own words, and none of the picture's
  expect(button("Ann Lee").querySelector("img:not([alt=''])")).toBeNull();
});

it.each([
  { has: "a name", data: ann, letter: "A" },
  { has: "no name yet but the one typed", data: { ...ann, first_name: "" }, typed: "Zoe Fox", letter: "Z" },
  { has: "no name at all", data: { ...ann, first_name: "", email: "kim@example.com" }, letter: "k" },
])("in place of a picture, the letter of what the button says, for an account with $has", async (row) => {
  account.data = row.data;
  picture.url = undefined;
  await draw(<SwitchAccountDropdown fullName={row.typed} />);
  expect(document.querySelector('button [aria-hidden="true"]')?.textContent).toBe(row.letter);
});
