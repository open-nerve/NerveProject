package app

import (
	"html"
	"slices"
	"strings"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

func invalidNative(field string) error {
	return shared.Invalid(shared.FieldError{Field: field, Code: shared.FieldNotAllowed, Message: "check the selected value and current revision"})
}

func nativeText(text string) string {
	if text == "" {
		return ""
	}
	return "<p>" + strings.ReplaceAll(html.EscapeString(text), "\n", "<br>") + "</p>"
}

func nativeDate(field, value string) (*shared.Date, error) {
	if value == "" {
		return nil, nil
	}
	d, err := shared.ParseDate(value)
	if err != nil {
		return nil, invalidNative(field)
	}
	return &d, nil
}

func nativeDay(d *shared.Date) string {
	if d == nil {
		return ""
	}
	return d.String()
}

func present[T comparable](v T) *T {
	var zero T
	if v == zero {
		return nil
	}
	return &v
}

func nativeIDs(ids []uuid.UUID) *[]uuid.UUID {
	if ids == nil {
		return nil
	}
	return &ids
}

func revision(at time.Time) string { return at.UTC().Format(time.RFC3339Nano) }

func (s NativeStep) create() (domain.NewIssue, error) {
	if s.Unassigned && s.Assignees != nil || s.Assignees != nil && len(s.Assignees) == 0 {
		return domain.NewIssue{}, invalidNative("assignees")
	}
	in := domain.NewIssue{DescriptionHTML: new(nativeText(s.Description)), Name: s.Title, StateID: present(s.State), Priority: present(domain.Priority(s.Priority)),
		AssigneeIDs: s.Assignees, LabelIDs: s.Labels, ParentID: present(s.Parent), CycleID: present(s.Cycle), ModuleIDs: s.Modules}
	var err error
	if in.StartDate, err = nativeDate("start", s.Start); err != nil {
		return in, err
	}
	if in.TargetDate, err = nativeDate("due", s.Due); err != nil {
		return in, err
	}
	return domain.CheckNewIssue(in)
}

func (s NativeStep) patch(i domain.Issue) (domain.IssuePatch, error) {
	p := domain.IssuePatch{Name: present(s.Title), StateID: present(s.State), Priority: present(domain.Priority(s.Priority)),
		SetStartDate: s.Start != "", SetTargetDate: s.Due != "", SetParentID: s.Parent != uuid.Nil(), ParentID: present(s.Parent),
		SetCycleID: s.Cycle != uuid.Nil(), CycleID: present(s.Cycle), AssigneeIDs: nativeIDs(s.Assignees), AddAssigneeIDs: nativeIDs(s.AssigneesAdd), RemoveAssigneeIDs: nativeIDs(s.AssigneesRemove),
		LabelIDs: nativeIDs(s.Labels), AddLabelIDs: nativeIDs(s.LabelsAdd), RemoveLabelIDs: nativeIDs(s.LabelsRemove),
		ModuleIDs: nativeIDs(s.Modules), AddModuleIDs: nativeIDs(s.ModulesAdd), RemoveModuleIDs: nativeIDs(s.ModulesRemove)}
	if s.SortOrder != nil {
		p.SortOrder = new(float64(*s.SortOrder))
	}
	if s.Append != nil && s.Replace != nil {
		return p, invalidNative("description")
	}
	if s.Append != nil {
		p.DescriptionHTML = new(i.DescriptionHTML + nativeText(*s.Append))
	}
	if s.Replace != nil {
		p.DescriptionHTML = new(nativeText(*s.Replace))
	}
	var err error
	if p.StartDate, err = nativeDate("start", s.Start); err != nil {
		return p, err
	}
	if p.TargetDate, err = nativeDate("due", s.Due); err != nil {
		return p, err
	}
	if s.DueShiftDays != nil {
		if p.SetTargetDate || i.TargetDate == nil || *s.DueShiftDays < -3652058 || *s.DueShiftDays > 3652058 {
			return p, invalidNative("due_shift_days")
		}
		d := shared.DateOf(i.TargetDate.Time().AddDate(0, 0, *s.DueShiftDays))
		if p.TargetDate, err = nativeDate("due", d.String()); err != nil {
			return p, err
		}
		p.SetTargetDate = true
	}
	for index, key := range s.Clear {
		if slices.Contains(s.Clear[:index], key) {
			return p, invalidNative("clear")
		}
		switch {
		case key == "due" && !p.SetTargetDate:
			p.SetTargetDate = true
		case key == "start" && !p.SetStartDate:
			p.SetStartDate = true
		case key == "cycle" && !p.SetCycleID:
			p.SetCycleID = true
		case key == "parent" && !p.SetParentID:
			p.SetParentID = true
		case key == "assignees" && p.AssigneeIDs == nil:
			p.AssigneeIDs = &[]uuid.UUID{}
		case key == "labels" && p.LabelIDs == nil:
			p.LabelIDs = &[]uuid.UUID{}
		case key == "modules" && p.ModuleIDs == nil:
			p.ModuleIDs = &[]uuid.UUID{}
		default:
			return p, invalidNative("clear")
		}
	}
	replace := s.Replace != nil || p.AssigneeIDs != nil || p.LabelIDs != nil || p.ModuleIDs != nil
	if (replace || s.Revision != "") && s.Revision != revision(i.UpdatedAt) {
		return p, invalidNative("revision")
	}
	return domain.CheckIssuePatch(p)
}
