-- A change of the description is in the activity as who made it and when, not as what it said: everyone who reads the
-- work item reads its activity, while its earlier descriptions, issue_description_versions, are for its project's
-- admins and members alone. The rows written with the texts lose them here. No index holds either column.

-- +goose Up
UPDATE issue_activities SET old_value = NULL, new_value = NULL
    WHERE field = 'description' AND (old_value IS NOT NULL OR new_value IS NOT NULL);

-- +goose Down
-- Nothing to undo: the texts are gone, and the program before this one reads a row without them.
