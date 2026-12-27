package bootstrap

import (
	"context"
	"maps"
	"slices"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/access"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue"
	"github.com/open-nerve/NerveProject/server/internal/modules/notification"
	"github.com/open-nerve/NerveProject/server/internal/modules/project"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// notificationIssues is issue's NotificationIssues as the notification
// module's Issues (M7 P1b spec 2.4, 2.6): the same lock, reads and guest rule;
// the lock answers the work item's workspace and project, and the snapshot's
// read is converted.
type notificationIssues struct {
	issue.NotificationIssues
}

func (n notificationIssues) ShareIssue(ctx context.Context, id uuid.UUID) (notification.LockedIssue, bool, error) {
	i, found, err := n.NotificationIssues.ShareIssue(ctx, id)
	return notification.LockedIssue{WorkspaceID: i.WorkspaceID, ProjectID: i.ProjectID}, found, err
}

func (n notificationIssues) NotificationIssue(ctx context.Context, id uuid.UUID) (notification.IssueColumns, bool, error) {
	i, found, err := n.NotificationIssues.NotificationIssue(ctx, id)
	return notification.IssueColumns(i), found, err
}

// notificationProjects is a work item's project and state as the notification
// module's ProjectNames (spec 2.5, 2.6): each read alone and without a lock.
type notificationProjects struct {
	projects project.Projects
	states   project.NotificationStates
}

func (p notificationProjects) State(ctx context.Context, projectID, stateID uuid.UUID) (notification.StateName, bool, error) {
	s, found, err := p.states.NotificationState(ctx, projectID, stateID)
	return notification.StateName(s), found, err
}

// Identifier is the project's in the workspace: another workspace's is not
// found.
func (p notificationProjects) Identifier(ctx context.Context, workspaceID, projectID uuid.UUID) (string, bool, error) {
	f, found, err := p.projects.FindProject(ctx, projectID)
	if err != nil || !found || f.WorkspaceID != workspaceID {
		return "", false, err
	}
	return f.Identifier, true, nil
}

// notificationIssueRefs is issue's IssueRefs and project's Projects composed
// as the notification module's IssueRefs (M7 P1c spec 2.6, R4; pre-flight
// re-84 m6): what it names the work items a page of notifications names with,
// its changes' parents and relations' other ends, in one IssueRefs of the
// page's ids, and, only when it answered any, one read of their projects, each
// project once.
type notificationIssueRefs struct {
	issues   issue.IssueRefs
	projects project.Projects
}

// IssueRefs answers, by id, those of the work items ids that reader sees
// now by grants, as issue's IssueRefs answers them, each named with its
// project's identifier; one whose project has none, deleted since it was
// read, is not among them. None for none.
func (r notificationIssueRefs) IssueRefs(ctx context.Context, reader uuid.UUID, grants []shared.ProjectGrant, ids []uuid.UUID) (map[uuid.UUID]notification.IssueRef, error) {
	refs, err := r.issues.IssueRefs(ctx, reader, grants, ids)
	if err != nil || len(refs) == 0 {
		return nil, err
	}
	asked := make(map[uuid.UUID]struct{}, len(refs))
	for _, ref := range refs {
		asked[ref.ProjectID] = struct{}{}
	}
	projects, err := r.projects.FindProjects(ctx, slices.SortedFunc(maps.Keys(asked), uuid.UUID.Compare))
	if err != nil {
		return nil, err
	}
	named := make(map[uuid.UUID]notification.IssueRef, len(refs))
	for id, ref := range refs {
		if p, ok := projects[ref.ProjectID]; ok {
			named[id] = notification.IssueRef{ID: ref.ID, SequenceID: ref.SequenceID, Identifier: p.Identifier, Name: ref.Name}
		}
	}
	return named, nil
}

// notificationReaders is access's Decider as the notification module's
// Readers (spec 2.7): the same decisions, each converted.
type notificationReaders struct {
	decider *access.Decider
}

func (r notificationReaders) DecideMany(ctx context.Context, action shared.Action, workspaceID, projectID uuid.UUID, accountIDs []uuid.UUID) (map[uuid.UUID]notification.Decision, error) {
	decisions, err := r.decider.DecideMany(ctx, action, workspaceID, projectID, accountIDs)
	return convertedByID(decisions, err, func(d access.Decision) notification.Decision { return notification.Decision(d) })
}
