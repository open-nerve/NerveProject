// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act, type PropsWithChildren } from "react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { beforeEach, expect, it, vi } from "vitest";
import { RowLink } from "@/components/common/row-link";
import { draw, host } from "@/lib/fake-dom";
import { issueOf } from "@/store/issue/fake-issues";
import { IssueProperties } from "./all-properties";

let identifier: string | undefined;
vi.mock("@/hooks/store/use-project", () => ({
  useProject: () => ({ getProjectById: () => (identifier ? { identifier } : undefined) }),
}));
vi.mock("@/hooks/store/use-project-state", () => ({ useProjectState: () => ({ getStateById: () => undefined }) }));
vi.mock("../../issue-detail/use-issue-operations", () => ({ useDetailCommand: () => vi.fn() }));
vi.mock("@makeplane/propel/components/tooltip", () => ({ Tooltip: ({ children }: PropsWithChildren) => children }));
vi.mock("@/components/dropdowns/date", () => ({ DateDropdown: () => null }));
vi.mock("@/components/dropdowns/member/dropdown", () => ({ MemberDropdown: () => null }));
vi.mock("@/components/dropdowns/priority", () => ({ PriorityDropdown: () => null }));
vi.mock("@/components/dropdowns/state/dropdown", () => ({ StateDropdown: () => null }));
vi.mock("./labels", () => ({ IssuePropertyLabels: () => null }));
const opened = vi.fn();
function Location() {
  const location = useLocation();
  return <output>{location.pathname + location.hash}</output>;
}
beforeEach(() => {
  identifier = "WEB";
  opened.mockClear();
});
async function render(archived = false, sequence = 42) {
  const issue = {
    ...issueOf("parent"),
    sequence_id: sequence,
    sub_issues_count: 2,
    archived_at: archived ? "2026-10-31T00:00:00Z" : null,
  };
  await draw(
    <MemoryRouter initialEntries={["/ws/projects/A/issues"]}>
      <Routes>
        <Route
          path="/:workspaceSlug/*"
          element={
            <>
              <IssueProperties
                issue={issue}
                updateIssue={undefined}
                displayProperties={{ sub_issue_count: true }}
                isReadOnly
                className=""
              />
              <Location />
            </>
          }
        />
      </Routes>
    </MemoryRouter>
  );
}
it.each([false, true])(
  "clicks the visible %s archived count and reaches browse without a fragment",
  async (archived) => {
    await render(archived);
    const count = host.querySelector<HTMLElement>(".text-caption-sm-regular")!;
    expect(count.textContent).toBe("2");
    await act(async () => count.click());
    expect(host.querySelector("output")?.textContent).toBe("/ws/browse/WEB-42");
  }
);
it("provides a named keyboard link", async () => {
  await render();
  const link = host.querySelector("a")!;
  expect(link.getAttribute("aria-label")).toBe("common.sub_work_items: 2");
  link.focus();
  expect(document.activeElement).toBe(link);
});
it("shows a plain count while the project directory is unavailable", async () => {
  identifier = undefined;
  await render();
  expect(host.querySelector("a")).toBeNull();
  expect(host.querySelector(".text-caption-sm-regular")?.textContent).toBe("2");
  await act(async () => host.querySelector<HTMLElement>(".text-caption-sm-regular")!.click());
  expect(host.querySelector("output")?.textContent).toBe("/ws/projects/A/issues");
});
it.each([0, -1, Number.NaN, Number.MAX_SAFE_INTEGER + 1])(
  "does not generate a URL for invalid sequence %s",
  async (sequence) => {
    await render(false, sequence);
    expect(host.querySelector("a")).toBeNull();
  }
);
async function renderAttachments(attachment_count: number, shown: boolean | undefined) {
  await draw(
    <MemoryRouter initialEntries={["/ws/projects/A/issues"]}>
      <Routes>
        <Route
          path="/:workspaceSlug/*"
          element={
            <div data-linked-row>
              <RowLink href="/ws/browse/WEB-42" onClick={opened}>
                Files
              </RowLink>
              <IssueProperties
                issue={{ ...issueOf("files"), attachment_count }}
                updateIssue={undefined}
                displayProperties={{ attachment_count: shown }}
                isReadOnly
                className=""
              />
            </div>
          }
        />
      </Routes>
    </MemoryRouter>
  );
}
const attachmentChip = () =>
  [...host.querySelectorAll(".sr-only")].find((node) => node.textContent === "content_files.title")?.parentElement;
it.each([1, 51])("shows the real attachment count %i on a row with a spoken name", async (count) => {
  await renderAttachments(count, true);
  const chip = attachmentChip()!;
  expect(chip.textContent).toBe(`content_files.title${count}`);
  expect(chip.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
  // The count is information, not a control: a click on it is one on the row's link, which opens the work item.
  await act(async () => chip.click());
  expect(opened).toHaveBeenCalledTimes(1);
});
it.each([
  [0, true],
  [51, false],
  [51, undefined],
] as const)("shows no attachment count for %i when the property is %s", async (count, shown) => {
  await renderAttachments(count, shown);
  expect(attachmentChip()).toBeUndefined();
  expect(host.textContent).not.toContain(String(count || "content_files"));
});
