package domain

import (
	"encoding/json"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// Draft stores a personal, unfinished create payload without issue semantics.
type Draft struct {
	ID, WorkspaceID, CreatedByID uuid.UUID
	ProjectID, UpdatedByID       *uuid.UUID
	Payload                      json.RawMessage
	CreatedAt, UpdatedAt         time.Time
}

// NewDraft gives an optional project and the complete initial payload.
type NewDraft struct {
	ProjectID *uuid.UUID
	Payload   json.RawMessage
}

// DraftPatch distinguishes omitted fields from a cleared project or replaced payload.
// Base is the UpdatedAt of the draft that the change was made on, nil when the
// caller does not say: what others saved since is then replaced.
type DraftPatch struct {
	Base       *time.Time
	SetProject bool
	ProjectID  *uuid.UUID
	SetPayload bool
	Payload    json.RawMessage
}

// CheckDraftPayload refuses the values no work item can have, whatever the
// draft becomes: a NUL character in one of its two texts, which jsonb cannot
// store, and a priority that is not one, which would come back as a word the
// contract does not name. The HTTP boundary owns the rest of the structure;
// publication owns create semantics.
func CheckDraftPayload(raw json.RawMessage) error {
	var payload struct {
		Name            string    `json:"name"`
		DescriptionHTML string    `json:"description_html"`
		Priority        *Priority `json:"priority"`
	}
	if err := json.Unmarshal(raw, &payload); err != nil {
		return err
	}
	found := []*shared.FieldError{shared.CheckText("name", payload.Name), shared.CheckText("description_html", payload.DescriptionHTML)}
	if payload.Priority != nil {
		found = append(found, checkPriority(*payload.Priority))
	}
	var fields []shared.FieldError
	for _, f := range found {
		if f != nil {
			f.Field = "payload." + f.Field
			fields = append(fields, *f)
		}
	}
	if len(fields) > 0 {
		return shared.Invalid(fields...)
	}
	return nil
}
