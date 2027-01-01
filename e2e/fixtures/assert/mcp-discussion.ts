import { observe } from "../mcp-proof";
import { expect } from "@playwright/test";
import type { Database } from "../db";
import { completedLinkCrawl } from "../links";
import type { discussionSample } from "../mcp-discussion";

export async function expectDiscussionState(db: Database, sample: Awaited<ReturnType<typeof discussionSample>>) {
  observe(12);
  const { admin, member, issue, page } = sample;
  const subscribers = await db.query<{ subscriber_id: string }>(
    "SELECT subscriber_id FROM issue_subscribers WHERE issue_id=$1 AND deleted_at IS NULL",
    [issue.id]
  );
  expect(subscribers.map((s) => s.subscriber_id).toSorted()).toEqual([admin.id, member.id].toSorted());
  const notes = await db.query(
    "SELECT actor_id,trim(comment_stripped) AS body FROM issue_comments WHERE issue_id=$1 AND deleted_at IS NULL",
    [issue.id]
  );
  expect(notes).toEqual([{ actor_id: member.id, body: "Reviewed" }]);
  const reactions = await db.query<{ actor_id: string; reaction: string }>(
    "SELECT actor_id,reaction FROM issue_reactions WHERE issue_id=$1 AND deleted_at IS NULL",
    [issue.id]
  );
  expect(reactions.map((r) => r.actor_id).toSorted()).toEqual([admin.id, member.id].toSorted());
  expect(reactions.map((r) => r.reaction)).toEqual(["128077-65039", "128077-65039"]);
  const links = await db.query<{ id: string; url: string; created_by_id: string }>(
    "SELECT id,url,created_by_id FROM issue_links WHERE issue_id=$1 AND deleted_at IS NULL",
    [issue.id]
  );
  expect(links.length).toBe(1);
  expect(links[0]?.created_by_id).toBe(member.id);
  expect(links[0]?.url === page.url).toBe(true);
  const events = await db.query(
    "SELECT actor_id FROM issue_activities WHERE issue_id=$1 AND field='link' AND verb='created' AND new_value=$2 AND deleted_at IS NULL",
    [issue.id, page.url]
  );
  expect(events).toEqual([{ actor_id: member.id }]);
  const job = await completedLinkCrawl(db, links[0]!.id, page.url);
  expect(job.state).toBe("completed");
}
