// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { MemoryRouter } from "react-router";
import type { IssueActivity } from "@nerve/api-client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { saidIn } from "@/lib/fake-languages";
import { IssueActivityItem } from "./activity-list";

// What a work item's activity says of each change nerve writes, a whole sentence in each of the page's languages: who
// did it, what, and how long ago; and the pages it links to.

const held = vi.hoisted(() => ({ activity: undefined as IssueActivity | undefined }));
vi.mock("@/hooks/store/use-issue-detail", () => ({
  useIssueDetail: () => ({ activity: { getActivityById: () => held.activity } }),
}));
vi.mock("@/hooks/store/use-label", () => ({ useLabel: () => ({ getLabelById: () => ({ color: "#00ff00" }) }) }));
vi.mock("@/hooks/use-actor-name", () => ({ useActorName: () => ({ name: "Alice", member: true }) }));
vi.mock("@/hooks/use-platform-os", () => ({ usePlatformOS: () => ({ isMobile: false }) }));

beforeEach(() => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 24, 12), toFake: ["Date"] });
  return () => vi.useRealTimers();
});

type Row = Partial<IssueActivity> & { field: string | null };

/** What the row of an activity says in the language, and where its links go. */
async function said(language: "en" | "zh-CN", row: Row) {
  held.activity = {
    id: "a",
    issue_id: "i",
    project_id: "p",
    actor_id: "u-alice",
    verb: "updated",
    old_value: null,
    new_value: null,
    old_identifier: null,
    new_identifier: null,
    created_at: "2026-12-21T12:00:00Z",
    ...row,
  };
  const item = (
    <MemoryRouter>
      <IssueActivityItem activityId="a" issueId="i" workspaceSlug="ws" ends={undefined} />
    </MemoryRouter>
  );
  return saidIn(language, item, async (host) => {
    await act(async () => {});
    return {
      text: host.textContent?.replace(/\s+/g, " ").trim(),
      links: Array.from(host.querySelectorAll("a"), (link) => link.getAttribute("href")),
    };
  });
}

const added = (field: string, name: string, id = "x"): Row => ({
  field,
  old_value: "",
  new_value: name,
  new_identifier: id,
});
const removed = (field: string, name: string, id = "x"): Row => ({
  field,
  old_value: name,
  new_value: "",
  old_identifier: id,
});

