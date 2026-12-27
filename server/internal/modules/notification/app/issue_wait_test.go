package app_test

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/notification/app"
)

// projectIssues answers whether a deleted project's work items remain.
type projectIssues func(uuid.UUID) (bool, error)

func (f projectIssues) ProjectIssuesRemain(_ context.Context, project uuid.UUID) (bool, error) {
	return f(project)
}

// While the project's work items remain, issue.delete_rows still deleting them, the deletion of its notifications
// waits (M7 P1b spec 2.8, R3), until an hour after its enqueueing: from then on each run fails, for River's retries and
// attempt limit, as a snooze consumes no attempt.
func TestIssueWaitLastsAnHourAtMost(t *testing.T) {
	t.Parallel()
	now, project := time.Date(2026, 11, 17, 9, 0, 0, 0, time.UTC), uuid.NewV7()
	unavailable := errors.New("database unavailable")
	for _, tt := range []struct {
		name    string
		remain  bool
		read    error
		waited  time.Duration
		waits   bool
		failure string
	}{
		{"just enqueued", true, nil, 0, true, ""},
		{"short of the hour", true, nil, time.Hour - time.Nanosecond, true, ""},
		{"the hour", true, nil, time.Hour, false, project.String()},
		{"past it", true, nil, 3 * time.Hour, false, project.String()},
		{"nothing remains", false, nil, 0, false, ""},
		{"nothing remains past the hour", false, nil, 3 * time.Hour, false, ""},
		{"the read fails", false, unavailable, 0, false, unavailable.Error()},
	} {
		t.Run(tt.name, func(t *testing.T) {
			wait := app.NewIssueWait(projectIssues(func(asked uuid.UUID) (bool, error) {
				if asked != project {
					t.Errorf("asked about %s, want %s", asked, project)
				}
				return tt.remain, tt.read
			}), func() time.Time { return now })
			waits, err := wait.Remain(t.Context(), project, now.Add(-tt.waited))
			if waits != tt.waits || (err != nil) != (tt.failure != "") || err != nil && !strings.Contains(err.Error(), tt.failure) {
				t.Errorf("Remain() = %t, %v, want %t and an error of %q", waits, err, tt.waits, tt.failure)
			}
		})
	}
}
