package domain_test

import (
	"reflect"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// The cells of M8 P2a spec §2.2's eight rules of the external changes, which M8 P2c spec §2.5 applies to each
// internal type. Each event is as its module publishes it (issue's updatedChanges and activity rows, planning's
// CycleChanges and ModuleChanges, project's ProjectChanges).

var (
	stateA, stateB = uuid.MustParse("0193e4c2-7a00-7000-8000-0000000000e1"), uuid.MustParse("0193e4c2-7a00-7000-8000-0000000000e2")
	labelA, labelB = uuid.MustParse("0193e4c2-7a00-7000-8000-0000000000e3"), uuid.MustParse("0193e4c2-7a00-7000-8000-0000000000e4")
	cycleA, cycleB = uuid.MustParse("0193e4c2-7a00-7000-8000-0000000000e5"), uuid.MustParse("0193e4c2-7a00-7000-8000-0000000000e6")
	moduleA        = uuid.MustParse("0193e4c2-7a00-7000-8000-0000000000e7")
	accountA       = uuid.MustParse("0193e4c2-7a00-7000-8000-0000000000f1")
	accountB       = uuid.MustParse("0193e4c2-7a00-7000-8000-0000000000f2")
	asset          = uuid.MustParse("0193e4c2-7a00-7000-8000-0000000000f3")
)

// changesOf is the changes of the one external event e maps to, or fails.
func changesOf(t *testing.T, e shared.Event) []domain.Change {
	t.Helper()
	got := mapped(t, e)
	if len(got) != 1 {
		t.Fatalf("Externals(%s) = %d external events, want 1:\n%s", e.Type, len(got), show(got))
	}
	return got[0].Changes
}

// sameChanges fails unless got are want.
func sameChanges(t *testing.T, name string, got []domain.Change, want ...domain.Change) {
	t.Helper()
	if !reflect.DeepEqual(got, want) {
		t.Errorf("%s: changes =%s\nwant%s", name, showChanges(got), showChanges(want))
	}
}

func values(field string, from, to *string) domain.Change {
	return domain.Change{Field: field, OldValue: from, NewValue: to}
}

func ids(field string, from, to *uuid.UUID) domain.Change {
	return domain.Change{Field: field, OldID: from, NewID: to}
}

// Rules 1 and 2: one change for each change of the write, by its field (the activity's field for a work item,
// the read shape's key for the others), in the write's order; the resource's own one-line scalars give their
// old and new values as written, but a side that is none is left out: a cycle's and a module's none, and a work
// item's empty value, as its activity writes a date that is none.
func TestScalarsGiveTheirValues(t *testing.T) {
	text := func(field, from, to string) shared.Change {
		return shared.Change{Field: field, Old: ptr(from), New: ptr(to)}
	}
	sameChanges(t, "work item", changesOf(t, published("issue.updated", "issue", item, text("name", "a", "b"), text("priority", "low", "high"),
		text("start_date", "2026-03-01", ""), text("target_date", "", "2026-03-09"), text("intake", "pending", "accepted"))),
		values("name", ptr("a"), ptr("b")), values("priority", ptr("low"), ptr("high")), values("start_date", ptr("2026-03-01"), nil),
		values("target_date", nil, ptr("2026-03-09")), values("intake", ptr("pending"), ptr("accepted")))
	sameChanges(t, "cycle", changesOf(t, published("planning.cycle_updated", "cycle", cycle, text("name", "a", "b"),
		shared.Change{Field: "start_date", New: ptr("2026-03-01")}, shared.Change{Field: "end_date", Old: ptr("2026-03-09")})),
		values("name", ptr("a"), ptr("b")), values("start_date", nil, ptr("2026-03-01")), values("end_date", ptr("2026-03-09"), nil))
	sameChanges(t, "module", changesOf(t, published("planning.module_updated", "module", module, text("name", "a", "b"),
		text("start_date", "2026-03-01", "2026-03-02"), text("target_date", "2026-03-08", "2026-03-09"), text("status", "backlog", "planned"))),
		values("name", ptr("a"), ptr("b")), values("start_date", ptr("2026-03-01"), ptr("2026-03-02")),
		values("target_date", ptr("2026-03-08"), ptr("2026-03-09")), values("status", ptr("backlog"), ptr("planned")))
	fields := []string{"name", "identifier", "network", "cycle_view", "module_view", "issue_views_view", "intake_view", "guest_view_all_features",
		"archive_in", "timezone"}
	var changes []shared.Change
	var want []domain.Change
	for _, f := range fields {
		changes, want = append(changes, text(f, f+" before", f+" after")), append(want, values(f, ptr(f+" before"), ptr(f+" after")))
	}
	changes = append(changes, shared.Change{Field: "cover_builtin_id", New: ptr("mountains")})
	want = append(want, values("cover_builtin_id", nil, ptr("mountains")))
	sameChanges(t, "project", changesOf(t, published("project.updated", "project", project, changes...)), want...)
}

// Rule 3: what refers to another resource gives its ids alone, never its name or identifier, which the owner may
// not read (M8 design 3.2): a work item's state, parent, labels, assignees, cycles and modules; a module's lead
// and members; a project's lead, default assignee and uploaded cover.
func TestReferencesGiveTheirIDsAlone(t *testing.T) {
	sameChanges(t, "work item", changesOf(t, published("issue.updated", "issue", item,
		shared.Change{Field: "parent", Old: ptr(""), New: ptr("WEB-12"), NewID: &itemA},
		shared.Change{Field: "state", Old: ptr("Todo"), New: ptr("Done"), OldID: &stateA, NewID: &stateB},
		shared.Change{Field: "labels", Old: ptr(""), New: ptr("bug"), NewID: &labelA},
		shared.Change{Field: "labels", Old: ptr("ui"), New: ptr(""), OldID: &labelB},
		shared.Change{Field: "assignees", Old: ptr(""), New: ptr("Ann"), NewID: &accountA},
		shared.Change{Field: "assignees", Old: ptr("Bob"), New: ptr(""), OldID: &accountB},
		shared.Change{Field: "cycles", Old: ptr("Sprint 1"), New: ptr("Sprint 2"), OldID: &cycleA, NewID: &cycleB},
		shared.Change{Field: "modules", Old: ptr(""), New: ptr("Auth"), NewID: &moduleA})),
		ids("parent", nil, &itemA), ids("state", &stateA, &stateB), ids("labels", nil, &labelA), ids("labels", &labelB, nil),
		ids("assignees", nil, &accountA), ids("assignees", &accountB, nil), ids("cycles", &cycleA, &cycleB), ids("modules", nil, &moduleA))
	sameChanges(t, "module", changesOf(t, published("planning.module_updated", "module", module,
		shared.Change{Field: "lead_id", OldID: &accountA}, shared.Change{Field: "member_ids", NewID: &accountB},
		shared.Change{Field: "member_ids", OldID: &accountA})),
		ids("lead_id", &accountA, nil), ids("member_ids", nil, &accountB), ids("member_ids", &accountA, nil))
	sameChanges(t, "project", changesOf(t, published("project.updated", "project", project,
		shared.Change{Field: "project_lead_id", NewID: &accountA}, shared.Change{Field: "default_assignee_id", OldID: &accountA, NewID: &accountB},
		shared.Change{Field: "cover_image_asset_id", OldID: &asset})),
		ids("project_lead_id", nil, &accountA), ids("default_assignee_id", &accountA, &accountB), ids("cover_image_asset_id", &asset, nil))
}

// Rule 4: long texts and objects give their field's name alone, the whole in the data (M8 design 3.2: no HTML
// in the changes): a description of each resource, a project's logo_props, a comment's body.
func TestLongTextsAndObjectsGiveTheirNameAlone(t *testing.T) {
	description := shared.Change{Field: "description", Old: ptr("<p>a</p>"), New: ptr("<p>b</p>")}
	for _, e := range []shared.Event{published("issue.updated", "issue", item, description), published("planning.cycle_updated", "cycle", cycle, description),
		published("planning.module_updated", "module", module, description), published("project.updated", "project", project, description)} {
		sameChanges(t, e.Type, changesOf(t, e), domain.Change{Field: "description"})
	}
	sameChanges(t, "logo", changesOf(t, published("project.updated", "project", project,
		shared.Change{Field: "logo_props", Old: ptr(`{"in_use":"emoji"}`), New: ptr(`{"in_use":"icon"}`)})), domain.Change{Field: "logo_props"})
	sameChanges(t, "comment", changesOf(t, published("issue.comment_updated", "issue_comment", comment,
		shared.Change{Field: "comment_html", Old: ptr("<p>a</p>"), New: ptr("<p>b</p>")}, shared.Change{Field: "issue", NewID: &item})),
		domain.Change{Field: "comment_html"})
}

// Rule 5: what writes no activity is not delivered: a work item's sort_order and the members it newly mentions,
// a cycle's or a module's sort_order; a comment's mentions too, and its work item, which is not a change of it.
func TestSortOrderAndMentionsAreNotDelivered(t *testing.T) {
	sortOrder := shared.Change{Field: "sort_order", Old: ptr("65535"), New: ptr("131070")}
	mention := shared.Change{Field: "mention", NewID: &accountA}
	sameChanges(t, "work item", changesOf(t, published("issue.updated", "issue", item, shared.Change{Field: "priority", Old: ptr("low"), New: ptr("high")},
		sortOrder, mention)), values("priority", ptr("low"), ptr("high")))
	sameChanges(t, "cycle", changesOf(t, published("planning.cycle_updated", "cycle", cycle, shared.Change{Field: "name", Old: ptr("a"), New: ptr("b")},
		sortOrder)), values("name", ptr("a"), ptr("b")))
	sameChanges(t, "comment", changesOf(t, published("issue.comment_updated", "issue_comment", comment,
		shared.Change{Field: "comment_html", Old: ptr("<p>a</p>"), New: ptr("<p>b</p>")}, mention, shared.Change{Field: "issue", NewID: &item})),
		domain.Change{Field: "comment_html"})
	for _, e := range []shared.Event{published("issue.updated", "issue", item, sortOrder), published("issue.updated", "issue", item, sortOrder, mention),
		published("planning.cycle_updated", "cycle", cycle, sortOrder), published("planning.module_updated", "module", module, sortOrder)} {
		if got := mapped(t, e); len(got) != 0 {
			t.Errorf("only %d changes of no activity, %s: Externals =\n%s\nwant none", len(e.Changes), e.Type, show(got))
		}
	}
}

// Rule 6: a creation, a deletion, an archive and an unarchive carry no change, whatever the internal event
// carries (a work item's creation its whole state, its archive archived_at, a cycle's deletion its name): the
// type is the change, the data the resource.
func TestCreationsDeletionsAndArchivesCarryNoChange(t *testing.T) {
	name := shared.Change{Field: "name", Old: ptr("a"), New: ptr("b")}
	for _, e := range []shared.Event{
		published("issue.created", "issue", item, name, shared.Change{Field: "state", New: ptr("Todo"), NewID: &stateA}),
		published("issue.deleted", "issue", item, name), published("issue.archived", "issue", item, shared.Change{Field: "archived_at", New: ptr("archive")}),
		published("issue.unarchived", "issue", item, name),
		published("issue.comment_created", "issue_comment", comment, shared.Change{Field: "comment_html", New: ptr("<p>a</p>")}),
		published("issue.comment_deleted", "issue_comment", comment, shared.Change{Field: "comment_html", Old: ptr("<p>a</p>")}),
		published("planning.cycle_created", "cycle", cycle, name), published("planning.cycle_deleted", "cycle", cycle, name),
		published("planning.module_archived", "module", module, name), published("project.unarchived", "project", project, name),
	} {
		t.Run(e.Type, func(t *testing.T) {
			if got := changesOf(t, e); got != nil {
				t.Errorf("changes =%s, want none", showChanges(got))
			}
		})
	}
}

// Rule 7: the cascades are their work items' issue.updated. A relation is one at each end, its field the type
// that end reads (M8 P2c spec R5: blocked_by and blocking each the other's, relates_to and duplicate
// themselves), new_id (an addition) or old_id (a removal) the other end; a link is link, its value the URL, a
// change of the title alone no change; an attachment is attachment, its id.
func TestCascadesAreTheirWorkItemsUpdates(t *testing.T) {
	for _, tt := range []struct {
		event            shared.Event
		fromEnd, toEnd   string
		removed          bool
		fromItem, toItem uuid.UUID
	}{
		{relationEvent("issue.relation_added", "blocked_by", item, itemA, item), "blocked_by", "blocking", false, item, itemA},
		{relationEvent("issue.relation_added", "blocked_by", itemA, item, item), "blocked_by", "blocking", false, itemA, item},
		{relationEvent("issue.relation_removed", "blocked_by", item, itemA, itemA), "blocked_by", "blocking", true, item, itemA},
		{relationEvent("issue.relation_added", "relates_to", item, itemA, itemA), "relates_to", "relates_to", false, item, itemA},
		{relationEvent("issue.relation_removed", "duplicate", item, itemA, item), "duplicate", "duplicate", true, item, itemA},
	} {
		end := func(field string, other uuid.UUID) domain.Change {
			if tt.removed {
				return ids(field, &other, nil)
			}
			return ids(field, nil, &other)
		}
		want := numbered(external("issue.updated", domain.KindIssue, tt.fromItem, end(tt.fromEnd, tt.toItem)),
			external("issue.updated", domain.KindIssue, tt.toItem, end(tt.toEnd, tt.fromItem)))
		if got := mapped(t, tt.event); !reflect.DeepEqual(got, want) {
			t.Errorf("%s of %s: Externals =\n%s\nwant\n%s", tt.event.Type, tt.fromEnd, show(got), show(want))
		}
	}
	url := func(from, to *string) shared.Change { return shared.Change{Field: "url", Old: from, New: to} }
	within := shared.Change{Field: "issue", NewID: &item}
	sameChanges(t, "link created", changesOf(t, published("issue.link_created", "issue_link", link, url(nil, ptr("https://a.test/")),
		shared.Change{Field: "title", New: ptr("A")}, within)), values("link", nil, ptr("https://a.test/")))
	sameChanges(t, "link's URL changed", changesOf(t, published("issue.link_updated", "issue_link", link, url(ptr("https://a.test/"), ptr("https://b.test/")),
		shared.Change{Field: "title", Old: ptr("A"), New: ptr("B")}, within)), values("link", ptr("https://a.test/"), ptr("https://b.test/")))
	if got := mapped(t, published("issue.link_updated", "issue_link", link, shared.Change{Field: "title", Old: ptr("A"), New: ptr("B")}, within)); len(got) != 0 {
		t.Errorf("a link's title changed alone: Externals =\n%s\nwant none", show(got))
	}
	sameChanges(t, "attachment added", changesOf(t, published("asset.attachment_added", "asset", attachment, within)), ids("attachment", nil, &attachment))
}

// Rule 8: a write with no change left once the rules apply is not delivered, of every kind: a work item's
// change of its sort order and its mentions, a link's of its title, a comment's of its mentions alone, a
// project's change of nothing.
func TestAWriteWithNothingLeftIsNotDelivered(t *testing.T) {
	for _, e := range []shared.Event{
		published("issue.updated", "issue", item, shared.Change{Field: "sort_order", New: ptr("1")}, shared.Change{Field: "mention", NewID: &accountA}),
		published("issue.link_updated", "issue_link", link, shared.Change{Field: "title", Old: ptr("A"), New: ptr("B")}, shared.Change{Field: "issue", NewID: &item}),
		published("issue.comment_updated", "issue_comment", comment, shared.Change{Field: "mention", NewID: &accountA}, shared.Change{Field: "issue", NewID: &item}),
		published("planning.module_updated", "module", module, shared.Change{Field: "sort_order", New: ptr("1")}),
		published("project.updated", "project", project),
	} {
		if got := mapped(t, e); len(got) != 0 {
			t.Errorf("%s with nothing left: Externals =\n%s\nwant none", e.Type, show(got))
		}
	}
}
