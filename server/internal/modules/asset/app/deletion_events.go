package app

import (
	"context"
	"errors"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

type ScopeJobs interface {
	Enqueue(context.Context, domain.ScopeKind, uuid.UUID, domain.DeletionStamp) error
}

func DeletionSubscribers(rows ScopeDeletions, jobs ScopeJobs) []shared.EventSubscriber {
	return []shared.EventSubscriber{
		{Name: "asset_rows_on_deletion", Types: []string{"issue.deleted", "issue.comment_deleted"}, Handle: func(ctx context.Context, e shared.Event) error {
			kind, err := assetDeletionEvent(e)
			if err != nil {
				return err
			}
			return rows.DeleteScopeRows(ctx, kind, e.Entity.ID, domain.DeletionStamp{At: e.OccurredAt, By: e.ActorID})
		}},
		// A workspace's files go under one scope, its projects' with them.
		shared.OnParentDeletion("asset_scope_on_deletion", func(ctx context.Context, d shared.ParentDeletion) error {
			stamp := domain.DeletionStamp{At: d.At, By: &d.By}
			if d.WorkspaceID != uuid.Nil() {
				return jobs.Enqueue(ctx, domain.ScopeWorkspace, d.WorkspaceID, stamp)
			}
			for _, project := range d.Projects {
				if err := jobs.Enqueue(ctx, domain.ScopeProject, project, stamp); err != nil {
					return err
				}
			}
			return nil
		}),
	}
}

func assetDeletionEvent(e shared.Event) (domain.ScopeKind, error) {
	invalid := errors.New("invalid asset parent deletion event")
	if e.Entity.ID == uuid.Nil() || e.OccurredAt.IsZero() || e.WorkspaceID == uuid.Nil() || (e.ActorID != nil && *e.ActorID == uuid.Nil()) {
		return "", invalid
	}
	switch e.Type {
	case "issue.deleted":
		if e.Entity.Kind == "issue" && e.ProjectID != uuid.Nil() {
			return domain.ScopeIssue, nil
		}
	case "issue.comment_deleted":
		if e.Entity.Kind == "issue_comment" && e.ProjectID != uuid.Nil() {
			return domain.ScopeComment, nil
		}
	}
	return "", invalid
}
