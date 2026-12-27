package apitest

import (
	"encoding/json"
	"maps"
	"reflect"
	"slices"
	"testing"

	"github.com/getkin/kin-openapi/openapi3"
)

// shape is a schema that is another and little else, written out in full: a
// closed object takes no allOf (M2 design 3.11).
type shape struct {
	name, is string
	// plus and less are the properties it has beside the other's, required
	// where the other requires any, and those of the other's it has not.
	plus, less []string
	// unlike are the properties of both that are each its own.
	unlike []string
	// optional shapes require none of the properties that the other does.
	optional bool
}

// shapes are the schemas so written. The descriptions of the properties are
// each schema's own. (A webhook's work item and project are held to their
// read shapes where its deliveries are: bootstrap's webhookShapes.)
var shapes = []shape{
	{name: "IssueDetail", is: "Issue", plus: []string{"description_html", "is_subscribed", "intake"}},
	{name: "IntakeIssue", is: "Issue", plus: []string{"intake"}},
	{name: "DescriptionVersionDetail", is: "DescriptionVersion", plus: []string{"description_html"}},
	// createIssue refuses at once what a draft may hold for now, a missing
	// name too; what a draft holds is a createIssue's body all the same.
	{name: "IssueDraftPayload", is: "IssueCreate", optional: true},
	{name: "IntakeIssueCreate", is: "IssueCreate", less: []string{"state_id", "start_date", "parent_id", "cycle_id", "module_ids"}},
	{name: "IntakeIssueUpdate", is: "IssueUpdate", less: []string{"sort_order", "state_id", "start_date", "parent_id", "cycle_id", "module_ids",
		"add_module_ids", "remove_module_ids"}},
	{name: "CycleListItem", is: "Cycle", plus: []string{"total_issues", "backlog_issues", "unstarted_issues", "started_issues", "completed_issues",
		"cancelled_issues", "assignee_ids", "progress_snapshot"}},
	{name: "ModuleListItem", is: "Module", plus: []string{"total_issues", "backlog_issues", "unstarted_issues", "started_issues", "completed_issues",
		"cancelled_issues"}},
	{name: "FrozenProgress", is: "Progress", plus: []string{"frozen_at"}},
	{name: "FrozenCounts", is: "FrozenProgress", less: []string{"assignees", "labels", "burndown"}},
	{name: "CycleIssueFilters", is: "ProjectIssueFilters", less: []string{"cycle_id"}},
	{name: "ModuleIssueFilters", is: "ProjectIssueFilters", less: []string{"module_id"}},
	{name: "ViewFilters", is: "ProjectIssueFilters", plus: []string{"project_id"}},
	{name: "ApiTokenCreated", is: "ApiToken", plus: []string{"token"}},
	{name: "WebhookWithSecret", is: "Webhook", plus: []string{"secret"}},
	{name: "WebhookIssueCommentEvent", is: "WebhookIssueEvent", unlike: []string{"type", "data"}},
	{name: "WebhookCycleEvent", is: "WebhookIssueEvent", unlike: []string{"type", "data"}},
	{name: "WebhookModuleEvent", is: "WebhookIssueEvent", unlike: []string{"type", "data"}},
	{name: "WebhookProjectEvent", is: "WebhookIssueEvent", unlike: []string{"type", "data"}},
	{name: "WebhookPingEvent", is: "WebhookIssueEvent", less: []string{"changes"}, unlike: []string{"type", "data", "actor_id"}},
}

