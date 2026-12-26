package bootstrap

import (
	"fmt"
	"maps"
	"reflect"
	"slices"
	"testing"
	"time"
	"uuid"

	issuedomain "github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	planningdomain "github.com/open-nerve/NerveProject/server/internal/modules/planning/domain"
	projectdomain "github.com/open-nerve/NerveProject/server/internal/modules/project/domain"
	webhookdomain "github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// Every field of a change the producers' exported code can give an updated event has a rule in the webhooks' table:
// the event, built as its producer builds it, maps through domain.Externals without an error (M8 P2c spec §2.5, §2.8;
// the controller's ruling on T5 and T8). Since T8 the subscriber that enqueues the deliveries maps every publication
// through the app's publisher and its error fails the write, so a field without a rule would fail every write that
// gives it; this guard lets that error come only from a field added since, which is given its rule (and its review:
// a name the owner may not read, M8 P2a spec §2.2 rule 3) before it is delivered. It covers, each field of the entity
// alone set to a value other than its zero (nonZero, recursive: a Changed's both sides, a pointer's target):
//   - project.updated: projectdomain.ProjectChanges of each field of a Project;
//   - planning.cycle_updated and planning.module_updated: planningdomain.CycleChanges and ModuleChanges of each field
//     of a Cycle (each of its dates alone) and a Module;
//   - issue.updated: issuedomain.UpdateActivity of each field of an Update, each row as the issue module makes it a
//     change (activityChange); TriageActivity of each two intake statuses; ParentActivity; CycleMoved.
//
// It does not cover what unexported code gives: issue.updated's sort_order and mention (issue/app/issue_events.go's
// updatedChanges and mentionChanges); the comments', the relations' and the links' events (issue/app's commentEvent,
// relationEvent and linkEvent); the attachments' (asset/app/attachment_publication.go). Their guard is every write
// through the app's publisher in the composition tests, which maps its publication since T8, T12's covering the 23
// external types.
func TestWebhookRulesCoverEveryFieldOfTheExportedProducers(t *testing.T) {
	t.Parallel()
	statuses := []issuedomain.IntakeStatus{issuedomain.IntakePending, issuedomain.IntakeSnoozed, issuedomain.IntakeAccepted,
		issuedomain.IntakeDeclined, issuedomain.IntakeDuplicate}
	triages := map[string][]shared.Change{}
	for _, from := range statuses {
		for _, to := range statuses {
			triages[fmt.Sprintf("%s to %s", from, to)] = []shared.Change{activityChange(issuedomain.TriageActivity(from, to))}
		}
	}
	ref := func(t *testing.T) *issuedomain.Ref {
		return nonZero(t, reflect.TypeFor[*issuedomain.Ref]()).Interface().(*issuedomain.Ref)
	}
	parents := map[string][]shared.Change{
		"none to none":   {activityChange(issuedomain.ParentActivity(issuedomain.Changed[*issuedomain.Ref]{}))},
		"none to one":    {activityChange(issuedomain.ParentActivity(issuedomain.Changed[*issuedomain.Ref]{New: ref(t)}))},
		"one to none":    {activityChange(issuedomain.ParentActivity(issuedomain.Changed[*issuedomain.Ref]{Old: ref(t)}))},
		"one to another": {activityChange(issuedomain.ParentActivity(issuedomain.Changed[*issuedomain.Ref]{Old: ref(t), New: ref(t)}))},
	}
	named := nonZero(t, reflect.TypeFor[issuedomain.Named]()).Interface().(issuedomain.Named)
	producers := []struct {
		name, typ, kind string
		// changes are each event's changes, by what gave them.
		changes map[string][]shared.Change
	}{
		{"project", projectdomain.EventUpdated, "project", eachFieldAlone(t, projectdomain.ProjectChanges)},
		{"cycle", planningdomain.EventCycleUpdated, "cycle", eachFieldAlone(t, planningdomain.CycleChanges)},
		{"module", planningdomain.EventModuleUpdated, "module", eachFieldAlone(t, planningdomain.ModuleChanges)},
		{"work item's update", issuedomain.EventIssueUpdated, "issue", eachFieldAlone(t, func(_, u issuedomain.Update) []shared.Change {
			var changes []shared.Change
			for _, a := range issuedomain.UpdateActivity(u) {
				changes = append(changes, activityChange(a))
			}
			return changes
		})},
		{"work item's triage", issuedomain.EventIssueUpdated, "issue", triages},
		{"work item's parent", issuedomain.EventIssueUpdated, "issue", parents},
		{"work item's cycle transfer", issuedomain.EventIssueUpdated, "issue",
			map[string][]shared.Change{"one to another": {activityChange(issuedomain.CycleMoved(named, named))}}},
	}
	workspace, project, actor := uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
	for _, p := range producers {
		t.Run(p.name, func(t *testing.T) {
			fields := map[string]bool{}
			for _, from := range slices.Sorted(maps.Keys(p.changes)) {
				changes := p.changes[from]
				if len(changes) == 0 {
					continue
				}
				e := shared.Event{ID: uuid.NewV7(), Type: p.typ, OccurredAt: time.Unix(1, 0).UTC(), WorkspaceID: workspace, ProjectID: project,
					ActorID: &actor, Entity: shared.EntityRef{Kind: p.kind, ID: uuid.NewV7()}, Changes: changes}
				if _, err := webhookdomain.Externals([]shared.Event{e}, uuid.NewV7); err != nil {
					t.Errorf("%s of %s: %v", p.typ, from, err)
				}
				for _, c := range changes {
					fields[c.Field] = true
				}
			}
			if len(fields) == 0 {
				t.Fatalf("no change of a %s: nothing guarded", p.name)
			}
			t.Logf("%d fields: %q", len(fields), slices.Sorted(maps.Keys(fields)))
		})
	}
}

// activityChange is the change a row of a work item's activity is in its event, as the issue module writes it
// (issue/app/issue_events.go's activityChange, unexported): its field, its old and new values and ids.
func activityChange(a issuedomain.Activity) shared.Change {
	return shared.Change{Field: *a.Field, Old: a.OldValue, New: a.NewValue, OldID: a.OldIdentifier, NewID: a.NewIdentifier}
}

// eachFieldAlone is what produce gives of a zero T and a T whose one field alone is set to a value other than its
// zero (nonZero), by the field's name; a struct field of T's own package is its fields, each alone (M8 P2a's
// changes_fields_test.go, coversEvery).
func eachFieldAlone[T, C any](t *testing.T, produce func(before, after T) []C) map[string][]C {
	t.Helper()
	typ := reflect.TypeFor[T]()
	out := map[string][]C{}
	for i := range typ.NumField() {
		paths := [][]int{{i}}
		if f := typ.Field(i).Type; f.Kind() == reflect.Struct && f.PkgPath() == typ.PkgPath() {
			paths = nil
			for j := range f.NumField() {
				paths = append(paths, []int{i, j})
			}
		}
		for _, path := range paths {
			var before, after T
			name, field := typ.Field(i).Name, typ.FieldByIndex(path)
			if len(path) > 1 {
				name += "." + field.Name
			}
			reflect.ValueOf(&after).Elem().FieldByIndex(path).Set(nonZero(t, field.Type))
			out[name] = produce(before, after)
		}
	}
	return out
}

// nonZero is a value of typ other than its zero, all the way down (M8 P2a's differing, made recursive): a pointer to
// such a value, a slice of one such element, an array whose first element is one, a struct whose fields each are, the
// time a second after the Unix epoch, the day 1970-01-01, "x", true or 1. A Changed's both sides are set, so an update
// of a cycle reads its names (issuedomain's cycleActivity).
func nonZero(t *testing.T, typ reflect.Type) reflect.Value {
	t.Helper()
	v := reflect.New(typ).Elem()
	switch kind := typ.Kind(); {
	case typ == reflect.TypeFor[time.Time]():
		v.Set(reflect.ValueOf(time.Unix(1, 0)))
	case typ == reflect.TypeFor[shared.Date]():
		v.Set(reflect.ValueOf(shared.DateOf(time.Unix(1, 0).UTC())))
	case kind == reflect.Pointer:
		p := reflect.New(typ.Elem())
		p.Elem().Set(nonZero(t, typ.Elem()))
		v.Set(p)
	case kind == reflect.Slice:
		s := reflect.MakeSlice(typ, 1, 1)
		s.Index(0).Set(nonZero(t, typ.Elem()))
		v.Set(s)
	case kind == reflect.Array:
		v.Index(0).Set(nonZero(t, typ.Elem()))
	case kind == reflect.Struct:
		for i := range typ.NumField() {
			if !typ.Field(i).IsExported() {
				t.Fatalf("no value of %s other than its zero: its field %s is unexported", typ, typ.Field(i).Name)
			}
			v.Field(i).Set(nonZero(t, typ.Field(i).Type))
		}
	case kind == reflect.String:
		v.SetString("x")
	case kind == reflect.Bool:
		v.SetBool(true)
	case v.CanInt():
		v.SetInt(1)
	case v.CanUint():
		v.SetUint(1)
	case v.CanFloat():
		v.SetFloat(1)
	default:
		t.Fatalf("no value of %s other than its zero", typ)
	}
	return v
}
