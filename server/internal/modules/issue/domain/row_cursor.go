package domain

import (
	"encoding/json"
	"errors"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// RowCursor is the position of the last row of a page of rows in the order
// of a moment of theirs and their id: a work item's comments and activities
// and the caller's drafts by when they were created, a description's versions
// by when they were last saved.
type RowCursor struct {
	At time.Time
	ID uuid.UUID
}

// ParseRowCursor is the position a request's cursor gives, nil for none.
func ParseRowCursor(cursor *string) (*RowCursor, error) {
	if cursor == nil {
		return nil, nil
	}
	after := &RowCursor{}
	if err := shared.DecodeCursor(*cursor, after); err != nil {
		return nil, err
	}
	return after, nil
}

var errRowCursorShape = errors.New("the cursor must contain exactly a timestamp and a nonzero UUID")

// MarshalJSON writes the two-element payload for shared.EncodeCursor in UTC.
func (c RowCursor) MarshalJSON() ([]byte, error) {
	if c.ID == (uuid.UUID{}) {
		return nil, errRowCursorShape
	}
	return json.Marshal([2]string{c.At.UTC().Format(time.RFC3339Nano), c.ID.String()})
}

// UnmarshalJSON reads the two-element payload for shared.DecodeCursor.
func (c *RowCursor) UnmarshalJSON(b []byte) error {
	var parts []string
	if err := json.Unmarshal(b, &parts); err != nil {
		return err
	}
	if len(parts) != 2 {
		return errRowCursorShape
	}
	at, err := time.Parse(time.RFC3339Nano, parts[0])
	if err != nil {
		return err
	}
	id, err := uuid.Parse(parts[1])
	if err != nil {
		return err
	}
	if id == (uuid.UUID{}) {
		return errRowCursorShape
	}
	*c = RowCursor{At: at.UTC(), ID: id}
	return nil
}
