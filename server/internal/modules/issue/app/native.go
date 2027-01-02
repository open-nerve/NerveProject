package app

import (
	"context"
	"encoding/json"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// NativeStep contains only resolved IDs, local calendar dates and plain text.
// A nil replacement preserves a set. Expected is the stamp of the approved
// impact. It is only required for Apply.
type NativeStep struct {
	Area                                                                              string
	Payload                                                                           json.RawMessage
	Attachments                                                                       []uuid.UUID
	Right                                                                             string
	Workspace, Project, Issue, Resource, State, Parent, Cycle                         uuid.UUID
	Title, Description, Priority, Start, Due                                          string
	Text, Reaction, URL, Relation, Revision, Expected                                 string
	Unassigned                                                                        bool
	SortOrder, DueShiftDays                                                           *int
	Targets, Mentions, Assignees, Labels, Modules                                     []uuid.UUID
	AssigneesAdd, AssigneesRemove, LabelsAdd, LabelsRemove, ModulesAdd, ModulesRemove []uuid.UUID
	Clear                                                                             []string
	Append, Replace                                                                   *string
}

// NativeImpact holds the exact set to freeze inside the sealed plan. Users
// are the accounts whose role or membership matters for this command.
type NativeImpact struct {
	Stamp                                                            string
	Users, Assignees, Targets, Unchanged, Files, Relations, Projects []uuid.UUID
	State                                                            uuid.UUID
	Fields                                                           []string
	DefaultAssignee, DefaultState                                    bool
	Revision, Start, Due                                             string
	Changed                                                          bool
	Count                                                            int
	// The inspected endpoint and removals feed the sealed review only.
	// No historical URL, comment body or bearer is needed for this.
	ResourceAt, ResourceHost, RelatedKey            string
	RemovedParent, RemovedCycle                     uuid.UUID
	RemovedAssignees, RemovedLabels, RemovedModules []uuid.UUID
}

// NativeReceipt records effects of a single native command inside its own
// transaction. No content, addresses or access credentials are recorded.
type NativeReceipt struct {
	Count                                     int
	Project, Issue, Resource                  uuid.UUID
	Sequence                                  int
	Revision                                  string
	Fields                                    []string
	Changed                                   bool
	Targets, Unchanged                        []uuid.UUID
	Relations                                 map[uuid.UUID]uuid.UUID
	Events, Subscriptions, Bindings, Versions int
}

type NativeHooks struct {
	Protect func(context.Context, NativeImpact) error
	Receipt func(context.Context, NativeReceipt) error
}

// NativeCommands reuses the instances registered with the HTTP adapter.
type NativeCommands struct {
	ListDrafts            *ListDrafts
	DeleteDraft           *DeleteDraft
	UpdateDraft           *UpdateDraft
	CreateDraft           *CreateDraft
	PublishDraft          *PublishDraft
	TriageIntakeIssue     *TriageIntakeIssue
	DeleteIntakeIssue     *DeleteIntakeIssue
	UpdateIntakeIssue     *UpdateIntakeIssue
	SubmitIntakeIssue     *SubmitIntakeIssue
	ReadTx                shared.TxManager
	Rows                  NativeRows
	CreateIssue           *CreateIssue
	UpdateIssue           *UpdateIssue
	CreateIssueComment    *CreateIssueComment
	UpdateIssueComment    *UpdateIssueComment
	DeleteIssueComment    *DeleteIssueComment
	SubscribeIssue        *SubscribeIssue
	UnsubscribeIssue      *UnsubscribeIssue
	AddCommentReaction    *AddCommentReaction
	RemoveCommentReaction *RemoveCommentReaction
	AddIssueReaction      *AddIssueReaction
	RemoveIssueReaction   *RemoveIssueReaction
	CreateIssueLink       *CreateIssueLink
	UpdateIssueLink       *UpdateIssueLink
	DeleteIssueLink       *DeleteIssueLink
	AddSubIssues          *AddSubIssues
	CreateIssueRelations  *CreateIssueRelations
	DeleteIssueRelation   *DeleteIssueRelation
	ArchiveIssue          *ArchiveIssue
	UnarchiveIssue        *UnarchiveIssue
	DeleteIssue           *DeleteIssue
}

type NativeRows interface {
	LockNativeIssues(context.Context, []uuid.UUID) error
	NativeTree(context.Context, NativeTreeQuery) ([]NativeNode, error)
	NativeRelations(context.Context, []uuid.UUID) ([]NativeEdge, error)
	LockIssueRelationRows(context.Context, IssueDeletion) ([]RelationDeletionRow, error)
}

type NativeTreeQuery struct {
	Actor, Project uuid.UUID
	OwnOnly        bool
	Issues         []uuid.UUID
}

type NativeNode struct {
	ID         uuid.UUID
	ParentID   *uuid.UUID
	UpdatedAt  time.Time
	ArchivedAt *time.Time
}

type NativeEdge struct{ ID, IssueID, RelatedIssueID, ProjectID, RelatedProjectID uuid.UUID }

type NativeResources interface {
	DraftEffects(context.Context, DraftAssetRequest, bool, bool, time.Time) ([]DraftFileEffect, error)
	Project(context.Context, uuid.UUID) (LockedProject, error)
	Files(context.Context, NativeFileQuery) ([]NativeFile, error)
}

type NativeFileQuery struct {
	Workspace, Project, Actor, Issue, Comment uuid.UUID
	Issues, Images, Attachments               []uuid.UUID
	Lock                                      bool
	At                                        time.Time
}

type NativeFile struct {
	ID, Issue, Comment uuid.UUID
	Revision           int64
	Bound              bool
}
