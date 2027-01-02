package app

import (
	"context"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/project/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// AdminCommand is a resolved, single native project action. References are
// account and resource IDs, never caller-provided actor or permission facts.
type AdminCommand struct {
	Workspace, Project, Resource, Lead, Assignee, Parent uuid.UUID
	Right, Slug, Kind, Group, Name, Color, Description   string
	Visibility, Identifier, Timezone                     string
	SetLead, SetAssignee, SetParent                      bool
	Cycle, Module, Views, Intake, GuestViewAll           *bool
}

func present[T comparable](v T) *T {
	var zero T
	if v == zero {
		return nil
	}
	return &v
}
func (s AdminCommand) network() *domain.Network {
	var n domain.Network
	switch s.Visibility {
	case "private":
		n = domain.NetworkPrivate
	case "public":
		n = domain.NetworkPublic
	case "":
		return nil
	default:
		n = domain.Network(-1)
	}
	return &n
}

func (s AdminCommand) Creation() domain.NewProject {
	return domain.NewProject{Name: s.Name, Identifier: s.Identifier, Description: s.Description, Network: s.network(), LeadID: present(s.Lead)}
}
func (s AdminCommand) Patch() domain.ProjectPatch {
	return domain.ProjectPatch{Name: present(s.Name), Identifier: present(s.Identifier), Description: present(s.Description), Network: s.network(),
		SetLead: s.SetLead, LeadID: present(s.Lead), SetDefaultAssignee: s.SetAssignee, DefaultAssigneeID: present(s.Assignee),
		CycleView: s.Cycle, ModuleView: s.Module, IssueViewsView: s.Views, IntakeView: s.Intake, GuestViewAllFeatures: s.GuestViewAll, Timezone: present(s.Timezone)}
}
func (s AdminCommand) NewState() domain.StateCreate {
	return domain.StateCreate{Name: s.Name, Group: domain.StateGroup(s.Group), Color: s.Color, Description: s.Description}
}
func (s AdminCommand) StatePatch() domain.StatePatch {
	return domain.StatePatch{Name: present(s.Name), Group: present(domain.StateGroup(s.Group)), Color: present(s.Color), Description: present(s.Description)}
}
func (s AdminCommand) NewLabel() domain.LabelCreate {
	return domain.LabelCreate{Name: s.Name, Color: s.Color, ParentID: present(s.Parent)}
}
func (s AdminCommand) LabelPatch() domain.LabelPatch {
	return domain.LabelPatch{Name: present(s.Name), Color: present(s.Color), SetParent: s.SetParent, ParentID: present(s.Parent)}
}

func (s AdminCommand) action() shared.Action {
	switch s.Right {
	case "J.update":
		return domain.ActionUpdate
	case "J.archive":
		return domain.ActionArchive
	case "J.unarchive":
		return domain.ActionUnarchive
	case "J.join":
		return domain.ActionJoin
	case "J.leave":
		return domain.ActionLeave
	case "J.delete":
		return domain.ActionDelete
	}
	switch s.Kind {
	case "state":
		switch s.Right {
		case "J.create_workflow":
			return domain.ActionStateCreate
		case "J.update_workflow":
			return domain.ActionStateUpdate
		case "J.default":
			return domain.ActionStateMarkDefault
		case "J.delete_workflow":
			return domain.ActionStateDelete
		}
	case "label":
		switch s.Right {
		case "J.create_workflow":
			return domain.ActionLabelCreate
		case "J.update_workflow":
			return domain.ActionLabelUpdate
		case "J.delete_workflow":
			return domain.ActionLabelDelete
		}
	}
	return ""
}

// CheckSetup checks a command for a project that does not exist yet.
// Checks depending on live IDs run again under the native write locks.
func (s AdminCommand) CheckSetup() error {
	switch s.Right {
	case "J.update":
		_, err := domain.CheckProjectPatch(s.Patch())
		return err
	case "J.create_workflow":
		if s.Kind == "state" {
			for _, state := range domain.DefaultStates() {
				if state.Name == s.Name {
					return domain.ErrStateNameTaken
				}
			}
			return domain.CheckNewState(s.NewState())
		}
		if s.Kind == "label" {
			return domain.CheckNewLabel(s.NewLabel())
		}
	}
	return shared.ErrNotVisible
}

type updateReceiptKey struct{}

// WithUpdateReceipt leaves UpdateProject in charge of its write gate. It
// must enter the gate before opening any database transaction.
func WithUpdateReceipt(ctx context.Context, receipt func(context.Context) error) context.Context {
	return context.WithValue(ctx, updateReceiptKey{}, receipt)
}
func saveUpdateReceipt(ctx context.Context) error {
	if save, ok := ctx.Value(updateReceiptKey{}).(func(context.Context) error); ok {
		return save(ctx)
	}
	return nil
}
