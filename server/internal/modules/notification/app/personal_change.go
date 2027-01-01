package app

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/notification/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

type PersonalChange struct {
	ID    uuid.UUID
	Right string
	Until *time.Time
}
type PersonalEffect struct {
	Project, Workspace uuid.UUID
	Stamp, Key         string
	Changed            bool
}

func (c PersonalChange) patch() (domain.Patch, error) {
	var p domain.Patch
	state := c.Right == "N.read_one" || c.Right == "N.archive"
	switch c.Right {
	case "N.read_one", "N.unread":
		p.Read = &state
	case "N.archive", "N.unarchive":
		p.Archived = &state
	case "N.snooze", "N.unsnooze":
		if (c.Right == "N.snooze") != (c.Until != nil) {
			return p, shared.ErrNotVisible
		}
		p.SetSnoozed, p.SnoozedTill = true, c.Until
	default:
		return p, shared.ErrNotVisible
	}
	return p, nil
}

func (u *UpdateNotification) InspectPersonal(ctx context.Context, c PersonalChange) (PersonalEffect, error) {
	var zero PersonalEffect
	actor, err := shared.RequireActor(ctx)
	if err != nil || actor.GrantID == uuid.Nil() || !shared.ProjectScoped(ctx) {
		return zero, shared.ErrNotVisible
	}
	_, row, err := u.reach(ctx, actor, c.ID)
	if err != nil {
		return zero, err
	}
	patch, err := c.patch()
	if err != nil {
		return zero, err
	}
	_, changed, err := patch.Apply(row.State, u.d.Clock.Now())
	if err != nil {
		return zero, err
	}
	data, err := json.Marshal([]any{actor.UserID, row, c})
	if err != nil {
		return zero, err
	}
	s := row.Data.Issue
	return PersonalEffect{Workspace: row.WorkspaceID, Project: row.ProjectID, Stamp: fmt.Sprintf("%x", sha256.Sum256(data)), Key: fmt.Sprintf("%s-%d", s.Identifier, s.SequenceID), Changed: changed}, nil
}

// Invoke the original use case within the receipt transaction. The callback
// runs only after LockNotification, then rechecks the original row and caller.
func (u *UpdateNotification) ApplyPersonal(ctx context.Context, c PersonalChange, protect func(context.Context, PersonalEffect) error, receipt func(context.Context, PersonalEffect) error) error {
	p, err := c.patch()
	if err != nil {
		return err
	}
	return u.d.Tx.WithinTx(ctx, func(ctx context.Context) error {
		var effect PersonalEffect
		guarded := shared.WithDelegatedChange(ctx, func(ctx context.Context) error {
			now, err := u.InspectPersonal(ctx, c)
			if err != nil {
				return err
			}
			if err = protect(ctx, now); err != nil {
				return err
			}
			effect = now
			return nil
		})
		if _, err := u.Execute(guarded, c.ID, p); err != nil {
			return err
		}
		if effect.Stamp == "" {
			return shared.ErrNotVisible
		}
		return receipt(ctx, effect)
	})
}
