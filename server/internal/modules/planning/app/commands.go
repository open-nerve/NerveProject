package app

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"slices"
	"strings"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/planning/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// PlanCommand only contains resolved values. The application validates the
// same values on preview and again under the project's native write lock.
type PlanCommand struct {
	Action                        string
	Workspace, Project, ID, Other uuid.UUID
	Name, Description, Status     *string
	Start, End                    *shared.Date
	Lead                          *uuid.UUID
	Members                       *[]uuid.UUID
	URL                           string
	Revision                      string
}
type CommandChecks struct {
	Locks Locks
	Store interface {
		TransferStore
		ProjectCycleDates(context.Context, uuid.UUID) ([]domain.DatedCycle, error)
		ListModuleLinks(context.Context, uuid.UUID) ([]domain.ModuleLink, error)
	}
	Items IssueStats
	Clock Clock
}
type PlanEffect struct {
	Stamp, Name, OtherName string
	Changed, Freeze        bool
	Count                  int
	Users                  []uuid.UUID
	// These review facts come from the same snapshot as Stamp. They never
	// change the command or the users a write must protect.
	OldMembers          []uuid.UUID
	OldLead             *uuid.UUID
	OldURL, LinkCreated string
	LinkCount           int
}

func (c PlanCommand) CyclePatch() domain.CyclePatch {
	return domain.CyclePatch{Name: c.Name, Description: c.Description, SetStart: c.Start != nil, SetEnd: c.End != nil, Start: c.Start, End: c.End}
}
func (c PlanCommand) ModulePatch() domain.ModulePatch {
	return domain.ModulePatch{Name: c.Name, Description: c.Description, Status: (*domain.ModuleStatus)(c.Status),
		SetStartDate: c.Start != nil, SetTargetDate: c.End != nil, StartDate: c.Start, TargetDate: c.End,
		SetLeadID: c.Lead != nil, LeadID: c.Lead, MemberIDs: c.Members}
}
func (c PlanCommand) Cycle() domain.NewCycle {
	return domain.NewCycle{Name: value(c.Name), Description: value(c.Description), Dates: domain.Dates{Start: c.Start, End: c.End}}
}
func (c PlanCommand) Module() domain.NewModule {
	var members []uuid.UUID
	if c.Members != nil {
		members = *c.Members
	}
	return domain.NewModule{Name: value(c.Name), Description: value(c.Description), Status: (*domain.ModuleStatus)(c.Status), StartDate: c.Start, TargetDate: c.End, LeadID: c.Lead, MemberIDs: members}
}
func value(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}
func (c PlanCommand) write() write {
	w := write{action: domain.ActionCycleWrite}
	switch {
	case strings.HasSuffix(c.Action, "module") || strings.HasSuffix(c.Action, "link"):
		w.action = domain.ActionModuleWrite
		w.module = &c.ID
	default:
		w.cycle = &c.ID
	}
	switch c.Action {
	case "create_module", "create_cycle":
		w.named = named{project: c.Project}
	case "delete_cycle":
		w.action = domain.ActionCycleDelete
	case "delete_module":
		w.action = domain.ActionModuleDelete
	case "edit_link", "delete_link":
		w.named = named{link: &c.Other}
	}
	return w
}

