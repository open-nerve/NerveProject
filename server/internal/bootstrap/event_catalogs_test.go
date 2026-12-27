package bootstrap

import (
	"maps"
	"slices"
	"testing"
	"time"
	"uuid"

	issuedomain "github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	notificationdomain "github.com/open-nerve/NerveProject/server/internal/modules/notification/domain"
	webhookdomain "github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// Every event a module publishes is delivered to webhooks or left out of
// their catalog for the reason here, and notified of or left out for the
// reason here: a new one that nobody thought of is neither, and would go
// nowhere without a word. (That its kind has a switch, and its type a rule,
// each module holds itself.)
func TestEveryEventIsTakenOrLeftOutOnPurpose(t *testing.T) {
	t.Parallel()
	const reaction, page = "a reaction writes no activity", "it is about no one work item, whose subscribers would be told"
	for _, tt := range []struct {
		taker   string
		takes   []string
		leftOut map[string]string // by event type, why
	}{
		{"the webhooks' catalog", webhookdomain.InternalTypes(), map[string]string{
			"issue.reaction_added": reaction, "issue.reaction_removed": reaction,
			"workspace.deleted": "its webhooks go with it",
		}},
		{"the notifications", notificationdomain.EventTypes(), map[string]string{
			"issue.reaction_added": reaction, "issue.reaction_removed": reaction,
			"issue.deleted": "its notifications go with it", "project.deleted": "its notifications go with it", "workspace.deleted": "its notifications go with it",
			"project.created": page, "project.updated": page, "project.archived": page, "project.unarchived": page,
			"planning.cycle_created": page, "planning.cycle_updated": page, "planning.cycle_deleted": page, "planning.cycle_archived": page,
			"planning.cycle_unarchived": page, "planning.module_created": page, "planning.module_updated": page, "planning.module_deleted": page,
			"planning.module_archived": page, "planning.module_unarchived": page,
		}},
	} {
		published := eventTypes()
		for _, kind := range published {
			_, out := tt.leftOut[kind]
			if in := slices.Contains(tt.takes, kind); in == out {
				t.Errorf("%s: taken by %s %v, left out here %v; want one of the two: take it, or write here why not", kind, tt.taker, in, out)
			}
		}
		for _, kind := range slices.Sorted(maps.Keys(tt.leftOut)) {
			if !slices.Contains(published, kind) {
				t.Errorf("%s is left out of %s here, but no module publishes it", kind, tt.taker)
			}
		}
	}
}

// Every field an update of a work item changes notifies its subscribers, or
// is left out for the reason here. A field of issuedomain.Update alone is
// its activity's rows, which are its event's changes; one that writes none
// is told no one at all.
func TestEveryFieldOfAnUpdateNotifiesOrIsLeftOutOnPurpose(t *testing.T) {
	t.Parallel()
	leftOut := map[string]string{
		"description": "only whom it mentions is told",
		"cycles":      "planning, not the work item itself, is what changed",
		"modules":     "planning, not the work item itself, is what changed",
	}
	updates := eachFieldAlone(t, func(_, u issuedomain.Update) []issuedomain.Activity { return issuedomain.UpdateActivity(u) })
	met := map[string]bool{}
	for _, field := range slices.Sorted(maps.Keys(updates)) {
		if len(updates[field]) == 0 {
			t.Errorf("a change of Update.%s alone writes no activity", field)
		}
		for _, a := range updates[field] {
			change := activityChange(a)
			met[change.Field] = true
			notifies := len(notificationdomain.NotifiableOf(shared.Event{ID: uuid.NewV7(), Type: issuedomain.EventIssueUpdated, OccurredAt: time.Unix(1, 0),
				Entity: shared.EntityRef{Kind: "issue", ID: uuid.NewV7()}, Changes: []shared.Change{change}}).Changes) > 0
			if _, out := leftOut[change.Field]; notifies == out {
				t.Errorf("a change of %s (Update.%s): notified of %v, left out here %v; want one of the two", change.Field, field, notifies, out)
			}
		}
	}
	for field := range leftOut {
		if !met[field] {
			t.Errorf("%s is left out here, but no update changes it", field)
		}
	}
}
