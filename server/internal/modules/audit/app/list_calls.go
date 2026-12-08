package app

import (
	"context"
	"encoding/json"
	"errors"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/audit/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// ListCalls reads the caller's own call log a page at a time (listApiCalls,
// M8 design 3.10, M8 P3a spec §2.5, R12).
type ListCalls struct{ log CallLog }

// NewListCalls returns the use case, reading the log from log.
func NewListCalls(log CallLog) *ListCalls { return &ListCalls{log: log} }

// CallPage is a page of the caller's call log: its calls, newest first, and
// the cursor of the next page, "" on the last.
type CallPage struct {
	Calls      []domain.Call
	NextCursor string
}

// Execute answers the page of the caller's calls that limit and cursor ask
// for, from the newest when cursor is nil, by the token tokenID alone when
// it is not nil. The log is read by the actor's account alone, so a token
// of another account's gives an empty page. A cursor that
// shared.DecodeCursor refuses for this list is 400 bad_request and a limit
// outside 1–100 422 validation_failed, the cursor first, before anything is
// read. It reads one row more than the page to tell whether another
// follows.
func (u *ListCalls) Execute(ctx context.Context, tokenID *uuid.UUID, limit *int, cursor *string) (CallPage, error) {
	actor, err := shared.RequireActor(ctx)
	if err != nil {
		return CallPage{}, err
	}
	var after *CallCursor
	if cursor != nil {
		after = new(CallCursor)
		if err := shared.DecodeCursor(*cursor, after); err != nil {
			return CallPage{}, err
		}
	}
	size, err := shared.PageSize(limit)
	if err != nil {
		return CallPage{}, err
	}
	rows, err := u.log.ListCalls(ctx, actor.UserID, tokenID, after, size+1)
	if err != nil {
		return CallPage{}, err
	}
	page := CallPage{Calls: []domain.Call{}}
	if len(rows) > size {
		rows = rows[:size]
		last := rows[size-1]
		if page.NextCursor, err = shared.EncodeCursor(CallCursor{CreatedAt: last.CreatedAt, ID: last.ID}); err != nil {
			return CallPage{}, err
		}
	}
	page.Calls = append(page.Calls, rows...)
	return page, nil
}

// errCallCursorShape is a call cursor that is not [created_at, id].
var errCallCursorShape = errors.New("the cursor is not [created_at, id]")

// MarshalJSON writes the cursor as [created_at, id], created_at in UTC, so
// that each place in the list has exactly one spelling.
func (c CallCursor) MarshalJSON() ([]byte, error) {
	return json.Marshal([2]string{c.CreatedAt.UTC().Format(time.RFC3339Nano), c.ID.String()})
}

// UnmarshalJSON reads an array of exactly two strings, an RFC 3339 time and
// a uuid. It also reads spellings of them that MarshalJSON never writes,
// such as the time at an offset or upper-case hex; shared.DecodeCursor
// refuses those.
func (c *CallCursor) UnmarshalJSON(b []byte) error {
	var parts []string
	if err := json.Unmarshal(b, &parts); err != nil {
		return err
	}
	if len(parts) != 2 {
		return errCallCursorShape
	}
	at, err := time.Parse(time.RFC3339Nano, parts[0])
	if err != nil {
		return err
	}
	id, err := uuid.Parse(parts[1])
	if err != nil {
		return err
	}
	*c = CallCursor{CreatedAt: at, ID: id}
	return nil
}
