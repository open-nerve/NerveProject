package httpadapter

import (
	"reflect"
	"slices"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// The four shapes a work item is answered in are mapped field by field: a
// list's row shows every field it has, and its detail, an intake's row and a
// webhook's each show the row's as it does, and their own. A field of the
// contract that a mapping forgets is answered empty, which no compiler and
// no schema tells.
func TestEveryShapeOfAWorkItemShowsItsRow(t *testing.T) {
	id, text, at, day := uuid.NewV7(), "x", time.Date(2026, 10, 17, 9, 0, 0, 0, time.UTC), shared.DateOf(time.Date(2026, 10, 17, 0, 0, 0, 0, time.UTC))
	i := domain.Issue{IssueSummary: domain.IssueSummary{
		ID: id, WorkspaceID: id, ProjectID: id, SequenceID: 7, Name: text, StateID: id, Priority: domain.PriorityHigh,
		StartDate: &day, TargetDate: &day, ParentID: &id, SortOrder: 1,
		CompletedAt: &at, ArchivedAt: &at, AssigneeIDs: []uuid.UUID{id}, LabelIDs: []uuid.UUID{id}, CycleID: &id, ModuleIDs: []uuid.UUID{id},
		CreatedByID: &id, UpdatedByID: &id, CreatedAt: at, UpdatedAt: at, SubIssuesCount: 1, LinkCount: 1, AttachmentCount: 1,
	}, DescriptionHTML: text, DescriptionStripped: &text, Subscribed: true,
		Intake: &domain.IntakeFacts{Status: domain.IntakeSnoozed, SnoozedTill: &at}}
	row := reflect.ValueOf(issueRow(i.IssueSummary))
	listed := domain.IntakeIssue{IssueSummary: i.IssueSummary, Intake: *i.Intake}
	for _, tt := range []struct {
		shape   any
		without []string // the row's fields it does not have
	}{{issueRow(i.IssueSummary), nil}, {issueDetail(i), nil}, {intakeIssueRow(listed), nil}, {webhookIssue(i), []string{"SubIssuesCount"}}} {
		shape := reflect.ValueOf(tt.shape)
		name := shape.Type().Name()
		for n := range shape.NumField() {
			if shape.Field(n).IsZero() {
				t.Errorf("%s.%s is empty, though the work item has everything", name, shape.Type().Field(n).Name)
			}
		}
		for n := range row.NumField() {
			field := row.Type().Field(n).Name
			got := shape.FieldByName(field)
			if slices.Contains(tt.without, field) {
				if got.IsValid() {
					t.Errorf("%s has %s: take it off its line here", name, field)
				}
				continue
			}
			if !got.IsValid() || !reflect.DeepEqual(got.Interface(), row.Field(n).Interface()) {
				t.Errorf("%s.%s = %v; want the row's, %v", name, field, got, row.Field(n))
			}
		}
	}
}
