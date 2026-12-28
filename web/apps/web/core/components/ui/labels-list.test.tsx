// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { saidIn } from "@/lib/fake-languages";
import { labelOf, projectOf } from "@/store/project/fake-projects";
import { IssueLabelsList } from "./labels-list";

// the texts are the app's own
vi.unmock("@nerve/i18n");

// The hint opens on a pointer's hover; here it is the element's title.
vi.mock("@makeplane/propel/components/tooltip", () => ({
  Tooltip: ({ label, children }: { label: string; children: ReactNode }) => <div title={label}>{children}</div>,
}));

const labels = ["Bug", "Docs"].map((name) => labelOf(projectOf("A", "ws"), name, 1));
it.each([
  { language: "en", count: 1, says: "1 Label", hint: "Labels: Bug" },
  { language: "en", count: 2, says: "2 Labels", hint: "Labels: Bug, Docs" },
  { language: "zh-CN", count: 2, says: "2 个标签", hint: "标签: Bug, Docs" },
] as const)(
  "says how many labels there are, and which, in $language: $says",
  async ({ language, count, says, hint }) => {
    const said = await saidIn(language, <IssueLabelsList labels={labels.slice(0, count)} />, (host) => [
      host.textContent,
      host.querySelector("[title]")?.getAttribute("title"),
    ]);
    expect(said).toEqual([says, hint]);
  }
);
