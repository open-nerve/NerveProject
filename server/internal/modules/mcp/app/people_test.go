package app

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"strings"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

type directorySample struct {
	settings  ProjectSettings
	members   []PersonMember
	profiles  map[uuid.UUID]PersonProfile
	terms     []ProjectTerm
	requested []uuid.UUID
	reads     int
}

func (d *directorySample) Settings(context.Context, uuid.UUID) (ProjectSettings, error) {
	d.reads++
	return d.settings, nil
}
func (d *directorySample) Dictionary(context.Context, uuid.UUID, string) ([]ProjectTerm, error) {
	d.reads++
	return d.terms, nil
}
func (d *directorySample) Members(_ context.Context, _ uuid.UUID, _ string) ([]PersonMember, error) {
	d.reads++
	return d.members, nil
}
func (d *directorySample) Names(_ context.Context, ids []uuid.UUID) (map[uuid.UUID]PersonProfile, error) {
	d.requested = slices.Clone(ids)
	return d.profiles, nil
}

func sampleDirectory(t *testing.T) (context.Context, Query, *directorySample) {
	t.Helper()
	q := querySample(t)
	for _, right := range []string{"R.assign", "R.mention", "R.member", "R.member:project", "R.member:purpose", "R.member:query", "R.project", "R.states", "R.labels", "R.features", "R.states:cursor", "R.labels:cursor"} {
		q.Projects[0].Keys[right] = true
	}
	q.Tool, q.Right = "find_people", "R.assign"
	q.Args = map[string]any{"purpose": "assign", "project": "WEB", "query": "小林"}
	a, b := uuid.NewV7(), uuid.NewV7()
	d := &directorySample{
		settings: ProjectSettings{Name: "Website", Identifier: "WEB", Timezone: "Asia/Shanghai", Lead: a, DefaultAssignee: b, Member: true, Cycles: true},
		members: []PersonMember{
			{Account: a, ID: uuid.NewV7(), Role: shared.RoleAdmin, Assignable: true},
			{Account: b, ID: uuid.NewV7(), Role: shared.RoleMember, Assignable: true},
			{Account: q.User, ID: uuid.NewV7(), Role: shared.RoleGuest},
		},
		profiles: map[uuid.UUID]PersonProfile{
			a: {Display: "小林", Full: "林晓"}, b: {Display: "小林", Full: "林雨"},
			q.User: {Display: "小林访客", Full: "hidden@example.test"}, uuid.NewV7(): {Display: "小林外部"},
		},
		terms: []ProjectTerm{
			{ID: uuid.NewV7(), Name: "Todo", Group: "unstarted", Default: true},
			{ID: uuid.NewV7(), Name: "Done", Group: "completed"},
			{ID: uuid.NewV7(), Name: "Shipped", Group: "completed"},
		},
	}
	return shared.WithActor(t.Context(), shared.Actor{UserID: q.User, GrantID: q.Grant}), q, d
}

func readDirectory(t *testing.T, ctx context.Context, q Query, d *directorySample) Answer {
	t.Helper()
	v, err := People(ctx, q, d)
	if err != nil {
		t.Fatal(err)
	}
	raw, err := json.Marshal(v)
	if err != nil {
		t.Fatal(err)
	}
	for _, bad := range []string{q.User.String(), q.Projects[0].ID.String(), "@", "外部"} {
		if strings.Contains(string(raw), bad) {
			t.Fatalf("unexpected identifier in projection: %s", bad)
		}
	}
	return v
}

func TestPeopleEligibleBeforeProfilesAndRefs(t *testing.T) {
	ctx, q, d := sampleDirectory(t)
	a := readDirectory(t, ctx, q, d)
	if a.Code != "ambiguous_person" || a.Status != "needs_input" || a.Next != nil || a.Truncated || !slices.Equal(d.requested, []uuid.UUID{d.members[0].Account, d.members[1].Account}) {
		t.Fatalf("ambiguous or overread: %+v", a)
	}
	if !strings.Contains(a.Summary, "林雨") || !strings.Contains(a.Summary, "林晓") || strings.Contains(a.Summary, "访客") {
		t.Fatalf("text cannot disambiguate: %s", a.Summary)
	}
	choices := a.Data["candidates"].([]map[string]any)
	if len(choices) != 2 {
		t.Fatal(choices)
	}
	expectedIDs := slices.Clone(d.requested)
	for _, c := range choices {
		ref := c["ref"].(string)
		parent, id, ok := q.Resolve("assign", ref)
		if !ok || parent != q.Projects[0].ID || !slices.Contains(expectedIDs, id) {
			t.Fatal("bad account ref")
		}
		if _, _, ok := q.Resolve("mention", ref); ok {
			t.Fatal("cross-purpose reference")
		}
		next := c["next"].(Next)
		if next.Tool != q.Tool || next.Arguments["query"] != ref {
			t.Fatal("not a runnable choice")
		}
		q.Args = next.Arguments
		if a = readDirectory(t, ctx, q, d); a.Status != "ok" || !slices.Equal(d.requested, []uuid.UUID{id}) {
			t.Fatal("failed to select single candidate")
		}
	}
	q.Args["query"] = "me"
	d.requested = nil
	if a = readDirectory(t, ctx, q, d); a.Code != "not_found" || len(d.requested) > 0 {
		t.Fatal("self assigned as guest")
	}
	q.Right, q.Args["purpose"] = "R.mention", "mention"
	if a = readDirectory(t, ctx, q, d); a.Status != "ok" || !strings.Contains(a.Summary, "访客") || !slices.Equal(d.requested, []uuid.UUID{q.User}) {
		t.Fatal("mention excludes guest or reads other profiles")
	}
	q.Right, q.Args["purpose"] = "R.member", "existing_member"
	ref := readDirectory(t, ctx, q, d).Data["candidates"].([]map[string]any)[0]["ref"].(string)
	if _, id, ok := q.Resolve("existing_member", ref); !ok || id != d.members[2].ID {
		t.Fatal("returned an account instead of the membership")
	}
}

