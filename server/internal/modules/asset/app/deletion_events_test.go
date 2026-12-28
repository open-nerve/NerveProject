package app

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// scopeDeletions logs the scopes whose files are deleted at once and those
// whose are left to a job.
type scopeDeletions struct {
	log []string
	err error
}

func (d *scopeDeletions) add(how string, kind domain.ScopeKind, id uuid.UUID, stamp domain.DeletionStamp) error {
	d.log = append(d.log, fmt.Sprintf("%s %s %s by %s at %d", how, kind, id, stamp.By, stamp.At.Unix()))
	return d.err
}
func (d *scopeDeletions) DeleteScopeRows(_ context.Context, kind domain.ScopeKind, id uuid.UUID, stamp domain.DeletionStamp) error {
	return d.add("rows", kind, id, stamp)
}
func (d *scopeDeletions) Enqueue(_ context.Context, kind domain.ScopeKind, id uuid.UUID, stamp domain.DeletionStamp) error {
	return d.add("job", kind, id, stamp)
}

// publish hands e to the subscribers of its type, as the outbox does.
func (d *scopeDeletions) publish(ctx context.Context, e shared.Event) error {
	for _, s := range DeletionSubscribers(d, d) {
		if slices.Contains(s.Types, e.Type) {
			if err := s.Handle(ctx, e); err != nil {
				return err
			}
		}
	}
	return nil
}

// The files of a work item and of a comment go with it at once; those of a
// project and of a workspace, one scope each, by a job. All of them are
// deleted by the parent's deleter at the parent's moment.
func TestFilesFollowTheirParent(t *testing.T) {
	at, by, workspace, project := time.Unix(29, 0), accessID(20), accessID(8), accessID(6)
	under := func(kind, name string) shared.Event {
		return shared.Event{Type: name, OccurredAt: at, WorkspaceID: workspace, ProjectID: project, ActorID: &by, Entity: shared.EntityRef{Kind: kind, ID: accessID(4)}}
	}
	for _, tt := range []struct {
		event shared.Event
		want  string
	}{
		{under("issue", "issue.deleted"), "rows issue " + accessID(4).String()},
		{under("issue_comment", "issue.comment_deleted"), "rows comment " + accessID(4).String()},
		{shared.ProjectDeletion{WorkspaceID: workspace, ProjectID: project, By: by, At: at}.Event(), "job project " + project.String()},
		{shared.WorkspaceDeletion{WorkspaceID: workspace, Projects: []uuid.UUID{project}, By: by, At: at}.Event(), "job workspace " + workspace.String()},
	} {
		t.Run(tt.event.Type, func(t *testing.T) {
			d := &scopeDeletions{}
			if err := d.publish(t.Context(), tt.event); err != nil || !slices.Equal(d.log, []string{fmt.Sprintf("%s by %s at 29", tt.want, by)}) {
				t.Errorf("deleted %q, %v; want %s by %s at 29", d.log, err, tt.want, by)
			}
			d = &scopeDeletions{err: errors.New("disk full")}
			if err := d.publish(t.Context(), tt.event); !errors.Is(err, d.err) {
				t.Errorf("failing to: %v, want %v, which rolls the deletion back", err, d.err)
			}
		})
	}
	for name, spoil := range map[string]func(*shared.Event){
		"no parent":        func(e *shared.Event) { e.Entity.ID = uuid.Nil() },
		"no moment":        func(e *shared.Event) { e.OccurredAt = time.Time{} },
		"no project":       func(e *shared.Event) { e.ProjectID = uuid.Nil() },
		"of another thing": func(e *shared.Event) { e.Entity.Kind = "project" },
	} {
		t.Run(name, func(t *testing.T) {
			d, e := &scopeDeletions{}, under("issue", "issue.deleted")
			spoil(&e)
			if err := d.publish(t.Context(), e); err == nil || len(d.log) != 0 {
				t.Errorf("an event with %s deleted %q, %v; want it refused", name, d.log, err)
			}
		})
	}
}
