package postgresadapter

import (
	"context"
	"errors"
	"fmt"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/adapter/postgres/gen"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// GreatestSortOrder reads the greatest sort order of the project's
// undeleted work items in the state, archived ones too, nil when it has
// none (M4 design 3.7).
func (s *Store) GreatestSortOrder(ctx context.Context, projectID, stateID uuid.UUID) (*float64, error) {
	greatest, err := s.queries(ctx).GreatestSortOrder(ctx, gen.GreatestSortOrderParams{ProjectID: projectID, StateID: stateID})
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		return nil, nil
	case err != nil:
		return nil, fmt.Errorf("read the greatest sort order of state %s: %w", stateID, err)
	}
	return &greatest, nil
}

// InsertIssue inserts the work item r. The use case checked every value
// and took its number under the project's lock, so any violation is a bug:
// an internal error (500), not a domain error.
func (s *Store) InsertIssue(ctx context.Context, r app.IssueRow) error {
	err := s.queries(ctx).InsertIssue(ctx, gen.InsertIssueParams{
		ID: r.ID, WorkspaceID: r.WorkspaceID, ProjectID: r.ProjectID, StateID: r.StateID, Name: r.Name, Priority: string(r.Priority),
		StartDate: timeOf(r.StartDate), TargetDate: timeOf(r.TargetDate), ParentID: r.ParentID, SequenceID: int32(r.SequenceID),
		DescriptionHtml: r.DescriptionHTML, DescriptionStripped: r.DescriptionStripped,
		SortOrder: r.SortOrder, CompletedAt: r.CompletedAt, By: &r.By, At: r.At,
	})
	if err != nil {
		return fmt.Errorf("insert work item %s: %w", r.ID, err)
	}
	return nil
}

// InsertAssignees inserts the work item's assignees' rows r.
func (s *Store) InsertAssignees(ctx context.Context, r app.LinkRows) error {
	err := s.queries(ctx).InsertAssignees(ctx, gen.InsertAssigneesParams{
		Ids: r.IDs, WorkspaceID: r.WorkspaceID, ProjectID: r.ProjectID, IssueID: r.IssueID, AssigneeIds: r.Targets, By: &r.By, At: r.At,
	})
	return linked(err, "assignees", r.IssueID)
}

// InsertLabels inserts the work item's labels' rows r.
func (s *Store) InsertLabels(ctx context.Context, r app.LinkRows) error {
	err := s.queries(ctx).InsertLabels(ctx, gen.InsertLabelsParams{
		Ids: r.IDs, WorkspaceID: r.WorkspaceID, ProjectID: r.ProjectID, IssueID: r.IssueID, LabelIds: r.Targets, By: &r.By, At: r.At,
	})
	return linked(err, "labels", r.IssueID)
}

// InsertCycle inserts the work item's row of the cycle r names, the one it
// joins (M6 P3a spec R4). A work item is in one cycle at most: a second
// undeleted row breaks the partial unique key on issue_id, a bug the
// write's lock and checks rule out, so an error.
func (s *Store) InsertCycle(ctx context.Context, r app.LinkRows) error {
	err := s.queries(ctx).InsertCycleIssues(ctx, gen.InsertCycleIssuesParams{
		Ids: r.IDs, WorkspaceID: r.WorkspaceID, ProjectID: r.ProjectID, IssueID: r.IssueID, CycleIds: r.Targets, By: &r.By, At: r.At,
	})
	return linked(err, "cycle", r.IssueID)
}

// InsertModules inserts the work item's rows of the modules r names, those
// it joins (M6 P3a spec R4).
func (s *Store) InsertModules(ctx context.Context, r app.LinkRows) error {
	err := s.queries(ctx).InsertModuleIssues(ctx, gen.InsertModuleIssuesParams{
		Ids: r.IDs, WorkspaceID: r.WorkspaceID, ProjectID: r.ProjectID, IssueID: r.IssueID, ModuleIds: r.Targets, By: &r.By, At: r.At,
	})
	return linked(err, "modules", r.IssueID)
}

