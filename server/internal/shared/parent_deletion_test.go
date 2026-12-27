package shared_test

import (
	"context"
	"errors"
	"reflect"
	"slices"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// The two events are what their subscribers and the webhooks have always
// got: a project's names it alone, a workspace's lists the projects that went
// with it, each as the old id of a change; and what is read from each is what
// it was built from.
func TestADeletionEventReadsAsItWasBuilt(t *testing.T) {
	t.Parallel()
	ws, p, q, by := uuid.NewV7(), uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
	at := time.Date(2026, 11, 20, 9, 0, 0, 123456000, time.UTC)
	for name, tt := range map[string]struct {
		event, want shared.Event
		read        shared.ParentDeletion
	}{
		"project": {shared.ProjectDeletion{WorkspaceID: ws, ProjectID: p, By: by, At: at}.Event(),
			shared.Event{Type: "project.deleted", Entity: shared.EntityRef{Kind: "project", ID: p}, WorkspaceID: ws, ProjectID: p, ActorID: &by, OccurredAt: at},
			shared.ParentDeletion{Projects: []uuid.UUID{p}, At: at, By: by}},
		"workspace": {shared.WorkspaceDeletion{WorkspaceID: ws, Projects: []uuid.UUID{p, q}, By: by, At: at}.Event(),
			shared.Event{Type: "workspace.deleted", Entity: shared.EntityRef{Kind: "workspace", ID: ws}, WorkspaceID: ws, ActorID: &by, OccurredAt: at,
				Changes: []shared.Change{{Field: "project", OldID: &p}, {Field: "project", OldID: &q}}},
			shared.ParentDeletion{Projects: []uuid.UUID{p, q}, WorkspaceID: ws, At: at, By: by}},
		"workspace without projects": {shared.WorkspaceDeletion{WorkspaceID: ws, By: by, At: at}.Event(),
			shared.Event{Type: "workspace.deleted", Entity: shared.EntityRef{Kind: "workspace", ID: ws}, WorkspaceID: ws, ActorID: &by, OccurredAt: at, Changes: []shared.Change{}},
			shared.ParentDeletion{Projects: []uuid.UUID{}, WorkspaceID: ws, At: at, By: by}},
	} {
		t.Run(name, func(t *testing.T) {
			if tt.event.ID == uuid.Nil() {
				t.Errorf("the event has no id of its own: tt.event.ID = %+v", tt.event.ID)
			}
			tt.want.ID = tt.event.ID
			if !reflect.DeepEqual(tt.event, tt.want) {
				t.Errorf("Event() = %+v\nwant      %+v", tt.event, tt.want)
			}
			if got, err := shared.ReadParentDeletion(tt.event); err != nil || !reflect.DeepEqual(got, tt.read) {
				t.Errorf("ReadParentDeletion() = %+v, %v\nwant %+v", got, err, tt.read)
			}
		})
	}
}

// An event that is not whole, or tells more than its reader knows, is refused
// before the subscriber does anything with it.
func TestADeletionEventOfAnotherShapeIsRefused(t *testing.T) {
	t.Parallel()
	ws, p, q, by := uuid.NewV7(), uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
	project := shared.ProjectDeletion{WorkspaceID: ws, ProjectID: p, By: by, At: time.Now()}
	workspace := shared.WorkspaceDeletion{WorkspaceID: ws, Projects: []uuid.UUID{p}, By: by, At: time.Now()}
	second := func(c shared.Change) func(*shared.Event) {
		return func(e *shared.Event) { e.Changes = append(e.Changes, c) }
	}
	text, zero := "bad", uuid.Nil()
	either := map[string]func(*shared.Event){
		"no actor":     func(e *shared.Event) { e.ActorID = nil },
		"zero actor":   func(e *shared.Event) { e.ActorID = &zero },
		"no moment":    func(e *shared.Event) { e.OccurredAt = time.Time{} },
		"no workspace": func(e *shared.Event) { e.WorkspaceID = zero },
		"no entity":    func(e *shared.Event) { e.Entity.ID = zero },
		"another kind": func(e *shared.Event) { e.Entity.Kind = "issue" },
		"another type": func(e *shared.Event) { e.Type = "unknown" },
		"another id":   func(e *shared.Event) { e.Entity.ID = q },
	}
	for _, of := range []struct {
		event   shared.Event
		changes []map[string]func(*shared.Event)
	}{
		{project.Event(), []map[string]func(*shared.Event){either, {
			"a change":      second(shared.Change{Field: "project", OldID: &q}),
			"other project": func(e *shared.Event) { e.ProjectID = q },
		}}},
		{workspace.Event(), []map[string]func(*shared.Event){either, {
			"a project of its own": func(e *shared.Event) { e.ProjectID = p },
			"other workspace":      func(e *shared.Event) { e.WorkspaceID = uuid.NewV7() },
			"another field":        second(shared.Change{Field: "other", OldID: &q}),
			"no old id":            second(shared.Change{Field: "project"}),
			"zero old id":          second(shared.Change{Field: "project", OldID: &zero}),
			"a new id":             second(shared.Change{Field: "project", OldID: &q, NewID: &q}),
			"an old text":          second(shared.Change{Field: "project", OldID: &q, Old: &text}),
			"a new text":           second(shared.Change{Field: "project", OldID: &q, New: &text}),
			"a project twice":      second(shared.Change{Field: "project", OldID: &p}),
		}}},
	} {
		for _, group := range of.changes {
			for name, change := range group {
				t.Run(of.event.Type+"/"+name, func(t *testing.T) {
					e := of.event
					e.Changes = slices.Clone(e.Changes)
					change(&e)
					subscriber := shared.OnParentDeletion("probe", func(context.Context, shared.ParentDeletion) error {
						t.Error("handed to the subscriber")
						return nil
					})
					if err := subscriber.Handle(t.Context(), e); err == nil {
						t.Error("taken")
					}
				})
			}
		}
	}
}

// The subscriber takes both events, in the publisher's context, its
// transaction, and its failure is the publisher's.
func TestOnParentDeletionHandsTheDeletionOver(t *testing.T) {
	t.Parallel()
	ws, by, failure := uuid.NewV7(), uuid.NewV7(), errors.New("insert failed")
	want := shared.ParentDeletion{Projects: []uuid.UUID{}, WorkspaceID: ws, At: time.Now(), By: by}
	subscriber := shared.OnParentDeletion("probe", func(ctx context.Context, d shared.ParentDeletion) error {
		if ctx != t.Context() || !reflect.DeepEqual(d, want) {
			t.Errorf("handed %+v, want %+v in the publisher's context", d, want)
		}
		return failure
	})
	if subscriber.Name != "probe" || !slices.Equal(subscriber.Types, []string{"project.deleted", "workspace.deleted"}) || subscriber.HandleAll != nil {
		t.Errorf("subscriber = %+v", subscriber)
	}
	if err := subscriber.Handle(t.Context(), shared.WorkspaceDeletion{WorkspaceID: ws, By: by, At: want.At}.Event()); err != failure {
		t.Errorf("Handle() = %v, want the subscriber's failure", err)
	}
}
