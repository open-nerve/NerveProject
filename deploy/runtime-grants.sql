-- What the role nerve serves with needs when another role, the owner of the tables, runs the migrations
-- (README, "部署"). It grants to the group role nerve_runtime; the login role of nerve serve is a member of it.
-- Run it as the owner of the tables after every `nerve migrate up`: it names each table and sequence, and a new
-- migration may add one. Running it again changes nothing.
--
-- Tables get reads and writes (DML) by table: no TRUNCATE, REFERENCES, TRIGGER or DDL. Functions and types get
-- nothing here: PUBLIC may run every function and use every type by default, and River's river_job_state_in_bitmask
-- and river_job_state rely on that. A migration that adds a view grants SELECT on it here; one that takes EXECUTE
-- on a function from PUBLIC grants it here.
--
-- server/internal/bootstrap/runtime_role_test.go runs nerve on a role with exactly these grants (ready, River's
-- jobs, River's reindex, the administrator's commands), and fails when a table, view, sequence or function of the
-- schema public has other privileges than these.

GRANT USAGE ON SCHEMA public TO nerve_runtime;

-- The modules' tables.
GRANT SELECT, INSERT, UPDATE, DELETE ON users, profiles, auth_sessions, api_tokens TO nerve_runtime;
GRANT SELECT, INSERT ON oauth_clients TO nerve_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON oauth_browsers, oauth_interactions, oauth_proofs, oauth_grants, oauth_credentials TO nerve_runtime;
GRANT SELECT, INSERT ON oauth_project_limits, oauth_workspace_creations TO nerve_runtime;
GRANT SELECT, INSERT, DELETE, UPDATE ON delegation_events TO nerve_runtime;
GRANT SELECT, INSERT, DELETE, UPDATE ON mcp_calls TO nerve_runtime;
GRANT SELECT, INSERT, DELETE, UPDATE ON mcp_operation_events TO nerve_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON mcp_operation_keys, mcp_operations TO nerve_runtime;
GRANT SELECT, INSERT, UPDATE ON mcp_operation_steps TO nerve_runtime;
GRANT SELECT, INSERT, UPDATE ON workspace_permission_guards TO nerve_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON workspaces, workspace_members, workspace_user_properties, workspace_member_invites
    TO nerve_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON projects, project_members, project_user_properties, states, labels TO nerve_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON draft_issues, issues, issue_assignees, issue_labels, issue_relations, issue_links, issue_subscribers, issue_comments, issue_reactions, comment_reactions, issue_activities, issue_mentions, issue_description_versions, cycle_issues, module_issues, intake_issues
    TO nerve_runtime;

GRANT SELECT, INSERT, UPDATE, DELETE ON file_assets TO nerve_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON cycles, modules, module_members, module_links, cycle_user_properties, module_user_properties
    TO nerve_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON notifications TO nerve_runtime;
GRANT SELECT, INSERT, DELETE ON mcp_choices TO nerve_runtime;
GRANT SELECT, INSERT ON mcp_file_reservations TO nerve_runtime;
GRANT SELECT, INSERT, DELETE ON notification_mark_batches TO nerve_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON issue_views, user_favorites, user_recent_visits TO nerve_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON webhooks, webhook_logs TO nerve_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON webhook_deliveries TO nerve_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON api_activity_logs TO nerve_runtime;

-- River's tables and the sequences of their ids. River rebuilds the indexes of river_job every day with
-- REINDEX INDEX CONCURRENTLY, which takes MAINTAIN on the table (PostgreSQL 17 and later).
GRANT SELECT, INSERT, UPDATE, DELETE ON river_job, river_leader, river_queue, river_notification TO nerve_runtime;
GRANT USAGE ON SEQUENCE river_job_id_seq, river_notification_id_seq TO nerve_runtime;
GRANT MAINTAIN ON river_job TO nerve_runtime;

-- goose's record of the migrations: /readyz reads it to tell whether every migration is applied, and nerve serve,
-- nerve users and nerve workspaces to refuse a database that a newer nerve has migrated.
GRANT SELECT ON goose_db_version TO nerve_runtime;
