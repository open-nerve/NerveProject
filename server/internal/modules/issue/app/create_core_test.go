package app

import (
	"context"
	"slices"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

// Unused ports panic through the embedded interface, so the core cannot
// silently acquire authorization, a gate or another transaction here.
type coreRows struct {
	IssueCreator
	row         IssueRow
	subscribers LinkRows
	activities  []ActivityRow
	version     domain.DescriptionVersion
	event       shared.Event
	clockReads  int
	at          time.Time
}

func (r *coreRows) InsertIssue(_ context.Context, row IssueRow) error { r.row = row; return nil }
func (r *coreRows) GreatestSortOrder(context.Context, uuid.UUID, uuid.UUID) (*float64, error) {
	return nil, nil
}
func (r *coreRows) InsertSubscribers(_ context.Context, rows LinkRows) error {
	r.subscribers = rows
	return nil
}

// IsSubscribed answers whether the subscribers' rows inserted under the
// work item issueID name the account.
func (r *coreRows) IsSubscribed(_ context.Context, issueID, account uuid.UUID) (bool, error) {
	return r.subscribers.IssueID == issueID && slices.Contains(r.subscribers.Targets, account), nil
}
func (r *coreRows) InsertActivities(_ context.Context, rows []ActivityRow) error {
	r.activities = rows
	return nil
}
func (r *coreRows) InsertDescriptionVersion(_ context.Context, v domain.DescriptionVersion) error {
	r.version = v
	return nil
}
func (r *coreRows) GetIssue(_ context.Context, id uuid.UUID) (domain.Issue, bool, error) {
	return domain.Issue{IssueSummary: domain.IssueSummary{ID: id, Name: "stored projection"}}, true, nil
}
func (r *coreRows) States(context.Context, uuid.UUID) ([]StateRef, error) {
	return []StateRef{{ID: uuid.MustParse("0199a2b4-0000-7000-8000-0000000000c1"), Name: "Done", Default: true, Group: domain.GroupCompleted}}, nil
}
func (r *coreRows) Next(context.Context, uuid.UUID) (int, error) { return 7, nil }
func (r *coreRows) Now() time.Time {
	r.clockReads++
	return r.at.Add(time.Duration(r.clockReads-1) * time.Hour)
}
func (r *coreRows) Clean(string) domain.RichText {
	return domain.RichText{HTML: "<p>Hi</p>", Text: "Hi"}
}
func (r *coreRows) Publish(_ context.Context, e shared.Event) error { r.event = e; return nil }

func (r *coreRows) CountIssueAttachments(_ context.Context, ids []uuid.UUID) ([]AttachmentCount, error) {
	rows := make([]AttachmentCount, len(ids))
	for n, id := range ids {
		rows[n].IssueID = id
	}
	return rows, nil
}

// A second clock reading or returning a separate At would split the draft's
// eventual deletion time from the actual issue, child rows, version and event.
func TestCreateCoreReturnsItsWriteMoment(t *testing.T) {
	r := &coreRows{at: time.Date(2044, 5, 6, 7, 8, 9, 123456000, time.UTC)}
	core := NewIssueCreation(IssueCreationDeps{Attachments: r, Issues: r, States: r, Sequences: r, Clock: r, Sanitizer: r, Events: r})
	in, err := domain.CheckNewIssue(domain.NewIssue{Name: "Hi"})
	if err != nil {
		t.Fatal(err)
	}
	actor, project, workspace := uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
	got, at, err := core.createLocked(context.Background(), actor, project, held{project: LockedProject{WorkspaceID: workspace}}, in, asAsked)
	if err != nil {
		t.Fatal(err)
	}
	sharedtest.WantAll(t, r, map[string]bool{
		"the clock read once":           r.clockReads == 1,
		"its moment answered":           at.Equal(r.at),
		"the row's moment":              r.row.At.Equal(at),
		"its completion's":              r.row.CompletedAt != nil && r.row.CompletedAt.Equal(at),
		"the subscribers'":              r.subscribers.At.Equal(at),
		"the version saved then":        r.version.LastSavedAt.Equal(at),
		"the version created then":      r.version.CreatedAt.Equal(at),
		"the version last changed then": r.version.UpdatedAt.Equal(at),
		"the event's moment":            r.event.OccurredAt.Equal(at),
	})
	if len(r.activities) != 1 || !r.activities[0].At.Equal(at) {
		t.Fatalf("activities=%+v", r.activities)
	}
	sharedtest.WantAll(t, r, map[string]bool{
		"the row answered":    got.ID == r.row.ID && got.Name == "stored projection",
		"the row the actor's": r.row.By == actor,
		"the subscribers his": r.subscribers.By == actor,
		"the version his":     r.version.OwnedByID == actor,
		"the event his":       r.event.ActorID != nil && *r.event.ActorID == actor,
	})
}

func TestCreateCorePreparationDoesNotReadClockOrWriteRows(t *testing.T) {
	r := &coreRows{at: time.Date(2044, 5, 6, 7, 8, 9, 0, time.UTC)}
	u := NewIssueCreation(IssueCreationDeps{Attachments: r, Issues: r, States: r, Sequences: r, Clock: r, Sanitizer: r, Events: r})
	in, err := domain.CheckNewIssue(domain.NewIssue{Name: "Prepared"})
	if err != nil {
		t.Fatal(err)
	}
	actor, project, workspace := uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
	p, err := u.prepareLocked(context.Background(), actor, project, held{project: LockedProject{WorkspaceID: workspace}}, in, asAsked)
	if err != nil {
		t.Fatal(err)
	}
	if r.clockReads != 0 || r.row.ID != uuid.Nil() || p.row.ID == uuid.Nil() || !p.row.At.IsZero() || p.row.CompletedAt != nil {
		t.Fatalf("preparation wrote or read clock: %+v %+v", r, p)
	}
	at := r.at.Add(48 * time.Hour)
	got, err := u.writePreparedAt(context.Background(), p, at)
	if err != nil {
		t.Fatal(err)
	}
	sharedtest.WantAll(t, r, map[string]bool{
		"the clock not read":     r.clockReads == 0,
		"the prepared row":       got.ID == p.row.ID,
		"its number":             r.row.SequenceID == 7,
		"the row's moment given": r.row.At.Equal(at),
		"the event's":            r.event.OccurredAt.Equal(at),
		"the completion's":       r.row.CompletedAt != nil && r.row.CompletedAt.Equal(at),
	})
}
