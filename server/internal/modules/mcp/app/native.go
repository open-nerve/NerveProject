package app

import (
	"context"
	"encoding/json"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/domain"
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
	OperationID uuid.UUID
	Prior       []StepReceipt
	Binding     domain.Binding
	Reserve     func(context.Context, NativeImpact) error
	Protect     func(context.Context, NativeImpact) error
	Receipt     func(context.Context, NativeReceipt) error
}

type NativePort interface {
	Inspect(context.Context, NativeStep) (NativeImpact, error)
	Apply(context.Context, NativeStep, NativeHooks) (NativeReceipt, error)
}
