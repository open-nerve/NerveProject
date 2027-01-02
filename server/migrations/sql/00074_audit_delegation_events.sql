-- +goose Up
-- An event survives credential expiry. No URL, body, raw error or token.
CREATE TABLE delegation_events (
    id uuid PRIMARY KEY,
    actor_id uuid NOT NULL,
    connection_id uuid NOT NULL,
    event text NOT NULL CHECK(event IN ('consent','replace','deny','disconnect','exchange','refresh','replay','revoke','invalidated')),
    created_at timestamptz NOT NULL
);
CREATE INDEX delegation_events_actor_idx ON delegation_events(actor_id,created_at DESC,id DESC);
CREATE INDEX delegation_events_expiry_idx ON delegation_events(created_at);

-- +goose Down
DROP TABLE delegation_events;
