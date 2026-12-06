package domain

import (
	"fmt"
	"slices"
	"strings"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// Kind is one of Plane's five kinds of resources a webhook takes the events
// of, each with its switch (M8 design 3.1): an external event's type is
// its kind, a dot and its verb, and the resource it is about is of its
// kind.
type Kind string

// The five kinds, by Plane's names.
const (
	KindProject      Kind = "project"
	KindIssue        Kind = "issue"
	KindCycle        Kind = "cycle"
	KindModule       Kind = "module"
	KindIssueComment Kind = "issue_comment"
)

// TypePing is the type of a test delivery (M8 design 3.7): of no kind,
// with no changes, its data the webhook's id (PingData).
const TypePing = "webhook.ping"

// typeIssueUpdated is the external type the cascades map to and the only
// one a publication merges (Externals).
const typeIssueUpdated = "issue.updated"

// catalog maps each internal event type the subscriber takes to its
// external type and the way its resources and changes are read (M8 design
// 3.1, M8 P2a spec §2.2, M8 P2c spec §2.5): issue.* to the same name, and
// the relations, the links and the attachments, which write their work
// items' activity, to issue.updated; the comments to issue_comment.*;
// planning's cycles and modules to cycle.* and module.*; project.* to the
// same name. 30 of the 33 internal types: the reactions write no activity
// and the workspace's deletion takes its webhooks along. Its external
// types, in their first row's order, are ExternalTypes.
var catalog = []mapping{
	{"issue.created", "issue.created", whole},
	{"issue.updated", typeIssueUpdated, fields},
	{"issue.deleted", "issue.deleted", whole},
	{"issue.archived", "issue.archived", whole},
	{"issue.unarchived", "issue.unarchived", whole},
	{"issue.relation_added", typeIssueUpdated, relation},
	{"issue.relation_removed", typeIssueUpdated, relation},
	{"issue.link_created", typeIssueUpdated, link},
	{"issue.link_updated", typeIssueUpdated, link},
	{"issue.link_deleted", typeIssueUpdated, link},
	{"asset.attachment_added", typeIssueUpdated, attachment},
	{"asset.attachment_deleted", typeIssueUpdated, attachment},
	{"issue.comment_created", "issue_comment.created", whole},
	{"issue.comment_updated", "issue_comment.updated", fields},
	{"issue.comment_deleted", "issue_comment.deleted", whole},
	{"planning.cycle_created", "cycle.created", whole},
	{"planning.cycle_updated", "cycle.updated", fields},
	{"planning.cycle_deleted", "cycle.deleted", whole},
	{"planning.cycle_archived", "cycle.archived", whole},
	{"planning.cycle_unarchived", "cycle.unarchived", whole},
	{"planning.module_created", "module.created", whole},
	{"planning.module_updated", "module.updated", fields},
	{"planning.module_deleted", "module.deleted", whole},
	{"planning.module_archived", "module.archived", whole},
	{"planning.module_unarchived", "module.unarchived", whole},
	{"project.created", "project.created", whole},
	{"project.updated", "project.updated", fields},
	{"project.deleted", "project.deleted", whole},
	{"project.archived", "project.archived", whole},
	{"project.unarchived", "project.unarchived", whole},
}

// ExternalTypes are the 23 types of the events webhooks are delivered (M8
// design 3.1): issue 5, issue_comment 3, cycle 5, module 5, project 5, each
// created, updated, deleted and, but for a comment, archived and
// unarchived. The contract's webhooks: root has each, and webhook.ping.
func ExternalTypes() []string {
	var types []string
	for _, m := range catalog {
		if !slices.Contains(types, m.external) {
			types = append(types, m.external)
		}
	}
	return types
}

// InternalTypes are the 30 internal event types the subscriber that
// enqueues deliveries takes, in the catalog's order.
func InternalTypes() []string {
	types := make([]string, len(catalog))
	for i, m := range catalog {
		types[i] = m.internal
	}
	return types
}

// KindOf is the kind of the external type t, whose switch decides whether
// a webhook takes it; none for a type the catalog has not, the test
// delivery's too.
func KindOf(t string) Kind {
	if !slices.ContainsFunc(catalog, func(m mapping) bool { return m.external == t }) {
		return ""
	}
	return kindOf(t)
}

// kindOf is the kind the external type t names: what comes before its dot.
func kindOf(t string) Kind {
	kind, _, _ := strings.Cut(t, ".")
	return Kind(kind)
}

// otherEndReads is a relation's type as its other end reads it (M8 P2c spec
// R5): blocked_by and blocking each the other, relates_to and duplicate
// themselves. The domain cannot import the issue module, whose
// RelationType.Reversed says the same; bootstrap's
// webhook_relation_readings_test.go holds the two equal.
var otherEndReads = map[string]string{
	"blocked_by": "blocking",
	"blocking":   "blocked_by",
	"relates_to": "relates_to",
	"duplicate":  "duplicate",
}

// OtherEndReads is the relation type t as a relation's other end reads it,
// and whether t is one of the four; an unknown type is no reading at all,
// never mapped to another (M8 P2c spec R5).
func OtherEndReads(t string) (string, bool) {
	reads, ok := otherEndReads[t]
	return reads, ok
}

// External is an external event (M8 design 3.1, 3.2): its own id, a new
// UUIDv7 that every webhook it is delivered to and every attempt share;
// its type; the business moment, the workspace and the actor of the write,
// none for a system write; the resource it is about, by its kind and id,
// which each attempt renders anew; and the changes the write made to it.
type External struct {
	ID          uuid.UUID
	Type        string
	OccurredAt  time.Time
	WorkspaceID uuid.UUID
	ActorID     *uuid.UUID
	Resource    Resource
	Changes     []Change
}

// Resource is the resource an external event is about: its kind and id.
type Resource struct {
	Kind Kind
	ID   uuid.UUID
}

// Externals is what one publication's events are delivered as, in their
// order, each given a new id by newID (M8 design 3.1, M8 P2c spec §2.5):
// each internal event as the catalog reads it; an updated one with no
// change left by the rules is not delivered (M8 P2a spec §2.2 rule 8); and
// one work item's issue.updated are one, its changes those of the events
// in their order, at the moment and by the actor of the first (`D:79`), so
// an addition of N relations is one for the work item it was asked on and
// one for each of the others. No other type merges, nor do two
// publications. An event the catalog cannot read is an error, never a
// guess: its type is not the catalog's, or a field, a relation's type or
// end, or the resource is not as its module publishes them.
func Externals(events []shared.Event, newID func() uuid.UUID) ([]External, error) {
	var out []External
	merged := map[uuid.UUID]int{} // a work item's issue.updated: its place in out
	for _, e := range events {
		i := slices.IndexFunc(catalog, func(m mapping) bool { return m.internal == e.Type })
		if i < 0 {
			return nil, fmt.Errorf("webhook: no external event for an internal event of type %q", e.Type)
		}
		read, err := catalog[i].read(e, catalog[i].external)
		if err != nil {
			return nil, fmt.Errorf("webhook: %s %s: %w", e.Type, e.ID, err)
		}
		for _, x := range read {
			if strings.HasSuffix(x.Type, ".updated") && len(x.Changes) == 0 {
				continue
			}
			if x.Type == typeIssueUpdated {
				if first, ok := merged[x.Resource.ID]; ok {
					out[first].Changes = append(out[first].Changes, x.Changes...)
					continue
				}
				merged[x.Resource.ID] = len(out)
			}
			out = append(out, x)
		}
	}
	for i := range out {
		out[i].ID = newID()
	}
	return out, nil
}

// mapping is a row of the catalog: an internal type, the external type
// it maps to and how its external events are read.
type mapping struct {
	internal, external string
	read               reader
}

// reader reads the external events of e, of type to, without their ids.
type reader func(e shared.Event, to string) ([]External, error)

// about is the external event of type to of e's write about r, with
// changes.
func about(e shared.Event, to string, r Resource, changes []Change) External {
	return External{Type: to, OccurredAt: e.OccurredAt, WorkspaceID: e.WorkspaceID, ActorID: e.ActorID, Resource: r, Changes: changes}
}

// own is the resource e is about itself, of to's kind: a work item, a
// comment, a cycle, a module or a project, as its module names it.
func own(e shared.Event, to string) (Resource, error) {
	kind := kindOf(to)
	if e.Entity.Kind != string(kind) {
		return Resource{}, fmt.Errorf("an event about a %q, not a %s", e.Entity.Kind, kind)
	}
	return Resource{Kind: kind, ID: e.Entity.ID}, nil
}
