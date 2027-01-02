package app

import (
	"context"
	"maps"
	"reflect"
	"slices"
	"strings"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/domain"
)

type planTermsFixture struct {
	*directorySample
	active, archived []ProjectTerm
	sections         []string
}

func (d *planTermsFixture) Dictionary(_ context.Context, _ uuid.UUID, kind string) ([]ProjectTerm, error) {
	d.sections = append(d.sections, kind)
	switch {
	case strings.HasPrefix(kind, "active_"):
		return d.active, nil
	case strings.HasPrefix(kind, "archived_"):
		return d.archived, nil
	default:
		return slices.Concat(d.active, d.archived), nil
	}
}

func planningWrite(t *testing.T, kind string) (Query, *detailFixture, *planTermsFixture) {
	t.Helper()
	q, host := detailSample(t)
	q.Language, q.Tool, q.Right = "en", "update_issue", "W.update"
	q.Args = object{"issue": "WEB-1", "request_key": "choice-key", "changes": object{"cycle": "Release"}}
	if kind == "module" {
		q.Args["changes"] = object{"modules_add": []any{"Release"}}
	}
	q.Catalog = domain.Released().Project(q.Projects[0].Keys, false)
	d := &planTermsFixture{directorySample: &directorySample{settings: ProjectSettings{Member: true, Cycles: true, Modules: true}},
		active:   []ProjectTerm{{ID: uuid.NewV7(), Name: "Release"}, {ID: uuid.NewV7(), Name: "RELEASE"}},
		archived: []ProjectTerm{{ID: uuid.NewV7(), Name: "release"}}}
	return q, host, d
}

func TestPlanningChoiceVisibilityPerProject(t *testing.T) {
	for _, kind := range []string{"cycle", "module"} {
		right := "R." + kind
		for _, lost := range []string{right, right + ":project", right + ":kind", "member", "feature", "archived_project"} {
			t.Run(kind+"/"+lost, func(t *testing.T) {
				q, host, d := planningWrite(t, kind)
				// The union still has every permission, but the target project does not.
				q.Projects = append(q.Projects, Project{ID: uuid.NewV7(), Identifier: "SIDE", Keys: maps.Clone(q.Projects[0].Keys)})
				delete(q.Projects[0].Keys, right+":archived")
				switch lost {
				case "member":
					d.settings.Member = false
				case "feature":
					d.settings.Cycles, d.settings.Modules = false, false
				case "archived_project":
					d.settings.Archived = true
				default:
					delete(q.Projects[0].Keys, lost)
				}
				q, _, ok := q.Bind()
				if !ok {
					t.Fatal("exact scheduling writes no longer available")
				}
				check := func() Answer {
					plan, a, err := PlanIssue(t.Context(), q, d, host, nativePreview{impact: NativeImpact{Changed: true, Stamp: "test"}})
					if err != nil || len(plan.Steps) != 0 || a.Status != "needs_input" || a.Data != nil || a.choice != nil || a.Truncated {
						t.Fatalf("unauthorized planning choice %s %s", a.Status, a.Code)
					}
					return a
				}
				ambiguous := check()
				d.active, d.archived = nil, nil
				if missing := check(); !reflect.DeepEqual(missing, ambiguous) {
					t.Fatal("revealed the number of hidden matches")
				}
				if slices.Contains(d.sections, "active_"+kind+"s") || slices.Contains(d.sections, "archived_"+kind+"s") {
					t.Fatal("asked for a forbidden plan list")
				}
			})
		}
	}
}

func TestPlanningChoiceOnlyListsReadableMatches(t *testing.T) {
	for _, kind := range []string{"cycle", "module"} {
		for _, withArchive := range []bool{false, true} {
			q, host, d := planningWrite(t, kind)
			if !withArchive {
				delete(q.Projects[0].Keys, "R."+kind+":archived")
			}
			q, _, ok := q.Bind()
			if !ok {
				t.Fatal("binding")
			}
			_, a, err := PlanIssue(t.Context(), q, d, host, nativePreview{})
			if err != nil {
				t.Fatal(err)
			}
			if err = q.OfferChoices(t.Context(), &choiceMemory{}, &a); err != nil {
				t.Fatal(err)
			}
			rows, _ := a.Data["candidates"].([]object)
			if n := len(rows); n != 2 && !withArchive || n != 3 && withArchive || a.Truncated {
				t.Fatal("wrong candidate count", kind, withArchive, n)
			}
			for _, row := range rows {
				if row["next"] == nil || row["name"] == "release" && !withArchive {
					t.Fatal("wrong candidate", kind)
				}
			}
			_, _, ambiguous, err := q.PlanTarget(t.Context(), d, kind, "rele", q.Projects[0].ID)
			candidates, _ := ambiguous.Data["candidates"].([]object)
			if err != nil || len(candidates) != len(rows) {
				t.Fatal("fuzzy plan lookup exposed different names", kind)
			}
			if slices.Contains(d.sections, "archived_"+kind+"s") != withArchive {
				t.Fatal("archive visibility ignored")
			}
		}
	}
}