// InsertSubscribers inserts the work item's subscribers' rows r, but of an
// account that subscribes to it already or that r names before (M4 design
// 3.12).
func (s *Store) InsertSubscribers(ctx context.Context, r app.LinkRows) error {
	count, err := s.queries(ctx).InsertSubscribers(ctx, gen.InsertSubscribersParams{
		Ids: r.IDs, WorkspaceID: r.WorkspaceID, ProjectID: r.ProjectID, IssueID: r.IssueID, SubscriberIds: r.Targets, By: &r.By, At: r.At,
	})
	app.ObserveSubscribers(ctx, count)
	return linked(err, "subscribers", r.IssueID)
}

// linked is err, an insert of the work item issue's rows of table, as the
// insert's error; nil is nil.
func linked(err error, table string, issue uuid.UUID) error {
	if err != nil {
		return fmt.Errorf("insert the %s of work item %s: %w", table, issue, err)
	}
	return nil
}

// InsertActivities inserts rows in one statement, in their order, and none
// for none: a creation writes one more than it has assignees (M4 design
// 3.13), and a cycle's transfer or deletion one for each of its work items,
// under their project's lock.
func (s *Store) InsertActivities(ctx context.Context, rows []app.ActivityRow) error {
	n := len(rows)
	if n == 0 {
		return nil
	}
	p := gen.InsertActivitiesParams{Ids: make([]uuid.UUID, n), WorkspaceIds: make([]uuid.UUID, n), ProjectIds: make([]uuid.UUID, n),
		IssueIds: make([]uuid.UUID, n), Verbs: make([]string, n), Fields: make([]string, n), HaveOldValues: make([]bool, n), OldValues: make([]string, n),
		HaveNewValues: make([]bool, n), NewValues: make([]string, n), OldIdentifiers: make([]uuid.UUID, n), NewIdentifiers: make([]uuid.UUID, n),
		Comments: make([]string, n), ActorIds: make([]uuid.UUID, n), Ats: make([]time.Time, n)}
	for i, r := range rows {
		a := r.Activity
		p.Ids[i], p.WorkspaceIds[i], p.ProjectIds[i], p.IssueIds[i], p.Verbs[i], p.Comments[i], p.Ats[i] = r.ID, r.WorkspaceID, r.ProjectID, r.IssueID,
			string(a.Verb), a.Comment, r.At
		p.Fields[i], _ = given(a.Field)
		p.OldValues[i], p.HaveOldValues[i] = given(a.OldValue)
		p.NewValues[i], p.HaveNewValues[i] = given(a.NewValue)
		p.OldIdentifiers[i], _ = given(a.OldIdentifier)
		p.NewIdentifiers[i], _ = given(a.NewIdentifier)
		p.ActorIds[i], _ = given(r.ActorID)
	}
	if err := s.queries(ctx).InsertActivities(ctx, p); err != nil {
		return fmt.Errorf("insert %d activities, the first of work item %s: %w", n, rows[0].IssueID, err)
	}
	return nil
}

// given is the value of p and whether there is one: the zero value for
// none, as the arrays of InsertActivities, which hold no NULL, have it.
func given[T any](p *T) (T, bool) {
	if p == nil {
		var none T
		return none, false
	}
	return *p, true
}

// IssueByNumber reads the id of the project's undeleted work item, archived
// or not, of the number (M4 design 3.7); found is false when there is
// none.
func (s *Store) IssueByNumber(ctx context.Context, projectID uuid.UUID, number int) (uuid.UUID, bool, error) {
	id, err := s.queries(ctx).IssueByNumber(ctx, gen.IssueByNumberParams{ProjectID: projectID, SequenceID: int32(number)})
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		return uuid.UUID{}, false, nil
	case err != nil:
		return uuid.UUID{}, false, fmt.Errorf("find work item %d of project %s: %w", number, projectID, err)
	}
	return id, true, nil
}

// GetIssue reads the undeleted work item id, archived or not, with its
// assignees and labels (M4 design 5.2); found is false when there is none.
func (s *Store) GetIssue(ctx context.Context, id uuid.UUID) (domain.Issue, bool, error) {
	r, err := s.queries(ctx).GetIssue(ctx, id)
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		return domain.Issue{}, false, nil
	case err != nil:
		return domain.Issue{}, false, fmt.Errorf("read work item %s: %w", id, err)
	}
	return issueOf(r), true, nil
}

