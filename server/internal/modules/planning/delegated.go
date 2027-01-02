package planning

import (
	"context"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/planning/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/planning/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

type PlanCommand = app.PlanCommand
type PlanEffect = app.PlanEffect
type PlanCounts = domain.Counts

// PlanRow is the caller's projection, including only aggregates that the
// ordinary native reader returned for this viewer.
type PlanRow struct {
	ID                                  uuid.UUID
	Name, Description, Status, Revision string
	Start, End                          *shared.Date
	Archived                            bool
	Lead                                *uuid.UUID
	Members                             []uuid.UUID
	Live                                PlanCounts
	Snapshot                            *domain.FrozenCounts
	Links                               []domain.ModuleLink
}

func cycleRow(c domain.ReadCycle) PlanRow {
	return PlanRow{ID: c.ID, Name: c.Name, Description: c.Description, Status: string(c.Status), Start: c.Dates.Start, End: c.Dates.End,
		Archived: c.ArchivedAt != nil, Revision: c.UpdatedAt.UTC().Format(time.RFC3339Nano)}
}
func moduleRow(c domain.Module) PlanRow {
	return PlanRow{ID: c.ID, Name: c.Name, Description: c.Description, Status: string(c.Status), Start: c.StartDate, End: c.TargetDate,
		Archived: c.ArchivedAt != nil, Revision: c.UpdatedAt.UTC().Format(time.RFC3339Nano), Lead: c.LeadID, Members: c.MemberIDs}
}
func (m *Module) Plans(ctx context.Context, project uuid.UUID, kind string, archived bool, id uuid.UUID) ([]PlanRow, error) {
	rows := []PlanRow{}
	switch {
	case kind == "cycle" && id == uuid.Nil():
		list, err := m.uc.ListCycles.Execute(ctx, project, archived)
		if err != nil {
			return nil, err
		}
		for _, c := range list {
			r := cycleRow(c.ReadCycle)
			r.Live = c.Live
			r.Snapshot = c.Snapshot
			rows = append(rows, r)
		}
	case kind == "module" && id == uuid.Nil():
		list, err := m.uc.ListModules.Execute(ctx, project, archived)
		if err != nil {
			return nil, err
		}
		for _, v := range list {
			r := moduleRow(v.Module)
			r.Live = v.Live
			rows = append(rows, r)
		}
	case kind == "cycle":
		c, err := m.uc.GetCycle.Execute(ctx, id)
		if err != nil {
			return nil, err
		}
		if c.ProjectID != project {
			return nil, shared.ErrNotVisible
		}
		p, err := m.uc.GetCycleProgress.Execute(ctx, id)
		if err != nil {
			return nil, err
		}
		r := cycleRow(c)
		r.Live = p.Live.Counts
		if p.Snapshot != nil {
			r.Snapshot = &domain.FrozenCounts{Counts: p.Snapshot.Counts, FrozenAt: p.Snapshot.FrozenAt}
		}
		rows = append(rows, r)
	case kind == "module":
		v, err := m.uc.GetModule.Execute(ctx, id)
		if err != nil {
			return nil, err
		}
		if v.ProjectID != project {
			return nil, shared.ErrNotVisible
		}
		p, err := m.uc.GetModuleProgress.Execute(ctx, id)
		if err != nil {
			return nil, err
		}
		r := moduleRow(v)
		r.Live = p.Counts
		r.Links, err = m.uc.ListModuleLinks.Execute(ctx, id)
		if err != nil {
			return nil, err
		}
		rows = append(rows, r)
	default:
		return nil, shared.ErrNotVisible
	}
	return rows, nil
}

func (m *Module) InspectPlan(ctx context.Context, c PlanCommand) (PlanEffect, error) {
	return m.commands.Inspect(ctx, c)
}

type PlanResult struct {
	ID     uuid.UUID
	Moved  int
	Frozen bool
}

func (m *Module) ChangePlan(ctx context.Context, c PlanCommand) (PlanResult, error) {
	var r PlanResult
	var err error
	switch c.Action {
	case "create_cycle", "update_cycle", "archive_cycle", "restore_cycle":
		var row domain.ReadCycle
		switch c.Action {
		case "create_cycle":
			row, err = m.uc.CreateCycle.Execute(ctx, c.Project, c.Cycle())
		case "update_cycle":
			row, err = m.uc.UpdateCycle.Execute(ctx, c.ID, c.CyclePatch())
		case "archive_cycle":
			row, err = m.uc.ArchiveCycle.Execute(ctx, c.ID)
		case "restore_cycle":
			row, err = m.uc.UnarchiveCycle.Execute(ctx, c.ID)
		}
		r.ID = row.ID
	case "delete_cycle":
		r.ID, err = c.ID, m.uc.DeleteCycle.Execute(ctx, c.ID)
	case "create_module", "update_module", "archive_module", "restore_module":
		var row domain.Module
		switch c.Action {
		case "create_module":
			row, err = m.uc.CreateModule.Execute(ctx, c.Project, c.Module())
		case "update_module":
			row, err = m.uc.UpdateModule.Execute(ctx, c.ID, c.ModulePatch())
		case "archive_module":
			row, err = m.uc.ArchiveModule.Execute(ctx, c.ID)
		case "restore_module":
			row, err = m.uc.UnarchiveModule.Execute(ctx, c.ID)
		}
		r.ID = row.ID
	case "delete_module":
		r.ID, err = c.ID, m.uc.DeleteModule.Execute(ctx, c.ID)
	case "link", "edit_link":
		var link domain.ModuleLink
		if c.Action == "link" {
			link, err = m.uc.CreateModuleLink.Execute(ctx, c.ID, domain.NewModuleLink{URL: c.URL})
		} else {
			link, err = m.uc.UpdateModuleLink.Execute(ctx, c.Other, domain.ModuleLinkPatch{URL: &c.URL})
		}
		r.ID = link.ID
	case "delete_link":
		r.ID, err = c.Other, m.uc.DeleteModuleLink.Execute(ctx, c.Other)
	case "transfer":
		r.ID = c.ID
		r.Moved, r.Frozen, err = m.rollover.Transfer(ctx, c.ID, c.Other)
	default:
		return r, shared.ErrNotVisible
	}
	return r, err
}
