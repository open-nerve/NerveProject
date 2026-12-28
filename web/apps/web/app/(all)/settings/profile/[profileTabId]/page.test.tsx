// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { ComponentProps } from "react";
import { MemoryRouter } from "react-router";
import { expect, it, vi } from "vitest";
import { draw, host } from "@/lib/fake-dom";
import Page from "./page";

// The account's settings by the address's tab: a tab there is none of is not found, whoever asks; a tab there is waits
// for the account, then shows. The tab's own content is absent.

const account = vi.hoisted(() => ({ data: undefined as { id: string } | undefined }));
vi.mock("@/hooks/store/user", () => ({ useUser: () => account }));
vi.mock("next-themes", () => ({ useTheme: () => ({ resolvedTheme: "light" }) }));
vi.mock("@/components/settings/profile/sidebar", () => ({ ProfileSettingsSidebarRoot: () => null }));
vi.mock("@/components/settings/profile/content", () => ({
  ProfileSettingsContent: ({ activeTab }: { activeTab: string }) => <section data-tab={activeTab} />,
}));

/** The page at the address of tab, to the account of id, or while it is not here yet. */
async function open(profileTabId: string, id?: string) {
  account.data = id === undefined ? undefined : { id };
  await draw(
    <MemoryRouter>
      <Page {...({ params: { profileTabId } } as ComponentProps<typeof Page>)} />
    </MemoryRouter>
  );
  return {
    tab: host.querySelector("[data-tab]")?.getAttribute("data-tab"),
    notFound: host.querySelector('a[href="/"]') !== null,
    waits: host.querySelector(".animate-pulse") !== null,
  };
}

it.each([undefined, "u-alice"])("a tab there is none of is not found, not waited for (account %s)", async (id) => {
  expect(await open("nope", id)).toEqual({ tab: undefined, notFound: true, waits: false });
});

it("a tab there is waits for the account, then shows", async () => {
  expect(await open("security")).toEqual({ tab: undefined, notFound: false, waits: true });
  expect(await open("security", "u-alice")).toEqual({ tab: "security", notFound: false, waits: false });
});
