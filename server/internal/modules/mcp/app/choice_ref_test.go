package app

import (
	"bytes"
	"context"
	"maps"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/domain"
)

// Compile what the client actually sees, including any root conditions
// and every single-branch projection of a mixed tool.
func TestChoiceReferenceSchema(t *testing.T) {
	c := domain.Released()
	want := []string{"B.create", "B.update", "D.add", "T.accept", "W.batch", "W.children", "W.create", "W.edit_intake", "W.submit", "W.update"}
	var seen []string
	check := func(tool domain.Tool, offer bool) {
		t.Helper()
		schema := inputSchema(tool)
		props := schemaAt(schema, "properties")
		args := object{"choice_ref": "ch_test"}
		if (props["choice_ref"] != nil) != offer || (validateCardSchema(t, schema, args) == nil) != offer {
			t.Errorf("%s: choice availability differs from projected branch %s", tool.Name, tool.Branches[0].Right)
			return
		}
		if !offer {
			return
		}
		for _, bad := range []object{
			{}, {"choice_ref": ""}, {"choice_ref": "op_invalid"},
			{"choice_ref": "ch_test", "request_key": "cannot-replace"},
			{"choice_ref": "ch_test", "action": "add"},
			{"choice_ref": "ch_test", "preview": false},
			{"choice_ref": "ch_test", "changes": object{"priority": "urgent"}, "issue": "WEB-1"},
		} {
			if validateCardSchema(t, schema, bad) == nil {
				t.Errorf("%s: choice accepted invalid or mixed input", tool.Name)
			}
		}
	}
	for _, tool := range c.Project(c.Choices(), false) {
		anyChoice := false
		for _, b := range tool.Branches {
			offer := slices.Contains(want, b.Right)
			if offer {
				anyChoice = true
				seen = append(seen, b.Right)
			}
			one := tool
			one.Branches = []domain.Branch{b}
			check(one, offer)
		}
		check(tool, anyChoice)
	}
	slices.Sort(seen)
	slices.Sort(want)
	if !slices.Equal(seen, want) {
		t.Fatal("incomplete selection branches", seen)
	}
	keys := c.Choices()
	delete(keys, "D.add:mentions")
	for _, tool := range c.Project(keys, false) {
		if tool.Name == "discuss_issue" {
			check(tool, false)
		}
	}
}

type choiceMemory struct {
	id    uuid.UUID
	data  []byte
	until time.Time
}

func (s *choiceMemory) SaveChoice(_ context.Context, id uuid.UUID, data []byte, _, until time.Time) error {
	s.id, s.data, s.until = id, data, until
	return nil
}
func (s *choiceMemory) ConsumeChoice(_ context.Context, id uuid.UUID, now time.Time) ([]byte, error) {
	if s.id != id || len(s.data) == 0 || !now.Before(s.until) {
		return nil, ErrOperationNotFound
	}
	data := s.data
	s.data = nil
	return data, nil
}

