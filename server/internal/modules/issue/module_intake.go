package issue

import (
	"context"
	"time"
	"uuid"
)

// IntakeItem intentionally omits user IDs and duplicate targets. The issue
// detail reader resolves related content within its separate authorization.
type IntakeItem struct {
	ID                      uuid.UUID
	Sequence                int
	Title, Status, Revision string
	SnoozedUntil            *time.Time
}

func (m *Module) ReadIntake(ctx context.Context, project uuid.UUID, status, cursor string) ([]IntakeItem, int64, string, error) {
	args := map[string][]string{"limit": {"6"}}
	if status != "" {
		args["status"] = []string{status}
	}
	if cursor != "" {
		args["cursor"] = []string{cursor}
	}
	p, err := m.uc.ListIntakeIssues.Execute(ctx, project, args)
	if err != nil {
		return nil, 0, "", err
	}
	out := make([]IntakeItem, len(p.Data))
	for i, r := range p.Data {
		out[i] = IntakeItem{ID: r.ID, Sequence: r.SequenceID, Title: r.Name, Status: string(r.Intake.Status), Revision: r.UpdatedAt.UTC().Format(time.RFC3339Nano), SnoozedUntil: r.Intake.SnoozedTill}
	}
	return out, p.Total, p.NextCursor, nil
}
func (m *Module) CountIntake(ctx context.Context, slug string) (map[uuid.UUID]int64, error) {
	rows, err := m.uc.CountIntakeIssues.Execute(ctx, slug)
	if err != nil {
		return nil, err
	}
	counts := make(map[uuid.UUID]int64, len(rows))
	for _, r := range rows {
		counts[r.ProjectID] = r.Pending
	}
	return counts, nil
}
