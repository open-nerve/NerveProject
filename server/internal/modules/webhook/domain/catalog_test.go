package domain_test

import (
	"fmt"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

var (
	workspace  = uuid.MustParse("0193e4c2-7a00-7000-8000-0000000000a1")
	project    = uuid.MustParse("0193e4c2-7a00-7000-8000-0000000000a2")
	actor      = uuid.MustParse("0193e4c2-7a00-7000-8000-0000000000a3")
	item       = uuid.MustParse("0193e4c2-7a00-7000-8000-0000000000b1")
	itemA      = uuid.MustParse("0193e4c2-7a00-7000-8000-0000000000b2")
	itemB      = uuid.MustParse("0193e4c2-7a00-7000-8000-0000000000b3")
	itemC      = uuid.MustParse("0193e4c2-7a00-7000-8000-0000000000b4")
	comment    = uuid.MustParse("0193e4c2-7a00-7000-8000-0000000000c1")
	link       = uuid.MustParse("0193e4c2-7a00-7000-8000-0000000000c2")
	attachment = uuid.MustParse("0193e4c2-7a00-7000-8000-0000000000c3")
	relation   = uuid.MustParse("0193e4c2-7a00-7000-8000-0000000000c4")
	cycle      = uuid.MustParse("0193e4c2-7a00-7000-8000-0000000000d1")
	module     = uuid.MustParse("0193e4c2-7a00-7000-8000-0000000000d2")
	at         = time.Date(2026, 3, 4, 5, 6, 7, 0, time.UTC)
)

// published is an internal event as its module publishes it: of type typ, about the entity kind id, by actor at
// at in the workspace's project.
func published(typ, kind string, id uuid.UUID, changes ...shared.Change) shared.Event {
	return shared.Event{ID: uuid.NewV7(), Type: typ, OccurredAt: at, WorkspaceID: workspace, ProjectID: project, ActorID: &actor,
		Entity: shared.EntityRef{Kind: kind, ID: id}, Changes: changes}
}

// external is the external event of type typ about the resource kind id, by actor at at, with changes and no id
// yet (numbered gives them).
func external(typ string, kind domain.Kind, id uuid.UUID, changes ...domain.Change) domain.External {
	return domain.External{Type: typ, OccurredAt: at, WorkspaceID: workspace, ActorID: &actor, Resource: domain.Resource{Kind: kind, ID: id},
		Changes: changes}
}

// counter stands in for newID: 0193e4c2-7a00-7000-8000-000000000001, …0002, … in turn.
func counter() func() uuid.UUID {
	n := 0
	return func() uuid.UUID {
		n++
		return uuid.MustParse(fmt.Sprintf("0193e4c2-7a00-7000-8000-%012d", n))
	}
}

// numbered is want with the ids counter gives, in order.
func numbered(want ...domain.External) []domain.External {
	next := counter()
	for i := range want {
		want[i].ID = next()
	}
	return want
}

// mapped is what Externals maps one publication of events to, newID counter.
func mapped(t *testing.T, events ...shared.Event) []domain.External {
	t.Helper()
	got, err := domain.Externals(events, counter())
	if err != nil {
		t.Fatalf("Externals = %v", err)
	}
	return got
}

// The 23 external types, by Plane's five kinds of resources (M8 design 3.1, M8 P2c spec §2.5), in the catalog's
// order: issue 5, issue_comment 3, cycle 5, module 5, project 5; each of the kind its switch is. A test delivery
// and an internal type are of no kind.
func TestTheCatalogHasTwentyThreeExternalTypes(t *testing.T) {
	want := []string{
		"issue.created", "issue.updated", "issue.deleted", "issue.archived", "issue.unarchived",
		"issue_comment.created", "issue_comment.updated", "issue_comment.deleted",
		"cycle.created", "cycle.updated", "cycle.deleted", "cycle.archived", "cycle.unarchived",
		"module.created", "module.updated", "module.deleted", "module.archived", "module.unarchived",
		"project.created", "project.updated", "project.deleted", "project.archived", "project.unarchived",
	}
	if got := domain.ExternalTypes(); !slices.Equal(got, want) {
		t.Fatalf("ExternalTypes() = %q, want %q", got, want)
	}
	kinds := map[string]domain.Kind{"issue": domain.KindIssue, "issue_comment": domain.KindIssueComment, "cycle": domain.KindCycle,
		"module": domain.KindModule, "project": domain.KindProject}
	for _, typ := range want {
		prefix, _, _ := strings.Cut(typ, ".")
		if got := domain.KindOf(typ); got != kinds[prefix] {
			t.Errorf("KindOf(%q) = %q, want %q", typ, got, kinds[prefix])
		}
	}
	for _, typ := range []string{domain.TypePing, "issue.reaction_added", "issue.link_created", "planning.cycle_created", "issue", ""} {
		if got := domain.KindOf(typ); got != "" {
			t.Errorf("KindOf(%q) = %q, want none", typ, got)
		}
	}
}

// The subscriber takes 30 of the 33 internal types (M8 P2c spec §2.5): all but the reactions, which write no
// activity, and the workspace's deletion, which takes its webhooks along (M8 design 3.1).
func TestTheSubscriberTakesThirtyInternalTypes(t *testing.T) {
	want := []string{
		"issue.created", "issue.updated", "issue.deleted", "issue.archived", "issue.unarchived",
		"issue.relation_added", "issue.relation_removed", "issue.link_created", "issue.link_updated", "issue.link_deleted",
		"asset.attachment_added", "asset.attachment_deleted",
		"issue.comment_created", "issue.comment_updated", "issue.comment_deleted",
		"planning.cycle_created", "planning.cycle_updated", "planning.cycle_deleted", "planning.cycle_archived", "planning.cycle_unarchived",
		"planning.module_created", "planning.module_updated", "planning.module_deleted", "planning.module_archived", "planning.module_unarchived",
		"project.created", "project.updated", "project.deleted", "project.archived", "project.unarchived",
	}
	if got := domain.InternalTypes(); !slices.Equal(got, want) {
		t.Fatalf("InternalTypes() = %q, want %q", got, want)
	}
}

// Each of the 30 internal types, published as its module publishes it, maps to its external events (M8 design
// 3.1, M8 P2a spec §2.2): issue.* to the same name, the relations, links and attachments to their work items'
// issue.updated, the comments to issue_comment.*, planning's to cycle.* and module.*, project.* to the same
// name; about the resource the event is about, by the event's actor at its moment.
func TestEachInternalTypeMapsToItsExternalEvents(t *testing.T) {
	state := uuid.MustParse("0193e4c2-7a00-7000-8000-0000000000e1")
	for _, tt := range []struct {
		event shared.Event
		want  []domain.External
	}{
		{published("issue.created", "issue", item, shared.Change{Field: "name", New: ptr("Fix it")}, shared.Change{Field: "state", New: ptr("Todo"), NewID: &state},
			shared.Change{Field: "sort_order", New: ptr("65535")}, shared.Change{Field: "sequence_id", New: ptr("7")}),
			[]domain.External{external("issue.created", domain.KindIssue, item)}},
		{published("issue.updated", "issue", item, shared.Change{Field: "priority", Old: ptr("low"), New: ptr("high")}),
			[]domain.External{external("issue.updated", domain.KindIssue, item, domain.Change{Field: "priority", OldValue: ptr("low"), NewValue: ptr("high")})}},
		{published("issue.deleted", "issue", item),
			[]domain.External{external("issue.deleted", domain.KindIssue, item)}},
		{published("issue.archived", "issue", item, shared.Change{Field: "archived_at", New: ptr("manual_archive")}),
			[]domain.External{external("issue.archived", domain.KindIssue, item)}},
		{published("issue.unarchived", "issue", item, shared.Change{Field: "archived_at", Old: ptr("archive"), New: ptr("restore")}),
			[]domain.External{external("issue.unarchived", domain.KindIssue, item)}},
		{relationEvent("issue.relation_added", "blocked_by", item, itemA, item),
			[]domain.External{external("issue.updated", domain.KindIssue, item, domain.Change{Field: "blocked_by", NewID: &itemA}),
				external("issue.updated", domain.KindIssue, itemA, domain.Change{Field: "blocking", NewID: &item})}},
		{relationEvent("issue.relation_removed", "relates_to", item, itemA, itemA),
			[]domain.External{external("issue.updated", domain.KindIssue, item, domain.Change{Field: "relates_to", OldID: &itemA}),
				external("issue.updated", domain.KindIssue, itemA, domain.Change{Field: "relates_to", OldID: &item})}},
		{published("issue.link_created", "issue_link", link, shared.Change{Field: "url", New: ptr("https://example.com/a")},
			shared.Change{Field: "title", New: ptr("A")}, shared.Change{Field: "issue", NewID: &item}),
			[]domain.External{external("issue.updated", domain.KindIssue, item, domain.Change{Field: "link", NewValue: ptr("https://example.com/a")})}},
		{published("issue.link_updated", "issue_link", link, shared.Change{Field: "url", Old: ptr("https://example.com/a"), New: ptr("https://example.com/b")},
			shared.Change{Field: "issue", NewID: &item}),
			[]domain.External{external("issue.updated", domain.KindIssue, item,
				domain.Change{Field: "link", OldValue: ptr("https://example.com/a"), NewValue: ptr("https://example.com/b")})}},
		{published("issue.link_deleted", "issue_link", link, shared.Change{Field: "url", Old: ptr("https://example.com/a")},
			shared.Change{Field: "title", Old: ptr("A")}, shared.Change{Field: "issue", OldID: &item}),
			[]domain.External{external("issue.updated", domain.KindIssue, item, domain.Change{Field: "link", OldValue: ptr("https://example.com/a")})}},
		{published("asset.attachment_added", "asset", attachment, shared.Change{Field: "issue", NewID: &item}),
			[]domain.External{external("issue.updated", domain.KindIssue, item, domain.Change{Field: "attachment", NewID: &attachment})}},
		{published("asset.attachment_deleted", "asset", attachment, shared.Change{Field: "issue", OldID: &item}),
			[]domain.External{external("issue.updated", domain.KindIssue, item, domain.Change{Field: "attachment", OldID: &attachment})}},
		{published("issue.comment_created", "issue_comment", comment, shared.Change{Field: "comment_html", New: ptr("<p>hi</p>")},
			shared.Change{Field: "mention", NewID: &itemA}, shared.Change{Field: "issue", NewID: &item}),
			[]domain.External{external("issue_comment.created", domain.KindIssueComment, comment)}},
		{published("issue.comment_updated", "issue_comment", comment, shared.Change{Field: "comment_html", Old: ptr("<p>hi</p>"), New: ptr("<p>yo</p>")},
			shared.Change{Field: "mention", NewID: &itemA}, shared.Change{Field: "issue", NewID: &item}),
			[]domain.External{external("issue_comment.updated", domain.KindIssueComment, comment, domain.Change{Field: "comment_html"})}},
		{published("issue.comment_deleted", "issue_comment", comment, shared.Change{Field: "comment_html", Old: ptr("<p>yo</p>")},
			shared.Change{Field: "issue", OldID: &item}),
			[]domain.External{external("issue_comment.deleted", domain.KindIssueComment, comment)}},
		{published("planning.cycle_created", "cycle", cycle), []domain.External{external("cycle.created", domain.KindCycle, cycle)}},
		{published("planning.cycle_updated", "cycle", cycle, shared.Change{Field: "name", Old: ptr("Sprint 1"), New: ptr("Sprint 2")}),
			[]domain.External{external("cycle.updated", domain.KindCycle, cycle, domain.Change{Field: "name", OldValue: ptr("Sprint 1"), NewValue: ptr("Sprint 2")})}},
		{published("planning.cycle_deleted", "cycle", cycle, shared.Change{Field: "name", Old: ptr("Sprint 2")}),
			[]domain.External{external("cycle.deleted", domain.KindCycle, cycle)}},
		{published("planning.cycle_archived", "cycle", cycle), []domain.External{external("cycle.archived", domain.KindCycle, cycle)}},
		{published("planning.cycle_unarchived", "cycle", cycle), []domain.External{external("cycle.unarchived", domain.KindCycle, cycle)}},
		{published("planning.module_created", "module", module), []domain.External{external("module.created", domain.KindModule, module)}},
		{published("planning.module_updated", "module", module, shared.Change{Field: "status", Old: ptr("backlog"), New: ptr("planned")}),
			[]domain.External{external("module.updated", domain.KindModule, module, domain.Change{Field: "status", OldValue: ptr("backlog"), NewValue: ptr("planned")})}},
		{published("planning.module_deleted", "module", module, shared.Change{Field: "name", Old: ptr("Auth")}),
			[]domain.External{external("module.deleted", domain.KindModule, module)}},
		{published("planning.module_archived", "module", module), []domain.External{external("module.archived", domain.KindModule, module)}},
		{published("planning.module_unarchived", "module", module), []domain.External{external("module.unarchived", domain.KindModule, module)}},
		{published("project.created", "project", project), []domain.External{external("project.created", domain.KindProject, project)}},
		{published("project.updated", "project", project, shared.Change{Field: "timezone", Old: ptr("UTC"), New: ptr("Asia/Shanghai")}),
			[]domain.External{external("project.updated", domain.KindProject, project, domain.Change{Field: "timezone", OldValue: ptr("UTC"), NewValue: ptr("Asia/Shanghai")})}},
		{published("project.deleted", "project", project), []domain.External{external("project.deleted", domain.KindProject, project)}},
		{published("project.archived", "project", project), []domain.External{external("project.archived", domain.KindProject, project)}},
		{published("project.unarchived", "project", project), []domain.External{external("project.unarchived", domain.KindProject, project)}},
	} {
		t.Run(tt.event.Type, func(t *testing.T) {
			if got, want := mapped(t, tt.event), numbered(tt.want...); !reflect.DeepEqual(got, want) {
				t.Errorf("Externals(%s) =\n%s\nwant\n%s", tt.event.Type, show(got), show(want))
			}
		})
	}
}

// relationEvent is the event of a relation of the stored type typ between from (its issue_id end) and to (its
// related end), asked for on asked (issue's relationEvent): the type, both ends and requested_on, all on the
// New side for an addition, the Old side for a removal.
func relationEvent(typ, stored string, from, to, asked uuid.UUID) shared.Event {
	reads := stored
	if asked == to {
		reads = map[string]string{"blocked_by": "blocking", "relates_to": "relates_to", "duplicate": "duplicate"}[stored]
	}
	changes := []shared.Change{{Field: "relation_type", New: ptr(stored)}, {Field: "issue", NewID: &from}, {Field: "related_issue", NewID: &to},
		{Field: "requested_on", New: ptr(reads), NewID: &asked}}
	if typ == "issue.relation_removed" {
		for n := range changes {
			changes[n].Old, changes[n].OldID, changes[n].New, changes[n].NewID = changes[n].New, changes[n].NewID, nil, nil
		}
	}
	return published(typ, "issue_relation", relation, changes...)
}

// show prints externals one a line, each change's pointers followed.
func show(externals []domain.External) string {
	var out string
	for _, e := range externals {
		actorText := "<nil>"
		if e.ActorID != nil {
			actorText = e.ActorID.String()
		}
		out += fmt.Sprintf("  %s %s %s %s/%s at %s by %s:%s\n", e.ID, e.Type, e.WorkspaceID, e.Resource.Kind, e.Resource.ID, e.OccurredAt, actorText,
			showChanges(e.Changes))
	}
	return out
}

// showChanges prints changes, each as {field old value→new value old id→new id}, - for none.
func showChanges(changes []domain.Change) string {
	var out string
	for _, c := range changes {
		out += " " + showChange(c)
	}
	return out
}

func showChange(c domain.Change) string {
	text := func(s *string) string {
		if s == nil {
			return "-"
		}
		return fmt.Sprintf("%q", *s)
	}
	id := func(u *uuid.UUID) string {
		if u == nil {
			return "-"
		}
		return u.String()
	}
	return fmt.Sprintf("{%s %s→%s %s→%s}", c.Field, text(c.OldValue), text(c.NewValue), id(c.OldID), id(c.NewID))
}

// One publication's issue.updated of one work item are one external event (M8 design 3.1, `D:79`): an addition
// of N relations from a work item, one PublishAll, is one issue.updated of that work item, its changes in the
// events' order, and one of each of the N others; each external event has an id of its own, the relation's two
// ends too.
func TestAPublicationMergesEachWorkItemsUpdates(t *testing.T) {
	got := mapped(t,
		relationEvent("issue.relation_added", "relates_to", item, itemA, item),
		relationEvent("issue.relation_added", "blocked_by", itemB, item, item), // asked as blocking, stored the other way round
		relationEvent("issue.relation_added", "duplicate", item, itemC, item))
	want := numbered(
		external("issue.updated", domain.KindIssue, item, domain.Change{Field: "relates_to", NewID: &itemA},
			domain.Change{Field: "blocking", NewID: &itemB}, domain.Change{Field: "duplicate", NewID: &itemC}),
		external("issue.updated", domain.KindIssue, itemA, domain.Change{Field: "relates_to", NewID: &item}),
		external("issue.updated", domain.KindIssue, itemB, domain.Change{Field: "blocked_by", NewID: &item}),
		external("issue.updated", domain.KindIssue, itemC, domain.Change{Field: "duplicate", NewID: &item}))
	if !reflect.DeepEqual(got, want) {
		t.Errorf("Externals =\n%s\nwant\n%s", show(got), show(want))
	}
}

// A merged issue.updated is at the moment and by the actor of the first event it merges (M8 P2c spec §2.5): a
// link added by a system write after a change of the priority, in one publication, is the priority's.
func TestAMergedUpdateIsTheFirstEventsMomentAndActor(t *testing.T) {
	later := published("issue.link_created", "issue_link", link, shared.Change{Field: "url", New: ptr("https://example.com/a")},
		shared.Change{Field: "issue", NewID: &item})
	later.OccurredAt, later.ActorID = at.Add(time.Second), nil
	got := mapped(t, published("issue.updated", "issue", item, shared.Change{Field: "priority", Old: ptr("low"), New: ptr("high")}), later)
	want := numbered(external("issue.updated", domain.KindIssue, item, domain.Change{Field: "priority", OldValue: ptr("low"), NewValue: ptr("high")},
		domain.Change{Field: "link", NewValue: ptr("https://example.com/a")}))
	if !reflect.DeepEqual(got, want) {
		t.Errorf("Externals =\n%s\nwant\n%s", show(got), show(want))
	}
}

// Only a work item's issue.updated merge (M8 P2c spec §2.5): two changes of one cycle in one publication are two
// cycle.updated; a work item's creation and its change are an issue.created and an issue.updated; nor do two
// publications merge.
func TestOtherExternalEventsDoNotMerge(t *testing.T) {
	name := func(from, to string) shared.Change { return shared.Change{Field: "name", Old: ptr(from), New: ptr(to)} }
	got := mapped(t, published("planning.cycle_updated", "cycle", cycle, name("a", "b")), published("planning.cycle_updated", "cycle", cycle, name("b", "c")),
		published("issue.created", "issue", item, shared.Change{Field: "name", New: ptr("a")}), published("issue.updated", "issue", item, name("a", "b")))
	want := numbered(
		external("cycle.updated", domain.KindCycle, cycle, domain.Change{Field: "name", OldValue: ptr("a"), NewValue: ptr("b")}),
		external("cycle.updated", domain.KindCycle, cycle, domain.Change{Field: "name", OldValue: ptr("b"), NewValue: ptr("c")}),
		external("issue.created", domain.KindIssue, item),
		external("issue.updated", domain.KindIssue, item, domain.Change{Field: "name", OldValue: ptr("a"), NewValue: ptr("b")}))
	if !reflect.DeepEqual(got, want) {
		t.Errorf("Externals =\n%s\nwant\n%s", show(got), show(want))
	}
	first, second := mapped(t, published("issue.updated", "issue", item, name("a", "b"))), mapped(t, published("issue.updated", "issue", item, name("b", "c")))
	if len(first) != 1 || len(second) != 1 {
		t.Errorf("two publications = %d and %d external events, want 1 and 1", len(first), len(second))
	}
}

// An event the catalog cannot read is an error, never a guess (M8 P2c spec R5): a type it does not take, a
// relation of a type it does not know or without an end, a link or an attachment without its work item, an
// event about another kind of entity than its type's, a change of a field the rules do not name.
func TestExternalsRefusesWhatItCannotRead(t *testing.T) {
	noEnd := relationEvent("issue.relation_added", "relates_to", item, itemA, item)
	noEnd.Changes = noEnd.Changes[:2]
	for name, e := range map[string]shared.Event{
		"a reaction":                  published("issue.reaction_added", "issue_comment_reaction", comment, shared.Change{Field: "reaction", New: ptr("+1")}),
		"the workspace's deletion":    published("workspace.deleted", "workspace", workspace),
		"a relation of no known type": relationEvent("issue.relation_added", "parent_of", item, itemA, item),
		"a relation without an end":   noEnd,
		"a link without its item":     published("issue.link_created", "issue_link", link, shared.Change{Field: "url", New: ptr("https://example.com/a")}),
		"an attachment without item":  published("asset.attachment_added", "asset", attachment),
		"another kind of entity":      published("issue.updated", "issue_link", link, shared.Change{Field: "priority", Old: ptr("low"), New: ptr("high")}),
		"an unknown field":            published("issue.updated", "issue", item, shared.Change{Field: "estimate_point", Old: ptr("1"), New: ptr("2")}),
		"a cycle's field on a module": published("planning.module_updated", "module", module, shared.Change{Field: "end_date", New: ptr("2026-03-04")}),
	} {
		if got, err := domain.Externals([]shared.Event{published("issue.deleted", "issue", itemA), e}, counter()); err == nil || got != nil {
			t.Errorf("%s: Externals = %d external events, %v; want none and an error", name, len(got), err)
		}
	}
}
