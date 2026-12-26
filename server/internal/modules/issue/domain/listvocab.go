package domain

import (
	"slices"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// ListScope identifies the page whose list capabilities are being checked.
// The zero value and unknown scopes have no capabilities.
type ListScope uint8

const (
	ProjectList ListScope = iota + 1
	MemberList
	// WorkspaceList is a workspace's cross-project list (M7 P3a spec 2.2):
	// no cycle, module, archive or relation word, and flat only.
	WorkspaceList
)

// ListOrder is a list ordering word, with a leading minus for descending.
type ListOrder string

// ListGroup is a list grouping field.
type ListGroup string

// ListFilterAllowed reports whether field is a filter on scope. Control
// parameters and display-settings filter schemas are checked by their callers.
func ListFilterAllowed(field string, scope ListScope) bool {
	switch scope {
	case ProjectList:
		switch field {
		case "state_id", "state_group", "priority", "label_id", "assignee_id", "created_by_id", "mention_id", "subscriber_id", "cycle_id", "module_id", "start_date", "target_date", "sub_issue", "archived":
			return true
		}
	case MemberList:
		switch field {
		case "state_group", "priority", "label_id", "project_id", "start_date", "target_date", "sub_issue":
			return true
		}
	case WorkspaceList:
		switch field {
		case "project_id", "state_id", "state_group", "priority", "label_id", "assignee_id", "created_by_id", "mention_id", "subscriber_id", "start_date", "target_date", "sub_issue":
			return true
		}
	}
	return false
}

// listGroups are the fields each page groups its list by. The workspace's
// list has no group (M7 P3a spec 2.2, R2), so its group_key and
// sub_group_key are refused as keys without a group.
var listGroups = map[ListScope][]ListGroup{
	ProjectList: {"state_id", "state_group", "priority", "label_id", "assignee_id", "created_by_id", "cycle_id", "module_id", "target_date"},
	MemberList:  {"state_group", "priority", "label_id", "target_date", "project_id"},
}

// ListGroupAllowed reports whether group is available on scope.
func ListGroupAllowed(group ListGroup, scope ListScope) bool {
	return slices.Contains(listGroups[scope], group)
}

// ListSubGroupAllowed checks page capability only; the caller checks that
// a primary group is present and differs from the subgroup.
func ListSubGroupAllowed(group ListGroup, scope ListScope) bool {
	return scope == ProjectList && ListGroupAllowed(group, scope)
}

// listOrders are the implemented ordering words. Ascending words have no
// prefix; sort_order has no descending form. Orders are the same on every
// page: the cycles' and the modules' names order the member's list too (M6
// P3b spec R3).
var listOrders = []ListOrder{"sort_order", "created_at", "-created_at", "updated_at", "-updated_at", "start_date", "-start_date",
	"target_date", "-target_date", "priority", "-priority", "state_name", "-state_name", "label_name", "-label_name",
	"assignee_name", "-assignee_name", "cycle_name", "-cycle_name", "module_name", "-module_name",
	"sub_issues_count", "-sub_issues_count", "link_count", "-link_count", "attachment_count", "-attachment_count"}

// ListOrderAllowed accepts the implemented ordering words.
func ListOrderAllowed(value ListOrder) bool { return slices.Contains(listOrders, value) }

// ListFilterValueAllowed checks one CSV atom or one whole date condition.
// It neither splits CSV nor resolves me or looks up an object's existence.
// A query parser or settings adapter supplies the context for error fields.
func ListFilterValueAllowed(field, value string) bool {
	switch field {
	case "state_id", "project_id":
		return listUUIDAllowed(value)
	case "label_id", "cycle_id", "module_id":
		return value == "none" || listUUIDAllowed(value)
	case "assignee_id":
		return value == "none" || value == "me" || listUUIDAllowed(value)
	case "created_by_id", "mention_id", "subscriber_id":
		return value == "me" || listUUIDAllowed(value)
	case "priority":
		return slices.Contains(priorities, Priority(value))
	case "state_group":
		return listStateGroupAllowed(StateGroup(value))
	case "start_date", "target_date":
		_, err := ParseListDateFilter(value)
		return err == nil
	case "sub_issue", "archived":
		return value == "true" || value == "false"
	}
	return false
}

// ListGroupKeyAllowed checks a single group key's syntax. Unlike filter
// atoms, creator groups may be none, me is never a key, and dates are days.
func ListGroupKeyAllowed(group ListGroup, key string) bool {
	switch group {
	case "state_id", "project_id":
		return listUUIDAllowed(key)
	case "label_id", "assignee_id", "created_by_id", "cycle_id", "module_id":
		return key == "none" || listUUIDAllowed(key)
	case "priority":
		return slices.Contains(priorities, Priority(key))
	case "state_group":
		return listStateGroupAllowed(StateGroup(key))
	case "target_date":
		if key == "none" {
			return true
		}
		_, err := shared.ParseDate(key)
		return err == nil
	}
	return false
}

func listUUIDAllowed(value string) bool {
	_, err := uuid.Parse(value)
	return err == nil
}

func listStateGroupAllowed(group StateGroup) bool {
	switch group {
	case "backlog", "unstarted", "started", GroupCompleted, GroupCancelled:
		return true
	}
	return false
}