func TestChoiceReferenceBoundInput(t *testing.T) {
	ctx, q, d := sampleDirectory(t)
	c := domain.Released()
	q.Projects[0].Keys = c.Choices()
	q.Catalog = c.Project(q.Projects[0].Keys, false)
	q.Tool = "split_issue"
	q.Language = "en"
	// Larger than the existing self-contained continuation payload. A cursor
	// cannot safely carry this request and the picker must not echo it.
	secret := strings.Repeat("private body ", 2200)
	q.Args = object{"parent": "WEB-1", "new_children": []any{object{"title": "first", "description": secret}, object{"title": "second", "assignees": []any{"小林"}}}, "request_key": "private-key"}
	q.GrantExpiresAt = q.Now.Truncate(time.Second).Add(45 * time.Second)
	initial, _, ok := q.Bind()
	if !ok {
		t.Fatal("invalid original request")
	}
	host := &detailFixture{item: DetailItem{ID: uuid.NewV7(), ProjectID: q.Projects[0].ID, WorkspaceID: q.Workspace, SequenceID: 1}}
	plan, a, err := PlanIssue(ctx, initial, d, host, nativePreview{impact: NativeImpact{Changed: true, Stamp: "s"}})
	if err != nil || len(plan.Steps) != 0 || a.Status != "needs_input" || a.Data["replace_path"] != "new_children[1].assignees[0]" {
		t.Fatal("unexpected nested choice", a.Status, a.Code, err)
	}
	store := &choiceMemory{}
	if err := initial.OfferChoices(ctx, store, &a); err != nil {
		t.Fatal(err)
	}
	_, text, err := q.Render(a, 4096)
	if err != nil || strings.Contains(text, "private") || bytes.Contains(store.data, []byte("private")) || !store.until.Equal(q.GrantExpiresAt) || !strings.Contains(text, "Ask the user") {
		t.Fatal("unsafe response or incorrect grant lifetime", err)
	}
	rows := a.Data["candidates"].([]object)
	next := rows[1]["next"].(Next)
	original := q.Args
	q.Args = next.Arguments
	if b, ok := q.Match(q.Tool, q.Args); !ok || b.Right != "W.children" {
		t.Fatal("choice not accepted by the directory")
	}
	if _, _, ok := q.Bind(); ok {
		t.Fatal("choice cannot authorize a command before recovery")
	}
	for _, change := range []func(*Query){
		func(b *Query) { b.Tool = "create_issue" },
		func(b *Query) { b.Version++ },
		func(b *Query) { b.Grant = uuid.NewV7() },
		func(b *Query) { b.User = uuid.NewV7() },
		func(b *Query) { b.Workspace = uuid.NewV7() },
		func(b *Query) { b.Connection = uuid.NewV7() },
		func(b *Query) { b.Client += "x" },
		func(b *Query) { b.Resource += "x" },
		func(b *Query) { b.Epoch++ },
		func(b *Query) { b.Projects[0].Epoch++ },
		func(b *Query) { b.Projects[0].OwnOnly = true },
		func(b *Query) { delete(b.Projects[0].Keys, "W.assign") },
		func(b *Query) { b.Now = store.until },
	} {
		changed := q
		changed.Projects = slices.Clone(q.Projects)
		changed.Projects[0].Keys = maps.Clone(q.Projects[0].Keys)
		change(&changed)
		if ok, err := changed.ResolveChoice(ctx, store); ok || err != nil || len(store.data) == 0 {
			t.Fatal("changed authority consumed pending input", err)
		}
	}
	tampered := *store
	tampered.data = slices.Clone(store.data)
	tampered.data[len(tampered.data)-1] ^= 1
	if ok, err := q.ResolveChoice(ctx, &tampered); ok || err != nil {
		t.Fatal("modified ciphertext restored")
	}
	if ok, err := q.ResolveChoice(ctx, store); !ok || err != nil {
		t.Fatal("valid choice rejected", err)
	}
	if _, b, ok := q.Bind(); !ok || b.Right != "W.children" {
		t.Fatal("original branch not rebound")
	}
	want := object{"parent": "WEB-1", "new_children": []any{object{"title": "first", "description": secret}, object{"title": "second", "assignees": []any{rows[1]["ref"]}}}, "request_key": "private-key"}
	if !reflect.DeepEqual(q.Args, want) || reflect.DeepEqual(original, want) {
		t.Fatal("nested restore changed another field or mutated original input")
	}
}

func TestChoiceConditionalProjectionWithoutRequiredFields(t *testing.T) {
	tool := domain.Tool{Name: "discuss_issue", Branches: []domain.Branch{{
		Right: "D.add", Input: map[string]domain.Argument{"mentions": {Kind: "array"}},
	}}}
	s := inputSchema(tool)
	for _, args := range []object{{"choice_ref": "ch_test"}, {"mentions": []any{"me"}}} {
		if err := validateCardSchema(t, s, args); err != nil {
			t.Fatal("incomplete projection", err)
		}
	}
	if validateCardSchema(t, s, object{"mentions": []any{"me"}, "choice_ref": "ch_test"}) == nil {
		t.Fatal("mixed a selector with normal input")
	}
}

func TestChoiceChainedAmbiguityCannotExtendLifetime(t *testing.T) {
	ctx, q, d := sampleDirectory(t)
	c := domain.Released()
	q.Projects[0].Keys = c.Choices()
	q.Catalog = c.Project(q.Projects[0].Keys, false)
	q.Tool = "update_issue"
	q.Args = object{"issue": "WEB-1", "changes": object{"state": "completed", "assignees_add": []any{"小林"}, "description_append": "private"}}
	store := &choiceMemory{}
	host := &detailFixture{item: DetailItem{ID: uuid.NewV7(), ProjectID: q.Projects[0].ID, WorkspaceID: q.Workspace, SequenceID: 1}}
	first := q.Now.Add(5 * time.Minute).Truncate(time.Second)
	for _, code := range []string{"ambiguous_state", "ambiguous_person"} {
		bound, _, ok := q.Bind()
		if !ok {
			t.Fatal("selection not bound")
		}
		plan, a, err := PlanIssue(ctx, bound, d, host, nativePreview{impact: NativeImpact{Changed: true, Stamp: "s"}})
		if err != nil || len(plan.Steps) != 0 || a.Code != code {
			t.Fatal("unresolved choice advanced", a.Code, err)
		}
		if err = bound.OfferChoices(ctx, store, &a); err != nil || !store.until.Equal(first) {
			t.Fatal("choice extended original deadline", err)
		}
		rows := a.Data["candidates"].([]object)
		q.Args = rows[0]["next"].(Next).Arguments
		q.Now = q.Now.Add(2 * time.Minute)
		if ok, err := q.ResolveChoice(ctx, store); !ok || err != nil {
			t.Fatal("valid nested choice did not restore", err)
		}
	}
	changes := q.Args["changes"].(object)
	if !strings.HasPrefix(arg(changes, "state"), "ref_") || !strings.HasPrefix(names(changes["assignees_add"])[0], "ref_") || changes["description_append"] != "private" {
		t.Fatal("lost an earlier selection or original patch")
	}
}
