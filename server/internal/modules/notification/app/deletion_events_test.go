package app_test

import (
	"context"
	"errors"
	"reflect"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/notification/app"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

type issueDeletion struct {
	workspace, issue uuid.UUID
	stamp            app.DeletionStamp
}
type deleteIssue func(context.Context, uuid.UUID, uuid.UUID, app.DeletionStamp) error

func (f deleteIssue) DeleteIssueNotifications(ctx context.Context, workspace, issue uuid.UUID, stamp app.DeletionStamp) error {
	return f(ctx, workspace, issue, stamp)
}

// A work item's deletion soft-deletes its notifications in the publisher's context, its transaction, at the event's
// moment and by its actor; nerve's own deletion, with no actor, by no one (M7 P1b spec 2.8). A failure is the
// publisher's: it rolls the deletion back.
func TestForgetDeletedIssue(t *testing.T) {
	ws, p, item, by := uuid.NewV7(), uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
	at := time.Date(2026, 11, 17, 9, 0, 0, 123456000, time.UTC)
	deleted := shared.Event{ID: uuid.NewV7(), Type: "issue.deleted", Entity: shared.EntityRef{Kind: "issue", ID: item}, WorkspaceID: ws, ProjectID: p, OccurredAt: at, ActorID: &by}
	auto := deleted
	auto.ActorID = nil
	for _, tt := range []struct {
		name  string
		event shared.Event
		want  issueDeletion
	}{
		{"by an account", deleted, issueDeletion{ws, item, app.DeletionStamp{At: at, By: &by}}},
		{"by the system", auto, issueDeletion{ws, item, app.DeletionStamp{At: at}}},
	} {
		t.Run(tt.name, func(t *testing.T) {
			var calls []issueDeletion
			sub := app.NewForgetDeletedIssue(deleteIssue(func(ctx context.Context, w, i uuid.UUID, s app.DeletionStamp) error {
				if ctx != t.Context() {
					t.Errorf("context replaced: ctx = %+v", ctx)
				}
				calls = append(calls, issueDeletion{w, i, s})
				return nil
			}))
			if sub.Name != "forget_deleted_issue_notifications" || !reflect.DeepEqual(sub.Types, []string{"issue.deleted"}) {
				t.Fatal(sub)
			}
			if err := sub.Handle(t.Context(), tt.event); err != nil {
				t.Fatal(err)
			}
			if !reflect.DeepEqual(calls, []issueDeletion{tt.want}) {
				t.Fatalf("calls=%+v want %+v", calls, tt.want)
			}
		})
	}
	for name, change := range map[string]func(*shared.Event){
		"type":       func(e *shared.Event) { e.Type = "issue.updated" },
		"kind":       func(e *shared.Event) { e.Entity.Kind = "issue_comment" },
		"entity":     func(e *shared.Event) { e.Entity.ID = uuid.UUID{} },
		"time":       func(e *shared.Event) { e.OccurredAt = time.Time{} },
		"workspace":  func(e *shared.Event) { e.WorkspaceID = uuid.UUID{} },
		"project":    func(e *shared.Event) { e.ProjectID = uuid.UUID{} },
		"zero actor": func(e *shared.Event) { v := uuid.UUID{}; e.ActorID = &v },
	} {
		t.Run(name, func(t *testing.T) {
			e := deleted
			change(&e)
			called := false
			sub := app.NewForgetDeletedIssue(deleteIssue(func(context.Context, uuid.UUID, uuid.UUID, app.DeletionStamp) error {
				called = true
				return nil
			}))
			if err := sub.Handle(t.Context(), e); err == nil || called {
				t.Fatalf("invalid event accepted: err=%v called=%t", err, called)
			}
		})
	}
	failed := errors.New("update failed")
	if err := app.NewForgetDeletedIssue(deleteIssue(func(context.Context, uuid.UUID, uuid.UUID, app.DeletionStamp) error {
		return failed
	})).Handle(t.Context(), deleted); !errors.Is(err, failed) {
		t.Fatalf("deletion failure = %v", err)
	}
}
