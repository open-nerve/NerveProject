package app_test

import (
	"context"
	"errors"
	"reflect"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// forgetCall is a call of the webhooks' forgetting: a deleted workspace's,
// at a moment by an account.
type forgetCall struct {
	workspace uuid.UUID
	at        time.Time
	by        uuid.UUID
}

// forgetLog is a fake ForgetStore: it keeps each call, made in want's
// context, and answers err.
type forgetLog struct {
	t     *testing.T
	want  context.Context
	calls []forgetCall
	err   error
}

func (f *forgetLog) ForgetWorkspace(ctx context.Context, workspace uuid.UUID, at time.Time, by uuid.UUID) error {
	if ctx != f.want {
		f.t.Errorf("the publisher's context replaced: ctx = %+v, want %+v", ctx, f.want)
	}
	f.calls = append(f.calls, forgetCall{workspace, at, by})
	return f.err
}

// workspaceDeletion is a workspace's deletion as the workspace module
// publishes it (its DeleteWorkspace): of the workspace, at the deletion's
// moment by its actor, listing the projects it deleted.
func workspaceDeletion() (e shared.Event, ws uuid.UUID, at time.Time, by uuid.UUID) {
	ws, by, project := uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
	at = time.Date(2026, 12, 6, 9, 0, 0, 123456000, time.UTC)
	return shared.Event{ID: uuid.NewV7(), Type: "workspace.deleted", OccurredAt: at, WorkspaceID: ws, ActorID: &by,
		Entity: shared.EntityRef{Kind: "workspace", ID: ws}, Changes: []shared.Change{{Field: "project", OldID: &project}}}, ws, at, by
}

// One subscriber takes a workspace's deletion (M8 design 4.3, M8 P2b spec
// §2.7, R12): the workspace's webhooks go in the publisher's context, its
// transaction, at the event's moment and by its actor. The port's failure
// is the publisher's.
func TestForgettingADeletedWorkspacesWebhooks(t *testing.T) {
	e, ws, at, by := workspaceDeletion()
	log := &forgetLog{t: t, want: t.Context()}
	sub := app.NewForgetDeletedWorkspace(log)
	if sub.Name != "webhook_forget_deleted_workspace" || sub.HandleAll != nil || !reflect.DeepEqual(sub.Types, []string{"workspace.deleted"}) {
		t.Fatalf("subscriber %q of %v", sub.Name, sub.Types)
	}
	if err := sub.Handle(t.Context(), e); err != nil {
		t.Fatal(err)
	}
	if want := []forgetCall{{ws, at, by}}; !reflect.DeepEqual(log.calls, want) {
		t.Fatalf("calls %+v; want %+v", log.calls, want)
	}

	failed := errors.New("the webhooks' lock timed out")
	log = &forgetLog{t: t, want: t.Context(), err: failed}
	if err := app.NewForgetDeletedWorkspace(log).Handle(t.Context(), e); !errors.Is(err, failed) {
		t.Errorf("the port's failure = %v; want it, the publisher's", err)
	}
}

// An event not shaped as a workspace's deletion, in any field the
// subscriber uses, is refused before any write, and its publisher's write
// with it: the type, the entity, which is the workspace, a deleter, who is
// an account, and a moment (M8 P2b spec §2.7).
func TestForgettingRefusesAMalformedDeletion(t *testing.T) {
	zero := uuid.UUID{}
	for name, change := range map[string]func(e *shared.Event){
		"another type":           func(e *shared.Event) { e.Type = "project.deleted" },
		"another kind of entity": func(e *shared.Event) { e.Entity.Kind = "project" },
		"another workspace":      func(e *shared.Event) { e.Entity.ID = uuid.NewV7() },
		"no workspace":           func(e *shared.Event) { e.WorkspaceID, e.Entity.ID = zero, zero },
		"no deleter":             func(e *shared.Event) { e.ActorID = nil },
		"the zero deleter":       func(e *shared.Event) { e.ActorID = &zero },
		"no moment":              func(e *shared.Event) { e.OccurredAt = time.Time{} },
	} {
		t.Run(name, func(t *testing.T) {
			e, _, _, _ := workspaceDeletion()
			change(&e)
			log := &forgetLog{t: t, want: t.Context()}
			if err := app.NewForgetDeletedWorkspace(log).Handle(t.Context(), e); err == nil {
				t.Error("accepted")
			}
			if len(log.calls) != 0 {
				t.Errorf("calls %+v; want none", log.calls)
			}
		})
	}
}