/** Each change: nerve's row, and its sentence in English and in Chinese, between who and when. */
const SENTENCES: [Row, english: string, chinese: string][] = [
  [{ field: null, verb: "created" }, "created the work item.", "创建了工作项。"],
  [{ field: "name", old_value: "Old", new_value: "New" }, "set the name to New.", "将标题设为 New。"],
  [{ field: "description" }, "updated the description.", "更新了描述。"],
  [{ field: "state", old_value: "Todo", new_value: "Done" }, "set the state to Done.", "将状态设为 Done。"],
  [{ field: "priority", old_value: "none", new_value: "urgent" }, "set the priority to urgent.", "将优先级设为 紧急。"],
  [added("parent", "WEB-2"), "set the parent to WEB-2.", "将父工作项设为 WEB-2。"],
  [removed("parent", "WEB-2"), "removed the parent WEB-2.", "移除了父工作项 WEB-2。"],
  [added("start_date", "2026-12-04"), "set the start date to Dec 04, 2026.", "将开始日期设为 2026年12月4日。"],
  [removed("start_date", "2026-12-04"), "removed the start date.", "移除了开始日期。"],
  [added("target_date", "2026-12-04"), "set the due date to Dec 04, 2026.", "将截止日期设为 2026年12月4日。"],
  [removed("target_date", "2026-12-04"), "removed the due date.", "移除了截止日期。"],
  [added("labels", "Bug"), "added a new label Bug", "添加了标签 Bug"],
  [removed("labels", "Bug"), "removed the label Bug", "移除了标签 Bug"],
  [added("assignees", "Bob"), "added a new assignee Bob.", "添加了负责人 Bob。"],
  [removed("assignees", "Bob"), "removed the assignee Bob.", "移除了负责人 Bob。"],
  [
    { ...added("cycles", "Sprint 1"), verb: "created" },
    "added this work item to the cycle Sprint 1",
    "将工作项加入了周期 Sprint 1",
  ],
  [added("cycles", "Sprint 1"), "set the cycle to Sprint 1", "将周期设为 Sprint 1"],
  [
    { ...removed("cycles", "Sprint 1"), verb: "deleted" },
    "removed the work item from the cycle Sprint 1",
    "将工作项移出了周期 Sprint 1",
  ],
  [
    { ...added("modules", "Core"), verb: "created" },
    "added this work item to the module Core",
    "将工作项加入了模块 Core",
  ],
  [
    { ...removed("modules", "Core"), verb: "deleted" },
    "removed the work item from the module Core",
    "将工作项移出了模块 Core",
  ],
  [{ ...added("link", "https://a.example"), verb: "created" }, "added link.", "添加了链接。"],
  [added("link", "https://a.example"), "updated the link.", "更新了链接。"],
  [{ ...removed("link", "https://a.example"), verb: "deleted" }, "removed this link.", "移除了链接。"],
  [{ field: "attachment", verb: "created" }, "uploaded a new attachment.", "上传了附件。"],
  [{ field: "attachment", verb: "deleted" }, "removed an attachment.", "移除了附件。"],
  [{ field: "archived_at", new_value: "manual_archive" }, "archived the work item.", "归档了工作项。"],
  [{ field: "archived_at", old_value: "archive", new_value: "restore" }, "restored the work item.", "恢复了工作项。"],
  [added("relates_to", "WEB-2"), "marked that this work item relates to WEB-2.", "将工作项标记为与 WEB-2 相关。"],
  [removed("relates_to", "WEB-2"), "removed the relation from WEB-2.", "将工作项标记为不再与 WEB-2 相关。"],
  [added("duplicate", "WEB-2"), "marked this work item as duplicate of WEB-2.", "将工作项标记为 WEB-2 的重复项。"],
  [
    removed("duplicate", "WEB-2"),
    "removed this work item as a duplicate of WEB-2.",
    "将工作项标记为不再是 WEB-2 的重复项。",
  ],
  [added("blocking", "WEB-2"), "marked this work item is blocking work item WEB-2.", "将工作项标记为阻塞 WEB-2。"],
  [removed("blocking", "WEB-2"), "removed the blocking work item WEB-2.", "将工作项标记为不再阻塞 WEB-2。"],
  [added("blocked_by", "WEB-2"), "marked this work item is being blocked by WEB-2.", "将工作项标记为被 WEB-2 阻塞。"],
  [
    removed("blocked_by", "WEB-2"),
    "removed this work item being blocked by work item WEB-2.",
    "将工作项标记为不再被 WEB-2 阻塞。",
  ],
  // a triage's verb is the status the work item was moved to
  [{ field: "intake", verb: "pending" }, "ended the snooze of this work item.", "结束了这个工作项的暂缓。"],
  [{ field: "intake", verb: "snoozed" }, "snoozed this work item.", "暂缓了这个工作项。"],
  [{ field: "intake", verb: "accepted" }, "accepted this work item from intake.", "从收集箱接受了这个工作项。"],
  [{ field: "intake", verb: "declined" }, "declined this work item from intake.", "从收集箱拒绝了这个工作项。"],
  [{ field: "intake", verb: "duplicate" }, "marked this work item as a duplicate.", "将这个工作项标为重复。"],
];

describe("a work item's activity", () => {
  it.each(SENTENCES)("of %o says it whole, in English and in Chinese", async (row, english, chinese) => {
    expect((await said("en", row)).text).toBe(`Alice ${english} 3 days ago`);
    expect((await said("zh-CN", row)).text).toBe(`Alice ${chinese} 3 天前`);
  });

  it.each<[Row, string]>([
    [added("assignees", "Bob", "u-bob"), "/ws/profile/u-bob"],
    [removed("assignees", "Bob", "u-bob"), "/ws/profile/u-bob"],
    [{ ...added("cycles", "Sprint 1", "c1"), verb: "created" }, "/ws/projects/p/cycles/c1"],
    [{ ...removed("cycles", "Sprint 1", "c1"), verb: "deleted" }, "/ws/projects/p/cycles/c1"],
    [{ ...added("modules", "Core", "m1"), verb: "created" }, "/ws/projects/p/modules/m1"],
    [{ ...removed("modules", "Core", "m1"), verb: "deleted" }, "/ws/projects/p/modules/m1"],
    [{ ...added("link", "https://new.example"), old_value: "https://old.example" }, "https://new.example"],
    [{ ...removed("link", "https://old.example"), verb: "deleted" }, "https://old.example"],
  ])("of %o links who did it, and what it names or last named", async (row, href) => {
    expect((await said("en", row)).links).toEqual(["/ws/profile/u-alice", href]);
  });

  // the contract leaves the verb open: a status nerve does not write today is said generically
  it.each(["reopened", "constructor"])(
    "of a triage to %s, a status it does not name, says so generically",
    async (to) => {
      const row = { field: "intake", verb: to } as unknown as Row;
      expect((await said("en", row)).text).toBe("Alice updated the intake status of this work item. 3 days ago");
    }
  );

  it.each(["inbox", "constructor", "votes"])(
    "of the field %s, which nerve does not write, says nothing",
    async (field) => {
      expect((await said("en", { field })).text).toBe("");
    }
  );
});