func TestPlanningReviewDoesNotReuseUnfilteredIssueTerms(t *testing.T) {
	for _, kind := range []string{"cycle", "module"} {
		for _, access := range []string{"none", "active", "archived", "disabled"} {
			t.Run(kind+"/"+access, func(t *testing.T) {
				q, host, d := planningWrite(t, kind)
				right := "R." + kind
				switch access {
				case "none":
					delete(q.Projects[0].Keys, right)
				case "active":
					delete(q.Projects[0].Keys, right+":archived")
				case "disabled":
					d.settings.Cycles, d.settings.Modules = false, false
				}
				d.active = d.active[:1]
				d.archived[0].Name = "PrivateOld"
				impact := NativeImpact{Changed: true, Stamp: "ok"}
				if kind == "cycle" {
					impact.RemovedCycle = d.archived[0].ID
				} else {
					impact.RemovedModules = []uuid.UUID{d.archived[0].ID}
				}
				plan, a, err := PlanIssue(t.Context(), q, d, host, nativePreview{impact: impact})
				if err != nil || a.Status != "" || len(plan.Steps) != 1 {
					t.Fatal("exact scheduling write lost", err, a.Code)
				}
				step := plan.Steps[0]
				active, archived := access == "active" || access == "archived", access == "archived" || access == "disabled"
				if strings.Contains(step.Summary, "Release") != active || strings.Contains(step.Summary, "PrivateOld") != archived {
					t.Fatal("unexpected old or new name visibility", step.Summary)
				}
				if access == "none" && strings.Contains(step.Summary, "names not shown") {
					t.Fatal("revealed hidden counts")
				}
				keys := step.Limits[0].Keys
				if keys[right] != (active || archived) || keys[right+":archived"] != archived {
					t.Fatal("incorrect frozen authority", kind)
				}
				for _, key := range []string{right, right + ":project", right + ":kind", right + ":archived"} {
					limit := step.Limits[0]
					limit.Keys = maps.Clone(limit.Keys)
					delete(limit.Keys, key)
					if step.permitted(OperationScope{Limits: map[uuid.UUID]domain.Limit{limit.Project: limit}}) == keys[key] {
						t.Fatal("wrong permission dependency", key)
					}
				}
			})
		}
	}
}

func TestHiddenArchivedCycleCannotDecideAnAmbiguousWrite(t *testing.T) {
	q, host, d := planningWrite(t, "cycle")
	delete(q.Projects[0].Keys, "R.cycle:archived")
	d.active = d.active[:1]
	// Matching a hidden archived cycle and an active cycle is not authority
	// to choose the active one. Nor should the caller receive a hidden ref.
	plan, a, err := PlanIssue(t.Context(), q, d, host, nativePreview{impact: NativeImpact{Stamp: "test", Changed: true}})
	if err != nil || len(plan.Steps) != 0 || a.Status != "needs_input" || a.Data != nil || a.Truncated || a.choice != nil {
		t.Fatal("an ambiguous write was selected or disclosed", a.Code, err)
	}
	// Exact references still identify the selected native target. Only the
	// displayed active name contributes a read dependency.
	q.Args["changes"] = object{"cycle": q.Ref("cycle", q.Projects[0].ID, d.active[0].ID)}
	plan, a, err = PlanIssue(t.Context(), q, d, host, nativePreview{impact: NativeImpact{Stamp: "test", Changed: true}})
	if err != nil || a.Status != "" || len(plan.Steps) != 1 || plan.Steps[0].Command.Cycle != d.active[0].ID || !strings.Contains(plan.Steps[0].Summary, "Release") {
		t.Fatal("explicit selection lost", a.Code, err)
	}
}

func TestPlanningChoiceIsRejectedAfterListRightsChange(t *testing.T) {
	q, host, d := planningWrite(t, "cycle")
	initial, _, ok := q.Bind()
	if !ok {
		t.Fatal("binding")
	}
	_, a, err := PlanIssue(t.Context(), initial, d, host, nativePreview{})
	if err != nil {
		t.Fatal(err)
	}
	store := &choiceMemory{}
	if err := initial.OfferChoices(t.Context(), store, &a); err != nil {
		t.Fatal(err)
	}
	next := a.Data["candidates"].([]object)[0]["next"].(Next)
	q.Args = next.Arguments
	delete(q.Projects[0].Keys, "R.cycle:archived")
	if ok, err := q.ResolveChoice(t.Context(), store); ok || err != nil || len(store.data) == 0 {
		t.Fatal("a stale planning choice consumed input after a permission change", err)
	}
}