// Each of shapes is the other with what its line says and nothing else: a
// property added to one and not to the other, changed in one alone, or
// required by one alone is reported.
func TestShapesAreTheShapesTheyRepeat(t *testing.T) {
	schemas := Load(t).doc.Components.Schemas
	for _, s := range shapes {
		t.Run(s.name, func(t *testing.T) {
			if schemas[s.name] == nil || schemas[s.is] == nil {
				t.Fatalf("the contract has %s %t, %s %t; want both", s.name, schemas[s.name] != nil, s.is, schemas[s.is] != nil)
			}
			got, other := schemas[s.name].Value, schemas[s.is].Value
			want := maps.Clone(other.Properties)
			for _, name := range slices.Concat(s.less, s.unlike) {
				if want[name] == nil {
					t.Errorf("%s has no %s: take it off the line", s.is, name)
				}
				delete(want, name)
			}
			for name, p := range got.Properties {
				switch own := slices.Contains(slices.Concat(s.plus, s.unlike), name); {
				case want[name] == nil && !own:
					t.Errorf("has %s, which %s has not: give it there too, or say so in shapes", name, s.is)
				case want[name] != nil && own:
					t.Errorf("its %s is %s's too: take it off the line", name, s.is)
				case want[name] != nil && !reflect.DeepEqual(undescribed(t, p), undescribed(t, want[name])):
					t.Errorf("its %s is %v; want %s's, %v", name, undescribed(t, p), s.is, undescribed(t, want[name]))
				}
				delete(want, name)
			}
			for name := range want {
				t.Errorf("lacks %s, which %s has: give it here too, or say so in shapes", name, s.is)
			}
			for _, name := range slices.Concat(s.plus, s.unlike) {
				if got.Properties[name] == nil {
					t.Errorf("has no %s, which its line says it has", name)
				}
			}
			var required []string
			if !s.optional {
				required = slices.DeleteFunc(slices.Clone(other.Required), func(name string) bool { return slices.Contains(s.less, name) })
			}
			if len(required) > 0 {
				required = append(required, s.plus...)
			}
			if got, want := slices.Sorted(slices.Values(got.Required)), slices.Sorted(slices.Values(required)); !slices.Equal(got, want) {
				t.Errorf("requires %q; want %q", got, want)
			}
			if len(got.AllOf) > 0 || !reflect.DeepEqual(got.AdditionalProperties, other.AdditionalProperties) {
				t.Errorf("is not the closed object, written out, that %s is", s.is)
			}
		})
	}
}

// undescribed is p without its descriptions, at every level.
func undescribed(t *testing.T, p *openapi3.SchemaRef) any {
	t.Helper()
	raw, err := json.Marshal(p)
	if err != nil {
		t.Fatal(err)
	}
	var form any
	if err := json.Unmarshal(raw, &form); err != nil {
		t.Fatal(err)
	}
	var strip func(v any)
	strip = func(v any) {
		switch v := v.(type) {
		case []any:
			for _, each := range v {
				strip(each)
			}
		case map[string]any:
			// A property of that name is a schema, not a text.
			if _, text := v["description"].(string); text {
				delete(v, "description")
			}
			for _, each := range v {
				strip(each)
			}
		}
	}
	strip(form)
	return form
}

// What a work item shows of the modules beside its own (M6 P3a spec 2.3): the
// cycle it is in, or null, and its modules' ids; and of its links how many
// there are; and what is its caller's alone, whether he subscribes to it
// (M7 P1a spec 2.3).
func TestIssueShape(t *testing.T) {
	c := Load(t)
	issue, detail := c.doc.Components.Schemas["Issue"].Value, c.doc.Components.Schemas["IssueDetail"].Value
	for name, want := range map[string]any{
		"link_count": map[string]any{"type": "integer", "format": "int64", "minimum": 0.0},
		"cycle_id":   map[string]any{"type": []any{"string", "null"}, "format": "uuid"},
		"module_ids": map[string]any{"type": "array", "items": map[string]any{"type": "string", "format": "uuid"}},
	} {
		if got := undescribed(t, issue.Properties[name]); !slices.Contains(issue.Required, name) || !reflect.DeepEqual(got, want) {
			t.Errorf("Issue.%s is %v, required %v; want %v, required", name, got, slices.Contains(issue.Required, name), want)
		}
	}
	if got, want := undescribed(t, detail.Properties["is_subscribed"]), any(map[string]any{"type": "boolean"}); !reflect.DeepEqual(got, want) {
		t.Errorf("IssueDetail.is_subscribed is %v, want %v", got, want)
	}
	// Its intake row is never null in the intake's list (M7 P2b spec 2.3,
	// DP-11): the detail's IssueIntake, not oneOf it and null.
	if intake := c.doc.Components.Schemas["IntakeIssue"].Value.Properties["intake"]; intake.Ref != "#/components/schemas/IssueIntake" {
		t.Errorf("IntakeIssue.intake is %q, want an IssueIntake", intake.Ref)
	}
}
