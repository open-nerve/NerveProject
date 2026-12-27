-- An inbox grows for as long as its account is there, and what its reads look for is few of its rows, or all of them to
-- count. So that no read goes through the whole of it, row by row: the unread ones' index holds every column that the
-- counts tell by, and has the ids in order, in which mark-all-read goes; and the mentions, the archived and the snoozed
-- ones have each an index in the list's order. Those three hold no more than what they are of.

-- +goose Up
DROP INDEX notifications_receiver_unread_idx;
CREATE INDEX notifications_receiver_unread_idx ON notifications (receiver_id, workspace_id, id)
    INCLUDE (project_id, issue_created_by_id, sender, snoozed_till)
    WHERE deleted_at IS NULL AND read_at IS NULL AND archived_at IS NULL;
CREATE INDEX notifications_receiver_mentions_idx ON notifications (receiver_id, workspace_id, created_at DESC, id DESC)
    WHERE deleted_at IS NULL AND sender = 'mentioned';
CREATE INDEX notifications_receiver_archived_idx ON notifications (receiver_id, workspace_id, created_at DESC, id DESC)
    WHERE deleted_at IS NULL AND archived_at IS NOT NULL;
CREATE INDEX notifications_receiver_snoozed_idx ON notifications (receiver_id, workspace_id, created_at DESC, id DESC)
    WHERE deleted_at IS NULL AND archived_at IS NULL AND snoozed_till IS NOT NULL;

-- +goose Down
DROP INDEX notifications_receiver_snoozed_idx;
DROP INDEX notifications_receiver_archived_idx;
DROP INDEX notifications_receiver_mentions_idx;
DROP INDEX notifications_receiver_unread_idx;
CREATE INDEX notifications_receiver_unread_idx ON notifications (receiver_id, workspace_id)
    WHERE deleted_at IS NULL AND read_at IS NULL AND archived_at IS NULL;
