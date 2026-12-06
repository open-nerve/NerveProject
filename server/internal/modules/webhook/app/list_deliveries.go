package app

import (
	"context"
	"encoding/json"
	"errors"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// ListDeliveries reads a webhook's delivery log a page at a time
// (listWebhookDeliveries, M8 design 3.7, M8 P2c spec §2.11).
type ListDeliveries struct {
	d    Deps
	logs DeliveryLogs
}

// NewListDeliveries returns the use case over d, reading the log from logs.
func NewListDeliveries(d Deps, logs DeliveryLogs) *ListDeliveries {
	return &ListDeliveries{d: d, logs: logs}
}

// Execute answers the page of the webhook id's log that limit and cursor
// ask for, from the newest when cursor is nil: the rows rendered for the
// caller alone, whoever owns the webhook now, as each holds what its owner
// reads (M8 design 3.7, re-101 S2 ②). A cursor that shared.DecodeCursor
// refuses for this list is 400 bad_request and a limit outside 1–100 422
// validation_failed, the request's structure first, before anything is
// read. Then, in one read-only snapshot, the webhook read and webhook.read
// decided as a read of it is (Deps.read): webhook.not_found, 403; then the
// log, one row more than the page to tell whether another follows.
func (u *ListDeliveries) Execute(ctx context.Context, id uuid.UUID, limit *int, cursor *string) (DeliveryPage, error) {
	actor, err := shared.RequireActor(ctx)
	if err != nil {
		return DeliveryPage{}, err
	}
	var after *LogCursor
	if cursor != nil {
		after = new(LogCursor)
		if err := shared.DecodeCursor(*cursor, after); err != nil {
			return DeliveryPage{}, err
		}
	}
	size, err := shared.PageSize(limit)
	if err != nil {
		return DeliveryPage{}, err
	}
	page := DeliveryPage{Logs: []DeliveryLog{}}
	err = u.d.read(ctx, actor, named{id: &id}, func(ctx context.Context, _ held) error {
		rows, err := u.logs.ListLogs(ctx, id, actor.UserID, after, size+1)
		if err != nil {
			return err
		}
		if len(rows) > size {
			rows = rows[:size]
			last := rows[size-1]
			if page.NextCursor, err = shared.EncodeCursor(LogCursor{CreatedAt: last.CreatedAt, ID: last.ID}); err != nil {
				return err
			}
		}
		page.Logs = append(page.Logs, rows...)
		return nil
	})
	if err != nil {
		return DeliveryPage{}, err
	}
	return page, nil
}

// errLogCursorShape is a log cursor that is not [created_at, id].
var errLogCursorShape = errors.New("the cursor is not [created_at, id]")

// MarshalJSON writes the cursor as [created_at, id], created_at in UTC, so
// that each place in the list has exactly one spelling.
func (c LogCursor) MarshalJSON() ([]byte, error) {
	return json.Marshal([2]string{c.CreatedAt.UTC().Format(time.RFC3339Nano), c.ID.String()})
}

// UnmarshalJSON reads an array of exactly two strings, an RFC 3339 time and
// a uuid. It also reads spellings of them that MarshalJSON never writes,
// such as the time at an offset or upper-case hex; shared.DecodeCursor
// refuses those.
func (c *LogCursor) UnmarshalJSON(b []byte) error {
	var parts []string
	if err := json.Unmarshal(b, &parts); err != nil {
		return err
	}
	if len(parts) != 2 {
		return errLogCursorShape
	}
	at, err := time.Parse(time.RFC3339Nano, parts[0])
	if err != nil {
		return err
	}
	id, err := uuid.Parse(parts[1])
	if err != nil {
		return err
	}
	*c = LogCursor{CreatedAt: at, ID: id}
	return nil
}
