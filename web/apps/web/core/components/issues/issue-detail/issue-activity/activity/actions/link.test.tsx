// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { ReactNode } from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { IssueLinkActivity } from "./link";

const activity = vi.hoisted(() => ({ current: undefined as Record<string, unknown> | undefined }));
vi.mock("@/hooks/store/use-issue-detail", () => ({
  useIssueDetail: () => ({ activity: { getActivityById: () => activity.current } }),
}));
vi.mock("./", () => ({
  IssueActivityBlockComponent: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

let host: HTMLDivElement, root: ReturnType<typeof createRoot>;
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

it.each([
  { verb: "created", old_value: null, new_value: "https://new.example", opens: "https://new.example" },
  {
    verb: "updated",
    old_value: "https://old.example",
    new_value: "https://new.example",
    opens: "https://new.example",
  },
  { verb: "deleted", old_value: "https://old.example", new_value: "", opens: "https://old.example" },
])("opens the address that a link $verb has, or last had", async ({ opens, ...row }) => {
  activity.current = row;
  await act(async () =>
    root.render(<IssueLinkActivity activityId="a" issueId="i" workspaceSlug="ws" ends={undefined} />)
  );
  expect(host.querySelector("a")?.getAttribute("href")).toBe(opens);
});
