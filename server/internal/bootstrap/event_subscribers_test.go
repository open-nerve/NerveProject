package bootstrap

import (
	"reflect"
	"slices"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue"
	"github.com/open-nerve/NerveProject/server/internal/modules/navigation"
	"github.com/open-nerve/NerveProject/server/internal/modules/notification"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// The app's dispatcher has fourteen subscribers (M8 P2a spec 2.10, M8 P2b spec §2.7), in their registration order,
// which is the order of their delivery (eventSubscribers): each by its name, whether it takes the events one at a
// time (Handle) or a publication's at once (HandleAll), and the types it takes, as its module declares them. P2a adds
// nine event types and no subscriber, and none of the fourteen takes any of the nine: the notification, navigation,
// asset and webhook subscribers do no more work than before. P2b adds the webhook module's, last, which deletes a
// deleted workspace's webhooks in its transaction (P2b spec R12). A subscriber added, or one's types or way of taking
// them changed, is a row changed here; P2c's webhook delivery adds the fifteenth (P2b spec §5). The ports are
// Provide(nil...), as in TestPlanningEventDirectory, and the inserter a zero value: building the subscribers touches
// no database.
func TestTheAppsEventSubscribers(t *testing.T) {
	type row struct {
		name, takes string
		types       []string
	}
	const one, all = "Handle", "HandleAll"
	gone := []string{"project.deleted", "workspace.deleted"}
	want := []row{
		{"issue_attachment_changes", one, []string{"asset.attachment_added", "asset.attachment_deleted"}},
		{"crawl_on_link_change", one, []string{"issue.link_created", "issue.link_updated"}},
		{"delete_rows_on_deletion", one, gone},
		{"issue_membership_removals", one, []string{"planning.cycle_deleted", "planning.module_deleted"}},
		{"planning_delete_rows_on_deletion", one, gone},
		{"asset_rows_on_deletion", one, []string{"issue.deleted", "issue.comment_deleted"}},
		{"asset_scope_on_deletion", one, gone},
		{"forget_deleted_issue_notifications", one, []string{"issue.deleted"}},
		{"notification_delete_rows_on_deletion", one, gone},
		{"notify_on_issue_events", all, []string{"issue.created", "issue.updated", "issue.archived", "issue.unarchived",
			"issue.comment_created", "issue.comment_updated", "issue.comment_deleted", "issue.link_created", "issue.link_updated",
			"issue.link_deleted", "issue.relation_added", "issue.relation_removed", "asset.attachment_added", "asset.attachment_deleted"}},
		{"navigation_delete_rows_on_deletion", one, gone},
		{"navigation_favorite_cascades", one, []string{"planning.cycle_archived", "planning.cycle_deleted", "planning.module_archived",
			"planning.module_deleted", "project.archived"}},
		{"navigation_forget_deleted_issue_visits", one, []string{"issue.deleted"}},
		{"webhook_forget_deleted_workspace", one, []string{"workspace.deleted"}},
	}
	subscribers := eventSubscribers(issue.Provide(nil, nil), asset.Provide(nil), notification.Provide(nil), navigation.Provide(nil),
		webhook.Provide(nil), jobInserter{})

	t.Run("the fourteen, in their order", func(t *testing.T) {
		takes := func(s shared.EventSubscriber) string {
			switch {
			case s.Handle != nil && s.HandleAll == nil:
				return one
			case s.Handle == nil && s.HandleAll != nil:
				return all
			}
			return "neither or both"
		}
		if len(subscribers) != len(want) {
			t.Errorf("%d subscribers; want %d", len(subscribers), len(want))
		}
		for i := range max(len(subscribers), len(want)) {
			switch {
			case i >= len(want):
				t.Errorf("subscriber %d: unexpected %s", i+1, subscribers[i].Name)
			case i >= len(subscribers):
				t.Errorf("subscriber %d: %s missing", i+1, want[i].name)
			default:
				got := row{subscribers[i].Name, takes(subscribers[i]), subscribers[i].Types}
				if !reflect.DeepEqual(got, want[i]) {
					t.Errorf("subscriber %d = %v; want %v", i+1, got, want[i])
				}
			}
		}
	})

	t.Run("none takes P2a's nine new types", func(t *testing.T) {
		declared := eventTypes()
		for _, kind := range []string{"planning.cycle_created", "planning.cycle_updated", "planning.cycle_unarchived",
			"planning.module_created", "planning.module_updated", "planning.module_unarchived",
			"project.created", "project.updated", "project.unarchived"} {
			if !slices.Contains(declared, kind) {
				t.Errorf("%s is not in the app's event directory", kind)
			}
			for _, s := range subscribers {
				if slices.Contains(s.Types, kind) {
					t.Errorf("%s takes %s", s.Name, kind)
				}
			}
		}
	})
}
