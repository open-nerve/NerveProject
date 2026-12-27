package httpadapter

import (
	"github.com/oapi-codegen/nullable"

	"github.com/open-nerve/NerveProject/server/internal/modules/project/adapter/http/gen"
	"github.com/open-nerve/NerveProject/server/internal/modules/project/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apigen"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// filterAtoms distinguishes an omitted key from an explicit empty array.
func filterAtoms(v *[]string) []string {
	if v == nil {
		return nil
	}
	return *v
}
func filterArray(v []string) *[]string {
	if v == nil {
		return nil
	}
	return &v
}
func grouping(v nullable.Nullable[apigen.IssueListGroupField]) *string {
	if v.IsNull() {
		return nil
	}
	s := string(v.MustGet())
	return &s
}

func issuePreferencesIn(b *gen.ProjectPreferencesUpdate, p *domain.PreferencesPatch) {
	if f := b.Filters; f != nil {
		p.Filters = &domain.Filters{ListFilters: shared.ListFilters{StateID: filterAtoms(f.StateID), StateGroup: filterAtoms(f.StateGroup), Priority: filterAtoms(f.Priority),
			LabelID: filterAtoms(f.LabelID), AssigneeID: filterAtoms(f.AssigneeID), CreatedByID: filterAtoms(f.CreatedByID), MentionID: filterAtoms(f.MentionID),
			SubscriberID: filterAtoms(f.SubscriberID), StartDate: filterAtoms(f.StartDate), TargetDate: filterAtoms(f.TargetDate)},
			CycleID: filterAtoms(f.CycleID), ModuleID: filterAtoms(f.ModuleID)}
	}
	if d := b.DisplayFilters; d != nil {
		p.DisplayFilters = &shared.ListDisplayFilters{Layout: string(d.Layout), GroupBy: grouping(d.GroupBy), SubGroupBy: grouping(d.SubGroupBy), OrderBy: string(d.OrderBy),
			SubIssue: d.SubIssue, ShowEmptyGroups: d.ShowEmptyGroups, Calendar: shared.ListCalendar{Layout: string(d.Calendar.Layout), ShowWeekends: d.Calendar.ShowWeekends}}
	}
	p.DisplayProperties = (*shared.ListDisplayProperties)(b.DisplayProperties)
}

func issuePreferencesOut(p domain.Preferences, out *gen.ProjectPreferences) {
	f, d, v := p.Filters, p.DisplayFilters, p.DisplayProperties
	out.Filters = gen.ProjectIssueFilters{StateID: filterArray(f.StateID), StateGroup: filterArray(f.StateGroup), Priority: filterArray(f.Priority),
		LabelID: filterArray(f.LabelID), AssigneeID: filterArray(f.AssigneeID), CreatedByID: filterArray(f.CreatedByID), MentionID: filterArray(f.MentionID),
		SubscriberID: filterArray(f.SubscriberID), StartDate: filterArray(f.StartDate), TargetDate: filterArray(f.TargetDate),
		CycleID: filterArray(f.CycleID), ModuleID: filterArray(f.ModuleID)}
	out.DisplayFilters = apigen.IssueListDisplayFilters{Layout: apigen.IssueListDisplayFiltersLayout(d.Layout),
		GroupBy: orNull((*apigen.IssueListGroupField)(d.GroupBy)), SubGroupBy: orNull((*apigen.IssueListGroupField)(d.SubGroupBy)), OrderBy: apigen.IssueListOrder(d.OrderBy),
		SubIssue: d.SubIssue, ShowEmptyGroups: d.ShowEmptyGroups,
		Calendar: apigen.IssueListCalendar{Layout: apigen.IssueListCalendarLayout(d.Calendar.Layout), ShowWeekends: d.Calendar.ShowWeekends}}
	out.DisplayProperties = apigen.IssueListDisplayProperties(v)
}
