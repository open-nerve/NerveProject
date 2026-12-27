-- The least place of a member's in his sidebar is read as he is added to a project, once per member added and under the
-- project's lock (LowestSortOrder): one entry of this index, where it read the settings of the whole workspace.

-- +goose Up
CREATE INDEX project_user_properties_user_id_workspace_id_sort_order_idx ON project_user_properties (user_id, workspace_id, sort_order)
    WHERE deleted_at IS NULL;

-- +goose Down
DROP INDEX project_user_properties_user_id_workspace_id_sort_order_idx;