func (u CommandChecks) Inspect(ctx context.Context, c PlanCommand) (PlanEffect, error) {
	actor, err := shared.RequireActor(ctx)
	if err != nil {
		return PlanEffect{}, err
	}
	h, err := u.Locks.decideOn(ctx, actor, c.write(), uuid.Nil(), u.Locks.projects.Facts)
	if err != nil {
		return PlanEffect{}, err
	}
	if h.projectID != c.Project || h.project.WorkspaceID != c.Workspace || h.link.ID != uuid.Nil() && h.link.ModuleID != c.ID {
		return PlanEffect{}, shared.ErrNotVisible
	}
	today, err := domain.Today(u.Clock.Now(), h.project.Timezone)
	if err != nil {
		return PlanEffect{}, err
	}
	out := PlanEffect{Changed: true, Count: 1, Name: h.cycle.Name}
	if h.module.ID != uuid.Nil() {
		out.Name = h.module.Name
	}
	if c.ID == uuid.Nil() {
		out.Name = value(c.Name)
	}
	facts := []any{c, h.project, h.cycle, h.module, h.link, today}
	switch c.Action {
	case "create_cycle", "update_cycle":
		if (c.Start == nil) != (c.End == nil) {
			return out, shared.ErrNotVisible
		}
		var dates domain.Dates
		if c.Action == "create_cycle" {
			v, err := domain.CheckNewCycle(c.Cycle())
			if err != nil {
				return out, err
			}
			dates = v.Dates
		} else {
			if h.cycle.ArchivedAt != nil {
				return out, domain.ErrArchived
			}
			if domain.StatusOf(h.cycle.Dates, today) == domain.StatusCompleted {
				return out, domain.ErrCycleCompleted
			}
			patch, err := domain.CheckCyclePatch(c.CyclePatch())
			if err != nil {
				return out, err
			}
			next, changed, err := patch.Apply(h.cycle)
			if err != nil {
				return out, err
			}
			dates, out.Changed = next.Dates, changed
		}
		if dates.Dated() && !h.cycle.Dates.Equal(dates) {
			others, err := u.Store.ProjectCycleDates(ctx, c.Project)
			if err != nil {
				return out, err
			}
			if domain.Overlapping(c.ID, dates, others) {
				return out, domain.ErrDatesOverlap
			}
		}
	case "archive_cycle", "restore_cycle":
		archive := c.Action == "archive_cycle"
		out.Changed = (h.cycle.ArchivedAt != nil) != archive
		if archive && out.Changed && domain.StatusOf(h.cycle.Dates, today) != domain.StatusCompleted {
			return out, domain.ErrCycleNotCompleted
		}
	case "archive_module", "restore_module":
		archive := c.Action == "archive_module"
		out.Changed = (h.module.ArchivedAt != nil) != archive
		if archive && out.Changed && !h.module.Status.Closed() {
			return out, domain.ErrModuleNotClosed
		}
	case "create_module", "update_module":
		if h.module.ArchivedAt != nil {
			return out, domain.ErrArchived
		}
		if c.Members != nil {
			out.OldMembers = slices.Clone(h.module.MemberIDs)
		}
		if c.Lead != nil {
			out.OldLead = h.module.LeadID
		}
		out.Users = accountsOf(c.Lead, c.Module().MemberIDs)
		roles, err := u.Locks.projects.Roles(ctx, c.Project, out.Users)
		if err != nil {
			return out, err
		}
		for _, id := range out.Users {
			if !domain.CanJoin(roles[id]) {
				return out, shared.ErrNotVisible
			}
		}
		if c.Action == "create_module" {
			in, err := domain.CheckNewModule(c.Module())
			if err != nil {
				return out, err
			}
			if err := in.CheckRoles(roles); err != nil {
				return out, err
			}
		} else {
			if c.Members != nil && h.module.UpdatedAt.UTC().Format(time.RFC3339Nano) != c.Revision {
				return out, shared.ErrNotVisible
			}
			patch, err := domain.CheckModulePatch(c.ModulePatch())
			if err != nil {
				return out, err
			}
			_, out.Changed, err = patch.Apply(h.module, roles)
			if err != nil {
				return out, err
			}
		}
	case "link", "edit_link", "delete_link":
		if err := writable(h); err != nil {
			return out, err
		}
		if c.Action != "link" {
			out.OldURL = h.link.URL
			out.LinkCreated = h.link.CreatedAt.UTC().Format(time.RFC3339Nano)
		}
		if c.Action != "delete_link" {
			link, err := domain.CheckNewModuleLink(domain.NewModuleLink{URL: c.URL})
			if err != nil {
				return out, err
			}
			out.Changed = c.Action == "link" || link.URL != h.link.URL
		}
	case "delete_cycle", "delete_module":
		read := u.Items.CycleItems
		if c.Action == "delete_module" {
			read = u.Items.ModuleItems
			links, err := u.Store.ListModuleLinks(ctx, c.ID)
			if err != nil {
				return out, err
			}
			facts = append(facts, links)
			out.LinkCount = len(links)
		}
		items, err := read(ctx, c.Project, c.ID, nil)
		if err != nil {
			return out, err
		}
		facts = append(facts, items)
		out.Count = len(items)
	case "transfer":
		if h.cycle.ArchivedAt != nil {
			return out, domain.ErrArchived
		}
		to, err := transferTarget(ctx, u.Store, h, c.Other)
		if err != nil {
			return out, err
		}
		if domain.StatusOf(h.cycle.Dates, today) != domain.StatusCompleted {
			return out, domain.ErrTransferFromOpenCycle
		}
		if domain.StatusOf(to.Dates, today) == domain.StatusCompleted {
			return out, domain.ErrTransferToCompletedCycle
		}
		groups, err := u.Locks.projects.StateGroups(ctx, c.Project)
		if err != nil {
			return out, err
		}
		pending := domain.PendingStates(groups)
		items, err := u.Items.CycleItems(ctx, c.Project, c.ID, nil)
		if err != nil {
			return out, err
		}
		out.Count = 0
		for _, row := range items {
			if slices.Contains(pending, row.StateID) {
				out.Count++
			}
		}
		snapshots, err := u.Store.CycleSnapshotCounts(ctx, []uuid.UUID{c.ID})
		if err != nil {
			return out, err
		}
		out.Freeze = len(snapshots) == 0
		out.Changed = out.Freeze || out.Count > 0
		out.OtherName = to.Name
		facts = append(facts, to, items, groups, snapshots)
	default:
		return out, shared.ErrNotVisible
	}
	bytes, err := json.Marshal(facts)
	if err != nil {
		return out, err
	}
	hash := sha256.Sum256(bytes)
	out.Stamp = hex.EncodeToString(hash[:])
	return out, nil
}