// GetIssues reads the undeleted work items among ids, archived or not,
// each as GetIssue reads it, in id order (M4 design 3.9).
func (s *Store) GetIssues(ctx context.Context, ids []uuid.UUID) ([]domain.Issue, error) {
	rows, err := s.queries(ctx).GetIssues(ctx, ids)
	if err != nil {
		return nil, fmt.Errorf("read %d work items: %w", len(ids), err)
	}
	issues := make([]domain.Issue, len(rows))
	for n, r := range rows {
		issues[n] = issueOf(gen.GetIssueRow(r))
	}
	return issues, nil
}

// UnfilteredIssueSummaries reads the undeleted work items among ids, archived
// or not, as a list shows them, in id order, whoever asks: the guest rule is
// the use case's to ask.
func (s *Store) UnfilteredIssueSummaries(ctx context.Context, ids []uuid.UUID) ([]domain.IssueSummary, error) {
	rows, err := s.queries(ctx).UnfilteredIssueSummaries(ctx, ids)
	if err != nil {
		return nil, fmt.Errorf("read the rows of %d work items: %w", len(ids), err)
	}
	issues := make([]domain.IssueSummary, len(rows))
	for n, r := range rows {
		issues[n] = summaryOf(r)
	}
	return issues, nil
}

// issueOf is the work item in full that GetIssue or GetIssues answers as r,
// with its undeleted intake row, none when the row's status is NULL (M7 P2a
// spec 2.3).
func issueOf(r gen.GetIssueRow) domain.Issue {
	return domain.Issue{
		IssueSummary: summaryOf(gen.UnfilteredIssueSummariesRow{
			ID: r.ID, WorkspaceID: r.WorkspaceID, ProjectID: r.ProjectID, SequenceID: r.SequenceID, Name: r.Name, StateID: r.StateID,
			Priority: r.Priority, StartDate: r.StartDate, TargetDate: r.TargetDate, ParentID: r.ParentID, SortOrder: r.SortOrder,
			CompletedAt: r.CompletedAt, ArchivedAt: r.ArchivedAt, CreatedByID: r.CreatedByID, UpdatedByID: r.UpdatedByID,
			CreatedAt: r.CreatedAt, UpdatedAt: r.UpdatedAt, AssigneeIds: r.AssigneeIds, LabelIds: r.LabelIds, CycleID: r.CycleID,
			ModuleIds: r.ModuleIds, LinkCount: r.LinkCount,
		}),
		DescriptionHTML: r.DescriptionHtml, DescriptionStripped: r.DescriptionStripped,
		Intake: intakeOf(r.IntakeStatus, r.IntakeSnoozedTill, r.IntakeDuplicateToID),
	}
}

// summaryOf is the work item a read answers as r, as a list shows it.
func summaryOf(r gen.UnfilteredIssueSummariesRow) domain.IssueSummary {
	return domain.IssueSummary{
		ID: r.ID, WorkspaceID: r.WorkspaceID, ProjectID: r.ProjectID, SequenceID: int(r.SequenceID), Name: r.Name, StateID: r.StateID,
		Priority: domain.Priority(r.Priority), StartDate: dayOf(r.StartDate), TargetDate: dayOf(r.TargetDate), ParentID: r.ParentID,
		SortOrder: r.SortOrder, CompletedAt: r.CompletedAt, ArchivedAt: r.ArchivedAt, CreatedByID: r.CreatedByID, UpdatedByID: r.UpdatedByID,
		CreatedAt: r.CreatedAt, UpdatedAt: r.UpdatedAt, AssigneeIDs: r.AssigneeIds, LabelIDs: r.LabelIds, CycleID: r.CycleID,
		ModuleIDs: r.ModuleIds, LinkCount: r.LinkCount,
	}
}

// intakeOf is the intake row a read of a work item left-joins, of the
// status, NULL when it has none, the time and the target.
func intakeOf(status *string, till *time.Time, target *uuid.UUID) *domain.IntakeFacts {
	if status == nil {
		return nil
	}
	return &domain.IntakeFacts{Status: domain.IntakeStatus(*status), SnoozedTill: till, DuplicateToID: target}
}

// dayOf is the day of a date column as pgx reads it, midnight UTC; nil for
// NULL.
func dayOf(t *time.Time) *shared.Date {
	if t == nil {
		return nil
	}
	d := shared.DateOf(*t)
	return &d
}

// timeOf is d as a date column is written, its midnight UTC; nil for none.
func timeOf(d *shared.Date) *time.Time {
	if d == nil {
		return nil
	}
	t := d.Time()
	return &t
}
