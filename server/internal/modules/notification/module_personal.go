package notification

import (
	"context"
	"fmt"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/notification/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/notification/domain"
)

func (p Provided) ExpireMarkBatches(ctx context.Context, now time.Time) error {
	return p.store.ExpireMarkBatches(ctx, now)
}

type PersonalChange = app.PersonalChange
type PersonalEffect = app.PersonalEffect

func (m *Module) InspectPersonal(ctx context.Context, c PersonalChange) (PersonalEffect, error) {
	return m.personal.InspectPersonal(ctx, c)
}
func (m *Module) ApplyPersonal(ctx context.Context, c PersonalChange, protect func(context.Context, PersonalEffect) error, receipt func(context.Context, PersonalEffect) error) error {
	return m.personal.ApplyPersonal(ctx, c, protect, receipt)
}

type InboxItem struct {
	ID, Project                               uuid.UUID
	At                                        time.Time
	Key, Title, After, Field, Excerpt, Sender string
	ReadAt, ArchivedAt, SnoozedTill           *time.Time
}

func (m *Module) PersonalCounts(ctx context.Context, slug string) ([2]int, error) {
	n, err := m.uc.GetUnreadCount.Execute(ctx, slug)
	return [2]int{n.All, n.Mentions}, err
}

func (m *Module) PersonalTab(ctx context.Context, slug, tab, cursor string, read *bool, snoozed, archived bool, limit int) ([]InboxItem, bool, error) {
	var after *string
	if cursor != "" {
		after = &cursor
	}
	kind := domain.Tab(tab)
	page, err := m.uc.ListNotifications.Execute(ctx, slug, domain.ListValues{FilterValues: domain.FilterValues{Tab: &kind, Snoozed: &snoozed, Archived: &archived}, Read: read}, &limit, after)
	if err != nil {
		return nil, false, err
	}
	out := make([]InboxItem, 0, len(page.Data))
	for _, row := range page.Data {
		next, err := domain.EncodeListCursor(domain.ListCursor{ID: row.ID, CreatedAt: row.CreatedAt})
		if err != nil {
			return nil, false, err
		}
		i := row.Data.Issue
		r := InboxItem{ID: row.ID, Project: row.ProjectID, At: row.CreatedAt, Key: fmt.Sprintf("%s-%d", i.Identifier, i.SequenceID), Title: i.Name,
			After: next, Field: row.Data.Change.Field, Sender: string(row.Sender),
			ReadAt: row.State.ReadAt, ArchivedAt: row.State.ArchivedAt, SnoozedTill: row.State.SnoozedTill}
		if v := row.Data.Change.Excerpt; v != nil {
			r.Excerpt = *v
		}
		out = append(out, r)
	}
	return out, page.NextCursor != nil, nil
}

type MarkRequest = app.MarkRequest
type MarkEvidence = app.MarkEvidence
type MarkHooks = app.MarkHooks

func (m *Module) MarkPersonal(ctx context.Context, r MarkRequest, h MarkHooks) error {
	return m.batches.Personal(ctx, m.batchStore, r, h)
}
func (m *Module) RemainingPersonal(ctx context.Context, r MarkRequest) (map[string]int, error) {
	return m.batches.Remaining(ctx, m.batchStore, r)
}
func (p Provided) PersonalEvidence(ctx context.Context, user uuid.UUID, ops []uuid.UUID, now time.Time) ([]MarkEvidence, error) {
	return p.store.PersonalEvidence(ctx, user, ops, now)
}