func TestPeopleCapAndDenyUnknownPurposesBeforeReading(t *testing.T) {
	ctx, q, d := sampleDirectory(t)
	for i := 0; i < 7; i++ {
		id := uuid.NewV7()
		d.members = append(d.members, PersonMember{Account: id, ID: uuid.NewV7(), Role: shared.RoleMember, Assignable: true})
		d.profiles[id] = PersonProfile{Display: "小林"}
	}
	a := readDirectory(t, ctx, q, d)
	if !a.Truncated || a.Data["total"] != 9 || len(a.Data["candidates"].([]map[string]any)) != 5 {
		t.Fatal(a)
	}
	d.reads = 0
	for _, purpose := range []string{"project_lead", "add_to_project", "mention"} {
		q.Args["purpose"] = purpose
		if a = readDirectory(t, ctx, q, d); a.Status == "ok" || d.reads != 0 {
			t.Fatal("read unauthorized branch")
		}
	}
	q.Args["purpose"] = "assign"
	q.Args["project"] = "OTHER"
	if a = readDirectory(t, ctx, q, d); a.Code != "not_found" || d.reads != 0 {
		t.Fatal("outside grant")
	}
}

func TestPeopleSettingsAndDistinctDictionary(t *testing.T) {
	ctx, q, d := sampleDirectory(t)
	q.Tool, q.Right = "get_project", "R.project"
	q.Args = map[string]any{"project": "web"}
	a := readDirectory(t, ctx, q, d)
	if a.Data["lead"] != "小林 · 林晓" || a.Data["default_assignee"] != "小林 · 林雨" {
		t.Fatal(a)
	}
	d.settings.Member = false
	d.requested = nil
	a = readDirectory(t, ctx, q, d)
	if a.Data["lead"] != nil || a.Data["default_assignee"] != nil || a.Data["archive_in_months"] != nil || len(d.requested) > 0 {
		t.Fatal("overview leaked members or internal settings")
	}
	q.Right, q.Args["include"] = "R.states", "states"
	a = readDirectory(t, ctx, q, d)
	if !strings.Contains(a.Summary, "Done") || !strings.Contains(a.Summary, "Shipped") || !strings.Contains(a.Summary, "默认") || a.Next != nil {
		t.Fatal(a)
	}
	states := a.Data["states"].([]map[string]any)
	if len(states) != 3 || states[0]["default"] != true || states[2]["group"] != "completed" {
		t.Fatal(states)
	}
	q.Right, q.Args["include"] = "R.labels", "labels"
	d.terms = nil
	for i := range 21 {
		d.terms = append(d.terms, ProjectTerm{ID: uuid.NewV7(), Name: fmt.Sprintf("label %d", i)})
	}
	a = readDirectory(t, ctx, q, d)
	if !a.Truncated || a.Next == nil {
		t.Fatal("no continuation")
	}
	next := a.Next.Arguments
	q.Args = next
	b := readDirectory(t, ctx, q, d)
	if b.Data["labels"].([]map[string]any)[0]["name"] != fmt.Sprintf("label %d", len(a.Data["labels"].([]map[string]any))) {
		t.Fatal("dropped label")
	}
	q.Right, q.Args["include"] = "R.states", "states"
	if a = readDirectory(t, ctx, q, d); a.Status == "ok" {
		t.Fatal("cross-section replay")
	}
}

func TestPeopleLongNamesFitAndResolveWithoutGuessing(t *testing.T) {
	ctx, q, d := sampleDirectory(t)
	for range 6 {
		id := uuid.NewV7()
		d.members = append(d.members, PersonMember{Account: id, ID: uuid.NewV7(), Role: shared.RoleMember, Assignable: true})
		d.profiles[id] = PersonProfile{Display: "小林" + strings.Repeat("界", 180), Full: strings.Repeat("林", 120)}
	}
	a := readDirectory(t, ctx, q, d)
	if _, _, err := q.Render(a, 4096); err != nil || a.Next != nil || !a.Truncated {
		t.Fatal("long names exceeded the ordinary answer budget")
	}
}

func TestPeopleEscapedTermBudget(t *testing.T) {
	ctx, q, d := sampleDirectory(t)
	q.Tool, q.Right = "get_project", "R.labels"
	q.Args = map[string]any{"project": "WEB", "include": "labels"}
	long := strings.Repeat("&", 255)
	parent := uuid.NewV7()
	d.terms = []ProjectTerm{{ID: uuid.NewV7(), Parent: parent, Name: long}, {ID: parent, Name: strings.Repeat("<", 255)}}
	a := readDirectory(t, ctx, q, d)
	if _, _, err := q.Render(a, 4096); err != nil || a.Next == nil || !a.Truncated {
		t.Fatal("one escaped dictionary row lost its continuation")
	}
	if a.Data["labels"].([]map[string]any)[0]["name"] != long {
		t.Fatal("the exact name is needed to distinguish terms")
	}
}
