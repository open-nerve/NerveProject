// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { expect, it, vi } from "vitest";
import { button, draw } from "@/lib/fake-dom";
import { SwitchAccountDropdown } from "./switch-account-dropdown";

vi.mock("@/hooks/store/user", () => ({
  useUser: () => ({ data: { display_name: "ann", first_name: "Ann", last_name: "Lee", email: "ann@example.com" } }),
}));
const picture = vi.hoisted(() => ({ url: undefined as string | undefined }));
vi.mock("@/hooks/use-profile-image", () => ({ useProfileImage: () => picture }));
vi.mock("./switch-account-modal", () => ({ SwitchAccountModal: () => null }));

it.each([
  { shows: "the account's picture", url: "blob:ann" },
  { shows: "a letter in its place", url: undefined },
])("the button that shows $shows is named by the account once", async ({ url }) => {
  picture.url = url;
  await draw(<SwitchAccountDropdown />);
  // the button's own words, and none of the picture's
  expect(button("Ann Lee").querySelector("img:not([alt=''])")).toBeNull();
});
