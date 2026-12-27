package postgresadapter

import (
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/adapter/postgres/gen"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
)

// listParameters maps the shared filters, catalogs and exact cursor once.
// Allocate even empty arrays; append each directory's parallel fields together.
func listParameters(in app.ListRead) (gen.ListIssuesParams, error) {
	q, f, d := in.Query, in.Query.Filters, in.Directories
	p := gen.ListIssuesParams{
		AttachmentIds: make([]uuid.UUID, 0, len(d.AttachmentCounts)), AttachmentCounts: make([]int64, 0, len(d.AttachmentCounts)),
		ActorID: in.ActorID, Relation: q.Relation, RelationUserID: in.TargetMemberID,
		GroupBy: string(q.GroupBy), GroupKey: q.GroupKey, SubGroupBy: string(q.SubGroupBy), SubGroupKey: q.SubGroupKey,
		OrderKey: q.Order.Field(), Descending: q.Order.Descending(),
		PageSize: int32(q.Limit + 1), Archived: f.Archived, SubIssues: f.SubIssues,
		FilterProjects: listArray(f.ProjectIDs), FilterStates: listArray(f.StateIDs),
		FilterCreators: listArray(f.CreatorIDs), FilterMentions: listArray(f.MentionIDs), FilterSubscribers: listArray(f.SubscriberIDs),
		FilterLabels: listArray(f.Labels.IDs), LabelsNone: f.Labels.None,
		FilterAssignees: listArray(f.Assignees.IDs), AssigneesNone: f.Assignees.None,
		FilterCycles: listArray(f.Cycles.IDs), CyclesNone: f.Cycles.None,
		FilterModules: listArray(f.Modules.IDs), ModulesNone: f.Modules.None,
		FilterGroups: make([]string, 0, len(f.StateGroups)), FilterPriorities: make([]string, 0, len(f.Priorities)),
		ProjectIds: make([]uuid.UUID, 0, len(d.Projects)), ProjectOwn: make([]bool, 0, len(d.Projects)),
		StateIds: make([]uuid.UUID, 0, len(d.States)), StateGroups: make([]string, 0, len(d.States)), StateKeys: make([]string, 0, len(d.States)),
		LabelIds: make([]uuid.UUID, 0, len(d.Labels)), LabelKeys: make([]string, 0, len(d.Labels)),
		AssigneeIds: make([]uuid.UUID, 0, len(d.Assignees)), AssigneeKeys: make([]string, 0, len(d.Assignees)),
		CycleIds: make([]uuid.UUID, 0, len(d.Cycles)), CycleKeys: make([]string, 0, len(d.Cycles)),
		ModuleIds: make([]uuid.UUID, 0, len(d.Modules)), ModuleKeys: make([]string, 0, len(d.Modules)),
	}
	for _, v := range d.AttachmentCounts {
		p.AttachmentIds = append(p.AttachmentIds, v.IssueID)
		p.AttachmentCounts = append(p.AttachmentCounts, v.Count)
	}
	for _, v := range d.Projects {
		p.ProjectIds = append(p.ProjectIds, v.ID)
		p.ProjectOwn = append(p.ProjectOwn, v.OwnOnly)
	}
	for _, v := range d.States {
		p.StateIds = append(p.StateIds, v.ID)
		p.StateGroups = append(p.StateGroups, string(v.Group))
		p.StateKeys = append(p.StateKeys, v.Key)
	}
	for _, v := range d.Labels {
		p.LabelIds = append(p.LabelIds, v.ID)
		p.LabelKeys = append(p.LabelKeys, v.Key)
	}
	for _, v := range d.Assignees {
		p.AssigneeIds = append(p.AssigneeIds, v.ID)
		p.AssigneeKeys = append(p.AssigneeKeys, v.Key)
	}
	for _, v := range d.Cycles {
		p.CycleIds = append(p.CycleIds, v.ID)
		p.CycleKeys = append(p.CycleKeys, v.Key)
	}
	for _, v := range d.Modules {
		p.ModuleIds = append(p.ModuleIds, v.ID)
		p.ModuleKeys = append(p.ModuleKeys, v.Key)
	}
	for _, v := range f.StateGroups {
		p.FilterGroups = append(p.FilterGroups, string(v))
	}
	for _, v := range f.Priorities {
		p.FilterPriorities = append(p.FilterPriorities, string(v))
	}
	p.StartNone, p.StartFrom, p.StartTo = dateParameters(f.Start)
	p.TargetNone, p.TargetFrom, p.TargetTo = dateParameters(f.Target)
	if q.Cursor != nil {
		if err := cursorParameters(&p, *q.Cursor); err != nil {
			return p, err
		}
	}
	return p, nil
}

func listArray[T any](values []T) []T {
	out := make([]T, len(values))
	copy(out, values)
	return out
}

// dateParameters are the condition on a date as the queries take it: the
// date missing, or its bounds, nil when open. A missing date is in no range,
// since SQL compares it to nothing.
func dateParameters(f *domain.DateFilter) (none bool, from, to *time.Time) {
	if f == nil {
		return false, nil, nil
	}
	return f.None, timeOf(f.From), timeOf(f.To)
}
