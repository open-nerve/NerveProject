package domain

import (
	"cmp"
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

// listRelations are what a member's list lists of him: the work items he is
// assigned, created or subscribes to.
var listRelations = []string{"assigned", "created", "subscribed"}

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

// listStateGroups are the groups of states a list knows, in their order: all
// but the intake's.
var listStateGroups = []StateGroup{"backlog", "unstarted", "started", GroupCompleted, GroupCancelled}

func listStateGroupAllowed(group StateGroup) bool { return slices.Contains(listStateGroups, group) }

// CompareListGroupKeys orders two keys of group as list_issues.sql orders its
// groups and lanes: priorities from the most urgent, states' groups as work
// goes through them, any other key by its text, and none last.
func CompareListGroupKeys(group ListGroup, a, b string) int {
	switch {
	case a == b:
		return 0
	case a == "none":
		return 1
	case b == "none":
		return -1
	}
	switch group {
	case "priority":
		return cmp.Compare(slices.Index(priorities, Priority(a)), slices.Index(priorities, Priority(b)))
	case "state_group":
		return cmp.Compare(slices.Index(listStateGroups, StateGroup(a)), slices.Index(listStateGroups, StateGroup(b)))
	}
	return cmp.Compare(a, b)
}
