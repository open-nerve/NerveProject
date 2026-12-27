package domain

import "strings"

// ListOrder is a list ordering word: a field, with a leading minus for
// descending.
type ListOrder string

// ListKeyKind is what an order compares two work items by, and so what a
// cursor holds the last one's key as. Every kind but a name has an exact
// integer that orders as it does, which the query compares (ListCursor.Key).
type ListKeyKind uint8

const (
	// ListKeyNumber is a finite float64.
	ListKeyNumber ListKeyKind = iota + 1
	// ListKeyMoment is a time in UTC, in whole microseconds.
	ListKeyMoment
	// ListKeyDay is a day.
	ListKeyDay
	// ListKeyName is a name as names are ordered (NameOrderKey).
	ListKeyName
	// ListKeyCount is a number of things, none below zero.
	ListKeyCount
	// ListKeyRank is a priority's rank, from 0 for none to 4 for urgent.
	ListKeyRank
)

// ListCatalog is what an order needs read for the listed projects besides
// their states, which every list reads: the names, or the counts, of
// something the issue module holds only the ids of.
type ListCatalog uint8

const (
	// ListLabelNames are the names of the projects' labels.
	ListLabelNames ListCatalog = iota + 1
	// ListAssigneeNames are the names of the accounts assigned in them.
	ListAssigneeNames
	// ListCycleNames are the names of the projects' cycles.
	ListCycleNames
	// ListModuleNames are the names of the projects' modules.
	ListModuleNames
	// ListAttachmentCounts are how many attachments their work items have.
	ListAttachmentCounts
)

// listOrder is one field a list is ordered by.
type listOrder struct {
	key ListKeyKind
	// nullable is true where a work item may have no key: it then comes
	// last, in both directions.
	nullable bool
	// ascendingOnly is true for a field with no descending word.
	ascendingOnly bool
	catalog       ListCatalog
}

// listOrders are the fields a list is ordered by, on every page alike: the
// cycles' and the modules' names order the member's list too (M6 P3b spec
// R3). A field added here needs its key in list_issues.sql, and its catalog,
// if that is a new one, read by the use case (Listing).
var listOrders = map[string]listOrder{
	"sort_order":       {key: ListKeyNumber, ascendingOnly: true},
	"created_at":       {key: ListKeyMoment},
	"updated_at":       {key: ListKeyMoment},
	"start_date":       {key: ListKeyDay, nullable: true},
	"target_date":      {key: ListKeyDay, nullable: true},
	"priority":         {key: ListKeyRank},
	"state_name":       {key: ListKeyName, nullable: true},
	"label_name":       {key: ListKeyName, nullable: true, catalog: ListLabelNames},
	"assignee_name":    {key: ListKeyName, nullable: true, catalog: ListAssigneeNames},
	"cycle_name":       {key: ListKeyName, nullable: true, catalog: ListCycleNames},
	"module_name":      {key: ListKeyName, nullable: true, catalog: ListModuleNames},
	"sub_issues_count": {key: ListKeyCount},
	"link_count":       {key: ListKeyCount},
	"attachment_count": {key: ListKeyCount, catalog: ListAttachmentCounts},
}

// ListOrderAllowed accepts the implemented ordering words.
func ListOrderAllowed(value ListOrder) bool {
	order, ok := listOrders[value.Field()]
	return ok && (!value.Descending() || !order.ascendingOnly)
}

// Field is the field o orders by, without the direction.
func (o ListOrder) Field() string { return strings.TrimPrefix(string(o), "-") }

// Descending reports whether o puts the greatest key first.
func (o ListOrder) Descending() bool { return strings.HasPrefix(string(o), "-") }

// Key is what o compares by.
func (o ListOrder) Key() ListKeyKind { return listOrders[o.Field()].key }

// Catalog is what o needs read besides the states, zero for nothing.
func (o ListOrder) Catalog() ListCatalog { return listOrders[o.Field()].catalog }

// NameOrderKey folds only ASCII capitals. UTF-8 byte ordering of valid
// Unicode then agrees with codepoint order and PostgreSQL COLLATE C.
func NameOrderKey(name string) string {
	key := []byte(name)
	for i, b := range key {
		if b >= 'A' && b <= 'Z' {
			key[i] = b + ('a' - 'A')
		}
	}
	return string(key)
}
