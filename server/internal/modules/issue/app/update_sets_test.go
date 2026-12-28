package app_test

import (
	"reflect"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

// What an update adds to a set and removes from it writes what the whole
// new set would: the same reads, checks and rows, the same activity and
// event. The work item, assigned to bob and to out, who is no member of web
// any more, labelled Bug and in Auth, loses out, Bug and Auth, none of them
// checked, and gains carol, UI and Billing; bob, added again, and what it
// never had, removed, are no part of it.
func TestAddingAndRemovingWritesWhatTheWholeSetWould(t *testing.T) {
	never := uuid.NewV7()
	type written struct {
		calls      []string
		activities int
		changes    []shared.Change
		answer     domain.Issue
	}
	write := func(p domain.IssuePatch) written {
		uc, w, _, _, events := inModules(t, nil, moduleAuth)
		id := moduleLost // the same work item for each write
		w.issues.issue.ID = id
		got, err := uc.Execute(as(alice), id, p)
		if err != nil || len(events.rows) != 1 {
			t.Fatalf("Execute(%+v) = %v, %d events; want it written, and one", p, err, len(events.rows))
		}
		return written{w.log.calls, len(w.issues.activities), events.rows[0].Changes, got}
	}
	whole := write(domain.IssuePatch{AssigneeIDs: set(bob, carol), LabelIDs: set(ui), ModuleIDs: set(moduleBilling.ID)})
	each := write(domain.IssuePatch{AddAssigneeIDs: set(carol, bob), RemoveAssigneeIDs: set(out, never), AddLabelIDs: set(ui), RemoveLabelIDs: set(never, bug),
		AddModuleIDs: set(moduleBilling.ID), RemoveModuleIDs: set(moduleAuth.ID, never)})
	if !reflect.DeepEqual(each, whole) || whole.activities != 6 {
		t.Errorf("added and removed:\n%+v\nwant what the whole sets write, six activities:\n%+v", each, whole)
	}
}

// Adding what the work item has and removing what it has not changes
// nothing: nothing is written, the clock not read, planning not asked, with
// the project's modules turned off too.
func TestAddingWhatIsThereWritesNothing(t *testing.T) {
	uc, w, id, p, events := inModules(t, nil, moduleAuth, moduleOld)
	p.modulesOff = true
	_, err := uc.Execute(as(alice), id, domain.IssuePatch{AddAssigneeIDs: set(out, bob), RemoveAssigneeIDs: set(carol), AddLabelIDs: set(bug),
		RemoveLabelIDs: set(ui), AddModuleIDs: set(moduleOld.ID), RemoveModuleIDs: set(moduleBilling.ID, moduleGone)})
	if err != nil || len(events.rows) != 0 {
		t.Errorf("Execute() = %v, events %+v; want no event", err, events.rows)
	}
	sharedtest.WantWrites(t, w.log.calls, locked(id)...)
	sharedtest.WantNone(t, w.log.calls, "Targets")
}

// What is added is checked as a whole new set is, each problem at its place
// in the field that adds it: an archived module refuses the update first;
// then, all at once, an account who may not be assigned, a label and a
// module that are not the project's, and a set left with more than a
// hundred. Nothing is written.
func TestAddingIsRefusedAtTheFieldThatAdds(t *testing.T) {
	ghost := uuid.NewV7()
	hundred := make([]app.PlanningTarget, 100)
	for i := range hundred {
		hundred[i] = app.PlanningTarget{ID: uuid.NewV7(), Name: "More"}
	}
	for _, tt := range []struct {
		name string
		p    domain.IssuePatch
		want error
	}{
		{"an archived module", domain.IssuePatch{AddModuleIDs: set(moduleOld.ID), AddLabelIDs: set(ghost)}, domain.ErrPlanningArchived},
		{"an account, a label and a module", domain.IssuePatch{AddAssigneeIDs: set(carol, gus), AddLabelIDs: set(ui, ghost),
			AddModuleIDs: set(moduleAuth.ID, moduleBilling.ID, moduleGone)},
			shared.Invalid(shared.FieldError{Field: "add_assignee_ids[1]", Code: "not_allowed", Message: "must be an active member of the project who is not its guest"},
				domain.UnknownLabel("add_label_ids", 1), domain.ModuleNotAllowed("add_module_ids", 2))},
		{"a hundred modules more", domain.IssuePatch{AddModuleIDs: set(idsOf(hundred...)...)},
			shared.Invalid(shared.FieldError{Field: "add_module_ids", Code: "too_long", Message: "must leave the work item at most 100"})},
	} {
		t.Run(tt.name, func(t *testing.T) {
			uc, w, id, p, _ := inModules(t, nil, moduleAuth)
			p.modules = append(p.modules, hundred...)
			if _, err := uc.Execute(as(alice), id, tt.p); !reflect.DeepEqual(err, tt.want) || w.issues.changed != nil {
				t.Errorf("Execute() = %+v, wrote %+v; want %+v and nothing written", err, w.issues.changed, tt.want)
			}
		})
	}
}
