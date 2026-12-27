package bootstrap

import (
	"encoding/json"
	"fmt"
	"net/http"
	"reflect"
	"slices"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// issueSets are three sets of a work item, by the word their fields are
// named after, each with two ids that Web's work items take.
func (w issueWorld) issueSets(t *testing.T) map[string][2]uuid.UUID {
	t.Helper()
	w.turnModulesOn(t, w.web)
	w.makeMember(t, "walt", w.web, shared.RoleMember)
	var ui struct {
		ID uuid.UUID `json:"id"`
	}
	decodeAnswer(t, w.send(t, "alice", http.MethodPost, "/api/v0/projects/"+w.web.String()+"/labels", `{"name":"UI"}`, http.StatusCreated), &ui)
	return map[string][2]uuid.UUID{
		"label":    {w.bug, ui.ID},
		"assignee": {w.ids["bob"], w.ids["walt"]},
		"module":   {w.newModule(t, `{"name":"Auth"}`), w.newModule(t, `{"name":"Billing"}`)},
	}
}

// setOf is the work item's set that answer, a work item's, shows, by the
// word its field is named after.
func setOf(t *testing.T, answer, word string) []uuid.UUID {
	t.Helper()
	var sets map[string]json.RawMessage
	decodeAnswer(t, answer, &sets)
	var ids []uuid.UUID
	if err := json.Unmarshal(sets[word+"_ids"], &ids); err != nil {
		t.Fatalf("%s_ids of %s: %v", word, answer, err)
	}
	return ids
}

// Two changes at once that each add one to a set of a work item both last:
// alice's, which holds Web's row, adds the first, and bob's, sent while it
// does, the second, to the set as she left it, not as it was when he sent
// it. So do two that each take one away. A whole new set in his place would
// have taken hers off again.
func TestTwoChangesAtOnceOfASetBothLast(t *testing.T) {
	t.Parallel()
	w := newIssueWorld(t)
	sets := w.issueSets(t)
	aWorkItem(t, w)
	for word, two := range sets {
		change := func(name, verb string, id uuid.UUID) racingWrite {
			return changesIssue(name, func(*testing.T, issueWorld) string { return `{"` + verb + "_" + word + `_ids":` + idArray(id) + `}` })
		}
		for _, tt := range []struct {
			verb string
			want []uuid.UUID
		}{{"add", two[:]}, {"remove", nil}} {
			var hers, his exchange
			w.serialize(t, change("alice", tt.verb, two[0]), change("bob", tt.verb, two[1]), &hers, &his)
			w.answered(t, hers, http.StatusOK)
			got := setOf(t, w.answered(t, his, http.StatusOK), word)
			if want := slices.SortedFunc(slices.Values(tt.want), uuid.UUID.Compare); !slices.Equal(got, want) {
				t.Errorf("alice and bob each %s one of %v at once: the work item's %ss are %v, want %v", tt.verb, two, word, got, want)
			}
		}
	}
}

// Through the app, what is added to a work item's sets and removed from
// them writes what the whole new sets would (updateEffects): the activity,
// the subscribers and the event the notifications and the webhooks are made
// from. Doing it again, all of it there or gone already, writes nothing. An
// intake's work item takes the assignees and the labels the same way.
func TestAddingToSetsWritesWhatWholeSetsWould(t *testing.T) {
	t.Parallel()
	w := newIssueWorld(t)
	sets := w.issueSets(t)
	first := fmt.Sprintf(`"assignee_ids":%s,"label_ids":%s`, idArray(sets["assignee"][0]), idArray(sets["label"][0]))
	second := fmt.Sprintf(`"assignee_ids":%s,"label_ids":%s`, idArray(sets["assignee"][1]), idArray(sets["label"][1]))
	each := fmt.Sprintf(`"add_assignee_ids":%s,"remove_assignee_ids":%s,"add_label_ids":%s,"remove_label_ids":%s`,
		idArray(sets["assignee"][1]), idArray(sets["assignee"][0]), idArray(sets["label"][1]), idArray(sets["label"][0]))
	modules := sets["module"]
	item := func() uuid.UUID {
		return w.newWorkItemIn(t, w.web, `{"name":"Fix",`+first+`,"module_ids":`+idArray(modules[0])+`}`)
	}
	w.intakeOn(t)
	submitted := func() uuid.UUID {
		var created struct {
			ID uuid.UUID `json:"id"`
		}
		decodeAnswer(t, w.send(t, "alice", http.MethodPost, "/api/v0/projects/"+w.web.String()+"/intake-issues", `{"name":"Fix",`+first+`}`,
			http.StatusCreated), &created)
		return created.ID
	}
	for _, tt := range []struct {
		name        string
		make        func() uuid.UUID
		path        func(uuid.UUID) string
		whole, each string
	}{
		{"a work item", item, func(id uuid.UUID) string { return "/api/v0/issues/" + id.String() },
			`{` + second + `,"module_ids":` + idArray(modules[1]) + `}`,
			`{` + each + `,"add_module_ids":` + idArray(modules[1]) + `,"remove_module_ids":` + idArray(modules[0]) + `}`},
		{"an intake's", submitted, intakeItemPath, `{` + second + `}`, `{` + each + `}`},
	} {
		whole, piecemeal := tt.make(), tt.make()
		w.send(t, "alice", http.MethodPatch, tt.path(whole), tt.whole, http.StatusOK)
		answer := w.send(t, "alice", http.MethodPatch, tt.path(piecemeal), tt.each, http.StatusOK)
		want, got := w.effectsOf(t, whole), w.effectsOf(t, piecemeal)
		if !reflect.DeepEqual(got, want) || len(got.activity) < 4 {
			t.Errorf("%s: added and removed, %s writes\n%+v\nwant what the whole sets write\n%+v", tt.name, tt.each, got, want)
		}
		stamps := w.workItemStamps(t, piecemeal)
		if again := w.send(t, "alice", http.MethodPatch, tt.path(piecemeal), tt.each, http.StatusOK); again != answer {
			t.Errorf("%s: added and removed again answers %s, want %s", tt.name, again, answer)
		}
		if after := w.workItemStamps(t, piecemeal); !slices.Equal(after, stamps) {
			t.Errorf("%s: added and removed again writes\n%q\nwas\n%q", tt.name, after, stamps)
		}
	}
}

// What is added must be of use now, as in a whole new set, refused at its
// place in the field that adds it: an account who has left the project,
// another project's label, an archived module. What is removed need not:
// walt, who has left, and the archived module come off.
func TestOnlyWhatIsAddedMustBeOfUse(t *testing.T) {
	t.Parallel()
	w := newIssueWorld(t)
	sets := w.issueSets(t)
	walt, shelved := w.ids["walt"], w.newModule(t, `{"name":"Shelved","status":"completed"}`)
	item := w.newWorkItemIn(t, w.web, fmt.Sprintf(`{"name":"Fix","assignee_ids":%s,"module_ids":%s}`, idArray(walt), idArray(shelved)))
	other := w.newWorkItemIn(t, w.web, `{"name":"Other"}`)
	ops := createdProject(t, w.contract, w.base, w.tokens["alice"], "acme", "Ops", "OPS")
	var theirs struct {
		ID uuid.UUID `json:"id"`
	}
	decodeAnswer(t, w.send(t, "alice", http.MethodPost, "/api/v0/projects/"+ops.String()+"/labels", `{"name":"Theirs"}`, http.StatusCreated), &theirs)
	w.send(t, "alice", http.MethodPost, "/api/v0/modules/"+shelved.String()+"/archive", "", http.StatusOK)
	membership := queryIDs(t, w.pool, "SELECT id FROM project_members WHERE project_id = $1 AND member_id = $2", w.web, walt)[0]
	w.send(t, "alice", http.MethodDelete, "/api/v0/project-members/"+membership.String(), "", http.StatusNoContent)

	path := "/api/v0/issues/" + other.String()
	for _, tt := range []struct {
		body   string
		status int
		want   string
	}{
		{`{"add_module_ids":` + idArray(shelved) + `}`, http.StatusConflict, "planning.archived"},
		{fmt.Sprintf(`{"add_assignee_ids":%s,"add_label_ids":%s,"add_module_ids":%s}`, idArray(w.ids["bob"], walt), idArray(theirs.ID, w.bug),
			idArray(sets["module"][0], uuid.NewV7())), http.StatusUnprocessableEntity,
			"validation_failed add_assignee_ids[1] not_allowed; add_label_ids[0] not_allowed; add_module_ids[1] not_allowed"},
		{fmt.Sprintf(`{"label_ids":[],"add_label_ids":%s}`, idArray(w.bug)), http.StatusUnprocessableEntity, "validation_failed add_label_ids not_allowed"},
		{fmt.Sprintf(`{"add_label_ids":%[1]s,"remove_label_ids":%[1]s}`, idArray(w.bug)), http.StatusUnprocessableEntity,
			"validation_failed remove_label_ids[0] duplicate"},
	} {
		w.refusedJoin(t, "bob", http.MethodPatch, path, tt.body, tt.status, tt.want)
	}

	answer := w.send(t, "bob", http.MethodPatch, "/api/v0/issues/"+item.String(),
		fmt.Sprintf(`{"remove_assignee_ids":%s,"remove_module_ids":%s}`, idArray(walt), idArray(shelved)), http.StatusOK)
	for _, word := range []string{"assignee", "module"} {
		if left := setOf(t, answer, word); len(left) != 0 {
			t.Errorf("with walt and Shelved removed the work item's %ss are %v, want none", word, left)
		}
	}
}
