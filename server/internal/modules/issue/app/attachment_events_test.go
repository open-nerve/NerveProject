package app

import (
	"context"
	"errors"
	"reflect"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

// attachmentChanges is the store with the one work item item, nil for none:
// insert is called with each activity it is given, and changed is the last
// change it is told of. Outside a transaction it refuses, as the port says:
// the tests handle an event in one, as its publisher does.
type attachmentChanges struct {
	item    *domain.Issue
	failure error // AttachmentIssue's
	insert  func(context.Context, ActivityRow) error
	changed *ChangedRows
}

func (f *attachmentChanges) AttachmentIssue(ctx context.Context, id uuid.UUID) (domain.Issue, bool, error) {
	if !sharedtest.InTx(ctx) {
		return domain.Issue{}, false, errors.New("AttachmentIssue outside a transaction")
	}
	if f.failure != nil || f.item == nil || f.item.ID != id {
		return domain.Issue{}, false, f.failure
	}
	return *f.item, true, nil
}

func (f *attachmentChanges) InsertActivities(ctx context.Context, rows []ActivityRow) error {
	for _, row := range rows {
		if err := f.insert(ctx, row); err != nil {
			return err
		}
	}
	return nil
}

func (f *attachmentChanges) MarkChanged(ctx context.Context, r ChangedRows) error {
	if !sharedtest.InTx(ctx) {
		return errors.New("MarkChanged outside a transaction")
	}
	f.changed = &r
	return nil
}

func attachmentEventFixture() shared.Event {
	by, id := uuid.NewV7(), uuid.NewV7()
	return shared.Event{ID: uuid.NewV7(), Type: "asset.attachment_added", OccurredAt: time.Date(2026, 11, 3, 12, 0, 0, 123000000, time.UTC), WorkspaceID: uuid.NewV7(), ProjectID: uuid.NewV7(), ActorID: &by, Entity: shared.EntityRef{Kind: "asset", ID: uuid.NewV7()}, Changes: []shared.Change{{Field: "issue", NewID: &id}}}
}

func TestAttachmentEventsPayload(t *testing.T) {
	for _, added := range []bool{true, false} {
		e := attachmentEventFixture()
		id := *e.Changes[0].NewID
		if !added {
			e.Type = "asset.attachment_deleted"
			e.Changes[0].OldID, e.Changes[0].NewID = e.Changes[0].NewID, nil
		}
		failure := errors.New("activity write rejected")
		calls := 0
		ctx := sharedtest.TxContext(t.Context())
		item := domain.Issue{ID: id, WorkspaceID: e.WorkspaceID, ProjectID: e.ProjectID}
		store := &attachmentChanges{item: &item, insert: func(got context.Context, row ActivityRow) error {
			calls++
			sharedtest.WantAll(t, row, map[string]bool{
				"in the publishing transaction": got == ctx,
				"an id":                         row.ID != uuid.Nil(),
				"of the event's work item":      row.WorkspaceID == e.WorkspaceID && row.ProjectID == e.ProjectID && row.IssueID == id,
				"the event's actor":             row.ActorID != nil && *row.ActorID == *e.ActorID,
				"the event's moment":            row.At.Equal(e.OccurredAt),
			})
			a := row.Activity
			if a.Field == nil || *a.Field != "attachment" || a.OldValue != nil || a.NewValue != nil {
				t.Errorf("private or wrong activity: %+v", a)
			}
			if added && (a.Verb != domain.VerbCreated || a.OldIdentifier != nil || a.NewIdentifier == nil || *a.NewIdentifier != e.Entity.ID) {
				t.Errorf("wrong added identity: %+v", a)
			}
			if !added && (a.Verb != domain.VerbDeleted || a.NewIdentifier != nil || a.OldIdentifier == nil || *a.OldIdentifier != e.Entity.ID) {
				t.Errorf("wrong deleted identity: %+v", a)
			}
			return failure
		}}
		s := NewAttachmentChanges(store)
		if err := s.Handle(ctx, e); !errors.Is(err, failure) || calls != 1 || store.changed != nil {
			t.Fatalf("delivery=%d %v; changed %v", calls, err, store.changed)
		}
		failure = nil
		if err := s.Handle(ctx, e); err != nil || calls != 2 {
			t.Fatalf("delivery=%d %v", calls, err)
		}
		if want := (ChangedRows{IDs: []uuid.UUID{id}, By: *e.ActorID, At: e.OccurredAt}); store.changed == nil || !reflect.DeepEqual(*store.changed, want) {
			t.Errorf("last changed %v; want %v", store.changed, want)
		}
	}
}

// An attachment's change is written on the work item it names, of the
// project and the workspace it names, or not at all.
func TestAttachmentEventsMatchTheirIssue(t *testing.T) {
	e := attachmentEventFixture()
	item := domain.Issue{ID: *e.Changes[0].NewID, WorkspaceID: e.WorkspaceID, ProjectID: e.ProjectID}
	elsewhere, moved := item, item
	elsewhere.WorkspaceID, moved.ProjectID = uuid.NewV7(), uuid.NewV7()
	unread := errors.New("the work item was not read")
	for _, tt := range []struct {
		name    string
		item    *domain.Issue
		failure error
	}{
		{"not there", nil, nil}, {"of another workspace", &elsewhere, nil}, {"of another project", &moved, nil}, {"unread", &item, unread},
	} {
		t.Run(tt.name, func(t *testing.T) {
			store := &attachmentChanges{item: tt.item, failure: tt.failure, insert: func(context.Context, ActivityRow) error {
				t.Error("an activity is written")
				return nil
			}}
			err := NewAttachmentChanges(store).Handle(sharedtest.TxContext(t.Context()), e)
			if err == nil || !errors.Is(err, tt.failure) && tt.failure != nil || store.changed != nil {
				t.Errorf("%v, changed %v; want an error and nothing written", err, store.changed)
			}
		})
	}
}

func TestAttachmentEventsRejectMalformed(t *testing.T) {
	for _, tc := range []struct {
		name  string
		alter func(*shared.Event)
	}{
		{"unknown type", func(e *shared.Event) { e.Type = "asset.other" }},
		{"missing event", func(e *shared.Event) { e.ID = uuid.Nil() }},
		{"wrong entity", func(e *shared.Event) { e.Entity.Kind = "issue" }},
		{"zero entity", func(e *shared.Event) { e.Entity.ID = uuid.Nil() }},
		{"zero workspace", func(e *shared.Event) { e.WorkspaceID = uuid.Nil() }},
		{"zero project", func(e *shared.Event) { e.ProjectID = uuid.Nil() }},
		{"missing actor", func(e *shared.Event) { e.ActorID = nil }},
		{"zero actor", func(e *shared.Event) { id := uuid.Nil(); e.ActorID = &id }},
		{"zero time", func(e *shared.Event) { e.OccurredAt = time.Time{} }},
		{"missing change", func(e *shared.Event) { e.Changes = nil }},
		{"extra change", func(e *shared.Event) { e.Changes = append(e.Changes, e.Changes[0]) }},
		{"wrong field", func(e *shared.Event) { e.Changes[0].Field = "filename" }},
		{"private old value", func(e *shared.Event) { s := "private"; e.Changes[0].Old = &s }},
		{"private new value", func(e *shared.Event) { s := "private"; e.Changes[0].New = &s }},
		{"added missing issue", func(e *shared.Event) { e.Changes[0].NewID = nil }},
		{"added zero issue", func(e *shared.Event) { id := uuid.Nil(); e.Changes[0].NewID = &id }},
		{"added old slot", func(e *shared.Event) { e.Changes[0].OldID = e.Changes[0].NewID }},
		{"deleted new slot", func(e *shared.Event) { e.Type = "asset.attachment_deleted" }},
		{"deleted missing issue", func(e *shared.Event) { e.Type = "asset.attachment_deleted"; e.Changes[0].NewID = nil }},
		{"deleted zero issue", func(e *shared.Event) {
			e.Type = "asset.attachment_deleted"
			id := uuid.Nil()
			e.Changes[0].NewID = nil
			e.Changes[0].OldID = &id
		}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e := attachmentEventFixture()
			tc.alter(&e)
			called := false
			item := domain.Issue{WorkspaceID: e.WorkspaceID, ProjectID: e.ProjectID}
			if len(e.Changes) > 0 && e.Changes[0].NewID != nil {
				item.ID = *e.Changes[0].NewID
			}
			s := NewAttachmentChanges(&attachmentChanges{item: &item, insert: func(context.Context, ActivityRow) error { called = true; return nil }})
			if err := s.Handle(sharedtest.TxContext(t.Context()), e); err == nil || called {
				t.Fatalf("malformed event reached storage: %v %t", err, called)
			}
		})
	}
	if !reflect.DeepEqual(NewAttachmentChanges(nil).Types, []string{"asset.attachment_added", "asset.attachment_deleted"}) {
		t.Fatal("subscriber omitted an event")
	}
}
