package domain

import (
	"fmt"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// Change is a change an external event carries (M8 design 3.2, M8 P2a spec
// §2.2): the field it changes and the pair its rule gives, values for a
// scalar of the resource's own, ids for what refers to another resource,
// neither for a long text or an object. A side that is none is left out
// of the JSON, as is a pair the rule does not give.
type Change struct {
	Field    string     `json:"field"`
	OldValue *string    `json:"old_value,omitempty"`
	NewValue *string    `json:"new_value,omitempty"`
	OldID    *uuid.UUID `json:"old_id,omitempty"`
	NewID    *uuid.UUID `json:"new_id,omitempty"`
}

// rule is what M8 P2a spec §2.2 gives of a change of a field.
type rule uint8

const (
	// givesValues: a one-line scalar of the resource's own, its old and new
	// values as written (rule 2).
	givesValues rule = iota + 1
	// givesIDs: a reference to another resource, its old and new ids alone,
	// never its name, which the owner may not read (rule 3).
	givesIDs
	// givesName: a long text or an object, its field's name alone, the whole
	// in the data; no HTML in the changes (rule 4).
	givesName
	// givesNothing: no change a receiver is given: no activity of its own,
	// a sort order or a mention (rule 5), or a comment's work item, which
	// the comment is under and the write does not change.
	givesNothing
)

// rules are the fields of each kind's updated events, by the names its
// module publishes them under (the work item's activity fields, the read
// shape's keys for the others), and the rule of each. A field not here is
// an error: a new field is given its rule before it is delivered.
var rules = map[Kind]map[string]rule{
	KindIssue: {
		"name": givesValues, "priority": givesValues, "start_date": givesValues, "target_date": givesValues, "intake": givesValues,
		"state": givesIDs, "parent": givesIDs, "labels": givesIDs, "assignees": givesIDs, "cycles": givesIDs, "modules": givesIDs,
		"description": givesName, "sort_order": givesNothing, "mention": givesNothing,
	},
	KindIssueComment: {"comment_html": givesName, "mention": givesNothing, "issue": givesNothing},
	KindCycle: {
		"name": givesValues, "start_date": givesValues, "end_date": givesValues,
		"description": givesName, "sort_order": givesNothing,
	},
	KindModule: {
		"name": givesValues, "start_date": givesValues, "target_date": givesValues, "status": givesValues,
		"lead_id": givesIDs, "member_ids": givesIDs,
		"description": givesName, "sort_order": givesNothing,
	},
	KindProject: {
		"name": givesValues, "identifier": givesValues, "network": givesValues, "cycle_view": givesValues, "module_view": givesValues,
		"issue_views_view": givesValues, "intake_view": givesValues, "guest_view_all_features": givesValues, "archive_in": givesValues,
		"timezone": givesValues, "cover_builtin_id": givesValues,
		"project_lead_id": givesIDs, "default_assignee_id": givesIDs, "cover_image_asset_id": givesIDs,
		"description": givesName, "logo_props": givesName,
	},
}

// whole is the external event of a creation, a deletion, an archive or an
// unarchive: about the resource, with no change, whatever the internal
// event carries; the type is the change, the data the resource (rule 6).
func whole(e shared.Event, to string) ([]External, error) {
	r, err := own(e, to)
	if err != nil {
		return nil, err
	}
	return []External{about(e, to, r, nil)}, nil
}

// fields is the external event of a change of the resource: one change for
// each of the write's that its kind's rule gives, in their order (rule 1).
// A value that is empty is none and left out, as a work item's activity
// writes a date that is none (issue's dayText) and a cycle's and a module's
// changes give none as nil, so that the three kinds give it alike.
func fields(e shared.Event, to string) ([]External, error) {
	r, err := own(e, to)
	if err != nil {
		return nil, err
	}
	var changes []Change
	for _, c := range e.Changes {
		rule, ok := rules[r.Kind][c.Field]
		if !ok {
			return nil, fmt.Errorf("no rule for a change of a %s's %q", r.Kind, c.Field)
		}
		switch rule {
		case givesValues:
			changes = append(changes, Change{Field: c.Field, OldValue: some(c.Old), NewValue: some(c.New)})
		case givesIDs:
			changes = append(changes, Change{Field: c.Field, OldID: c.OldID, NewID: c.NewID})
		case givesName:
			changes = append(changes, Change{Field: c.Field})
		}
	}
	return []External{about(e, to, r, changes)}, nil
}

// some is the value v, nil for none: nil or empty.
func some(v *string) *string {
	if v == nil || *v == "" {
		return nil
	}
	return v
}

// relation is a relation's addition or removal as its two work items'
// issue.updated, the one at its issue_id end first (rule 7): each a change
// whose field is the type that end reads (the stored type, the other end's
// reading of it at the related end, M8 P2c spec R5), the other end's id
// its new id for an addition, its old id for a removal. The event names
// the stored type and the ends on its New side for an addition, its Old
// side for a removal (issue's relationEvent).
func relation(e shared.Event, to string) ([]External, error) {
	added := e.Type == "issue.relation_added"
	stored, from, related := find(e, "relation_type"), find(e, "issue"), find(e, "related_issue")
	typ, issueID, relatedID := stored.New, from.NewID, related.NewID
	if !added {
		typ, issueID, relatedID = stored.Old, from.OldID, related.OldID
	}
	if typ == nil || issueID == nil || relatedID == nil {
		return nil, fmt.Errorf("a relation without its type or one of its ends")
	}
	reads, ok := OtherEndReads(*typ)
	if !ok {
		return nil, fmt.Errorf("a relation of the unknown type %q", *typ)
	}
	end := func(field string, at, other uuid.UUID) External {
		c := Change{Field: field, NewID: &other}
		if !added {
			c.OldID, c.NewID = &other, nil
		}
		return about(e, to, Resource{Kind: KindIssue, ID: at}, []Change{c})
	}
	return []External{end(*typ, *issueID, *relatedID), end(reads, *relatedID, *issueID)}, nil
}

// link is a link's creation, change or deletion as its work item's
// issue.updated, its one change link, the URL its value, only new for a
// creation, only old for a deletion; a change of its title alone writes no
// activity and is no change (rule 7).
func link(e shared.Event, to string) ([]External, error) {
	item, err := workItem(e)
	if err != nil {
		return nil, err
	}
	var changes []Change
	if url := find(e, "url"); url.Old != nil || url.New != nil {
		changes = []Change{{Field: "link", OldValue: url.Old, NewValue: url.New}}
	}
	return []External{about(e, to, item, changes)}, nil
}

// attachment is an attachment's addition or deletion as its work item's
// issue.updated, its one change attachment, the attachment's id its new id
// for an addition, its old id for a deletion (rule 7).
func attachment(e shared.Event, to string) ([]External, error) {
	item, err := workItem(e)
	if err != nil {
		return nil, err
	}
	c := Change{Field: "attachment", NewID: &e.Entity.ID}
	if e.Type == "asset.attachment_deleted" {
		c.OldID, c.NewID = c.NewID, nil
	}
	return []External{about(e, to, item, []Change{c})}, nil
}

// workItem is the work item a link or an attachment event is under: its
// issue change's id, new, or old for a deletion.
func workItem(e shared.Event) (Resource, error) {
	c := find(e, "issue")
	id := c.NewID
	if id == nil {
		id = c.OldID
	}
	if id == nil {
		return Resource{}, fmt.Errorf("no work item")
	}
	return Resource{Kind: KindIssue, ID: *id}, nil
}

// find is e's change of field, or none.
func find(e shared.Event, field string) shared.Change {
	for _, c := range e.Changes {
		if c.Field == field {
			return c
		}
	}
	return shared.Change{}
}
