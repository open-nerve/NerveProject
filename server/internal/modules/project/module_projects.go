package project

import (
	"context"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/project/app"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// The ports that any module working under a project takes, each a role of its
// own: a module takes the ones it needs, and bootstrap converts their values
// into its own (M3 design 6.5). They read, or lock, in the transaction ctx
// carries. A module that needs one more fact of a project adds it to
// ProjectFacts and its three statements, not a port.

// Projects reads, and locks, undeleted projects by their ids, archived or not,
// each answered with its facts, as they are under the lock. A project that is
// not there or is deleted, also one deleted while its lock waited, is not
// found, or not among the answered. A lock takes no lock of the workspace.
type Projects interface {
	// FindProject and FindProjects read without a lock.
	FindProject(ctx context.Context, id uuid.UUID) (p ProjectFacts, found bool, err error)
	FindProjects(ctx context.Context, ids []uuid.UUID) (map[uuid.UUID]ProjectFacts, error)
	// LockProject and LockProjects lock FOR NO KEY UPDATE, the first lock of a
	// write on a project's work items, cycles or modules (M4 design 3.5, M6
	// design 6); several in one statement, in id order.
	LockProject(ctx context.Context, id uuid.UUID) (p ProjectFacts, found bool, err error)
	LockProjects(ctx context.Context, ids []uuid.UUID) (map[uuid.UUID]ProjectFacts, error)
	// ShareProject and ShareProjects lock FOR SHARE, for a write that only
	// needs the project to stay as it is: one's own display settings, a view's
	// and a draft's (M6 P3b spec R6, M7 P3b spec 2.6).
	ShareProject(ctx context.Context, id uuid.UUID) (p ProjectFacts, found bool, err error)
	ShareProjects(ctx context.Context, ids []uuid.UUID) (map[uuid.UUID]ProjectFacts, error)
}

// Members reads the memberships of projects.
type Members interface {
	// Roles reads the project roles of those of the accounts ids that are its
	// active members, by account.
	Roles(ctx context.Context, projectID uuid.UUID, ids []uuid.UUID) (map[uuid.UUID]shared.Role, error)
	// IssueMentionMembers reads active candidates and their effective guest scope.
	IssueMentionMembers(ctx context.Context, projectID uuid.UUID, ids []uuid.UUID) ([]IssueMemberVisibility, error)
	// VisibleIssueProjects reads active, undeleted memberships in undeleted,
	// unarchived projects, using the project role for guest scope.
	VisibleIssueProjects(ctx context.Context, workspaceID, actorID uuid.UUID) ([]VisibleIssueProject, error)
	// HistoricalIssueProjects reads active memberships, including deleted or archived projects.
	HistoricalIssueProjects(ctx context.Context, workspaceID, actorID uuid.UUID) ([]HistoricalIssueProject, error)
}

// Catalogs reads the states and the labels of projects. A write reads them
// under the project's lock, which every write of a state or a label holds too,
// so they stay as read until it commits (M4 design 3.5).
type Catalogs interface {
	// IssueStates reads the project's undeleted states, its triage state
	// too, in id order.
	IssueStates(ctx context.Context, projectID uuid.UUID) ([]IssueState, error)
	// IssueLabels reads those of ids that are the project's undeleted
	// labels, in id order.
	IssueLabels(ctx context.Context, projectID uuid.UUID, ids []uuid.UUID) ([]IssueLabel, error)
	// IssueListStates reads complete undeleted non-triage state catalogs.
	IssueListStates(ctx context.Context, projectIDs []uuid.UUID) ([]IssueState, error)
	// IssueListLabels reads complete undeleted label catalogs.
	IssueListLabels(ctx context.Context, projectIDs []uuid.UUID) ([]IssueLabel, error)
}

// Directory answers which projects there are, whoever asks: none of it looks
// at a membership, or takes a lock.
type Directory interface {
	// ProjectIdentifiers reads the workspace's undeleted projects, archived
	// or not, each with its identifier, in id order.
	ProjectIdentifiers(ctx context.Context, workspaceID uuid.UUID) ([]IssueProjectIdentifier, error)
	// UndeletedIDs reads the workspace's undeleted projects, archived ones
	// too, and UndeletedProjectIDs those of every workspace, in id order.
	UndeletedIDs(ctx context.Context, workspaceID uuid.UUID) ([]uuid.UUID, error)
	UndeletedProjectIDs(ctx context.Context) ([]uuid.UUID, error)
	// DeletedAt reads when those of ids that are deleted were; the others are
	// not among the answered.
	DeletedAt(ctx context.Context, ids []uuid.UUID) (map[uuid.UUID]time.Time, error)
	// IntakeOn reads which of the projects ids are undeleted, unarchived and
	// have their intake turned on, in id order (M7 P2b spec 2.6).
	IntakeOn(ctx context.Context, ids []uuid.UUID) ([]uuid.UUID, error)
}

// IssueNumbers gives a project's work items their numbers.
type IssueNumbers interface {
	// NextIssueSequence takes the project's next number, under its lock
	// (LockProject).
	NextIssueSequence(ctx context.Context, id uuid.UUID) (int, error)
}

// The values the ports hand over.
type (
	ProjectFacts           = app.ProjectFacts
	HistoricalIssueProject = app.HistoricalIssueProject
	VisibleIssueProject    = app.VisibleIssueProject
	IssueMemberVisibility  = app.IssueMemberVisibility
	IssueState             = app.IssueState
	IssueLabel             = app.IssueLabel
	IssueProjectIdentifier = app.IssueProjectIdentifier
)
