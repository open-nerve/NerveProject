-- +goose Up
-- Immutable proof of one committed personal inbox batch. Operation ids
-- identify evidence across module boundaries, without a cross-module FK.
CREATE TABLE notification_mark_batches (
    operation_id uuid NOT NULL,
    receiver_id uuid NOT NULL,
    tab text NOT NULL,
    requested_kind text NOT NULL,
    archived boolean NOT NULL,
    snoozed boolean NOT NULL,
    ordinal integer NOT NULL,
    cutoff timestamptz NOT NULL,
    scope_digest text NOT NULL,
    marked integer NOT NULL,
    last_id uuid NOT NULL,
    terminal boolean NOT NULL,
    expires_at timestamptz NOT NULL,
    PRIMARY KEY (operation_id,tab,ordinal),
    CONSTRAINT notification_mark_batches_check CHECK (
        tab IN ('all','mentions') AND requested_kind IN ('both',tab) AND NOT (archived AND snoozed)
        AND ordinal >= 1 AND marked BETWEEN 0 AND 1000
        AND terminal = (marked < 1000) AND length(scope_digest) = 64 AND cutoff < expires_at
    )
);
CREATE INDEX notification_mark_batches_expiry_idx ON notification_mark_batches(expires_at);

-- +goose Down
DROP TABLE notification_mark_batches;
