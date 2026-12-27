package domain

import (
	"slices"
	"strconv"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// IDFilter keeps UUID alternatives and the empty-value alternative together.
type IDFilter struct {
	IDs  []uuid.UUID
	None bool
}

// ListFilters contains alternatives within each field. Different fields are
// conjunctive. Start and Target are nil without a condition on the date.
type ListFilters struct {
	StateIDs, CreatorIDs, MentionIDs, SubscriberIDs, ProjectIDs []uuid.UUID
	StateGroups                                                 []StateGroup
	Priorities                                                  []Priority
	Labels, Assignees, Cycles, Modules                          IDFilter
	Start, Target                                               *DateFilter
	SubIssues                                                   bool
	Archived                                                    bool
}

// ListQuery is a list request, independent of HTTP binding, as ParseListQuery
// lets it through: its words are its page's, its keys are of its groups, its
// limit is a page's and its cursor is of its order. Whoever takes one relies
// on that, and checks none of it again.
type ListQuery struct {
	Filters               ListFilters
	Order                 ListOrder
	GroupBy, SubGroupBy   ListGroup
	GroupKey, SubGroupKey *string
	Relation              string
	Limit                 int
	Cursor                *ListCursor
}

// ParseListQuery reads a list's query, whose parameters the HTTP boundary
// has held to the list's own, each of its type and given once but the
// dates. It resolves me to the caller, and checks page capabilities without
// looking up any referenced ID.
func ParseListQuery(raw map[string][]string, scope ListScope, actorID uuid.UUID) (ListQuery, error) {
	q := ListQuery{Order: "-created_at", Filters: ListFilters{SubIssues: true}}
	if scope != ProjectList && scope != MemberList && scope != WorkspaceList {
		return ListQuery{}, listNotAllowed("scope")
	}
	// Stable validation order also makes requests with several bad fields
	// deterministic. Relationship checks run after all individual values.
	fields := make([]string, 0, len(raw))
	for field := range raw {
		fields = append(fields, field)
	}
	slices.Sort(fields)
	var limit *int
	for _, field := range fields {
		values := raw[field]
		if ListFilterAllowed(field, scope) {
			if err := q.Filters.parse(field, values, actorID); err != nil {
				return ListQuery{}, err
			}
			continue
		}
		value := values[0]
		switch field {
		case "order_by":
			if !ListOrderAllowed(ListOrder(value)) {
				return ListQuery{}, listNotAllowed(field)
			}
			q.Order = ListOrder(value)
		case "group_by":
			if !ListGroupAllowed(ListGroup(value), scope) {
				return ListQuery{}, listNotAllowed(field)
			}
			q.GroupBy = ListGroup(value)
		case "sub_group_by":
			if !ListSubGroupAllowed(ListGroup(value), scope) {
				return ListQuery{}, listNotAllowed(field)
			}
			q.SubGroupBy = ListGroup(value)
		case "group_key":
			q.GroupKey = &value
		case "sub_group_key":
			q.SubGroupKey = &value
		case "relation":
			if scope != MemberList || !slices.Contains(listRelations, value) {
				return ListQuery{}, listNotAllowed(field)
			}
			q.Relation = value
		case "limit":
			parsed, err := parseLimit(value)
			if err != nil {
				return ListQuery{}, err
			}
			limit = &parsed
		case "cursor": // Decode after order and group/key relationships are known.
		default:
			return ListQuery{}, listNotAllowed(field)
		}
	}
	if scope == MemberList && q.Relation == "" {
		return ListQuery{}, relationRequired()
	}
	var err error
	q.Limit, err = shared.PageSize(limit)
	if err != nil {
		return ListQuery{}, err
	}
	_, hasCursor := raw["cursor"]
	if err := q.validateGroups(hasCursor); err != nil {
		return ListQuery{}, err
	}
	canonicalizeListGroupKey(q.GroupBy, q.GroupKey)
	canonicalizeListGroupKey(q.SubGroupBy, q.SubGroupKey)
	if hasCursor {
		cursor, err := DecodeListCursor(raw["cursor"][0], q.Order)
		if err != nil {
			return ListQuery{}, err
		}
		q.Cursor = &cursor
	}
	return q, nil
}

// InGroups reports whether q asks for the first page of each group, rather
// than one page of the list, or of a group or cell it selects.
func (q ListQuery) InGroups() bool { return q.GroupBy != "" && q.GroupKey == nil }

// InLanes reports whether q's groups are each in lanes.
func (q ListQuery) InLanes() bool { return q.InGroups() && q.SubGroupBy != "" }

func (q ListQuery) validateGroups(hasCursor bool) error {
	if q.SubGroupBy != "" && (q.GroupBy == "" || q.GroupBy == q.SubGroupBy) {
		return listNotAllowed("sub_group_by")
	}
	if q.GroupKey != nil && (q.GroupBy == "" || !ListGroupKeyAllowed(q.GroupBy, *q.GroupKey)) {
		return listNotAllowed("group_key")
	}
	if q.SubGroupKey != nil && (q.GroupKey == nil || q.SubGroupBy == "" || !ListGroupKeyAllowed(q.SubGroupBy, *q.SubGroupKey)) {
		return listNotAllowed("sub_group_key")
	}
	if hasCursor && ((q.GroupBy != "" && q.GroupKey == nil) || (q.SubGroupBy != "" && q.SubGroupKey == nil)) {
		return listNotAllowed("cursor")
	}
	if q.SubGroupBy != "" && q.GroupKey != nil && q.SubGroupKey == nil {
		return listNotAllowed("sub_group_key")
	}
	return nil
}

// Group syntax and relationships have already been checked. SQL exposes UUID
// group keys as canonical text; preserve none and every non-UUID vocabulary.
func canonicalizeListGroupKey(group ListGroup, key *string) {
	if key == nil || *key == "none" {
		return
	}
	switch group {
	case "state_id", "project_id", "label_id", "assignee_id", "created_by_id", "cycle_id", "module_id":
		if id, err := uuid.Parse(*key); err == nil {
			*key = id.String()
		}
	}
}

func listNotAllowed(field string) *shared.Error {
	return shared.Invalid(shared.FieldError{Field: field, Code: shared.FieldNotAllowed, Message: "is not allowed for this list"})
}

// parseLimit reads the text of a limit. The HTTP boundary has already refused
// one that is no integer, with the same answer.
func parseLimit(value string) (int, error) {
	limit, err := strconv.Atoi(value)
	if err != nil {
		return 0, shared.Invalid(shared.FieldError{Field: "limit", Code: shared.FieldInvalidFormat, Message: "must be an integer"})
	}
	return limit, nil
}

// relationRequired refuses a member's list without its relation, which the
// HTTP boundary too has already refused, with the same answer.
func relationRequired() *shared.Error {
	return &shared.Error{Kind: shared.KindBadRequest, Code: shared.CodeBadRequest, Detail: "The request parameters do not match the API description.",
		Fields: []shared.FieldError{{Field: "relation", Code: shared.FieldRequired, Message: "is required"}}}
}
