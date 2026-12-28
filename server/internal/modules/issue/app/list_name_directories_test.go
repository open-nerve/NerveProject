package app_test

import (
	"errors"
	"reflect"
	"slices"
	"strings"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
)

// A list reads the states' names, which it filters by, and the names it is
// ordered by, in the list's snapshot (M6 P3b spec R2): of all of the listed
// projects, for the member's list too, keyed in Go, before the rows. The
// labels only for ±label_name; the assignees, but for one without a name,
// only for ±assignee_name; the cycles only for ±cycle_name and the modules
// only for ±module_name; none of them for any other order, whatever the list
// is grouped by. A failed read reaches no rows.
func TestListNameDirectories(t *testing.T) {
	cycle, archived, module, alpha := uuid.NewV7(), uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
	cycles := []app.PlanningName{{ID: cycle, Name: "ÄBC Sprint"}, {ID: archived, Name: "Old ZULU"}}
	modules := []app.PlanningName{{ID: module, Name: "Core"}, {ID: alpha, Name: "ALPHA"}}
	newList := func(t *testing.T, order domain.ListOrder) (*app.Listing, *listingPorts, app.ListingInput) {
		_, f, in := listingFixture(t)
		in.Query.Order = order
		f.assignees = append(f.assignees, dave) // whose account has no name
		return app.NewListing(app.ListingDeps{Answers: app.NewAnswers(f, noIssueAttachments{}, nil), Rows: f, States: f, Labels: f, Assignees: f, Profiles: f, Planning: fakeDirectory{ports: f, cycles: cycles, modules: modules}}), f, in
	}
	names := func(f *listingPorts, order domain.ListOrder) (reads []string, want app.ListDirectories) {
		switch strings.TrimPrefix(string(order), "-") {
		case "label_name":
			return []string{"labels"}, app.ListDirectories{Labels: []app.ListName{{ID: f.labels[0].ID, Key: "Äz"}}}
		case "assignee_name":
			return []string{"assignees", "profiles"}, app.ListDirectories{Assignees: []app.ListName{{ID: carol, Key: "Äb"}, {ID: bob, Key: "zed"}}}
		case "cycle_name":
			return []string{"cycles"}, app.ListDirectories{Cycles: []app.ListName{{ID: cycle, Key: "Äbc sprint"}, {ID: archived, Key: "old zulu"}}}
		case "module_name":
			return []string{"modules"}, app.ListDirectories{Modules: []app.ListName{{ID: module, Key: "core"}, {ID: alpha, Key: "alpha"}}}
		}
		return nil, app.ListDirectories{}
	}
	for _, order := range []domain.ListOrder{"label_name", "-label_name", "assignee_name", "-assignee_name", "cycle_name", "-cycle_name", "module_name", "-module_name",
		"-state_name", "sort_order", "-created_at"} {
		for _, member := range []bool{false, true} {
			t.Run(string(order)+map[bool]string{false: "/project", true: "/member"}[member], func(t *testing.T) {
				l, f, in := newList(t, order)
				if member {
					other, target := uuid.NewV7(), uuid.NewV7()
					in.TargetMemberID, in.Query.Relation = &target, "created"
					in.Projects = append(in.Projects, app.VisibleProject{ID: other})
					f.pids = []uuid.UUID{web, other}
				}
				if _, err := l.Read(f.ctx, in); err != nil {
					t.Fatal(err)
				}
				reads, want := names(f, order)
				// The names an order needs are read before the rows, and no other names.
				made := slices.DeleteFunc(slices.Clone(f.calls), func(call string) bool {
					return !slices.Contains([]string{"labels", "assignees", "profiles", "cycles", "modules", "flat"}, call)
				})
				if wantMade := append(slices.Clone(reads), "flat"); !slices.Equal(made, wantMade) {
					t.Fatalf("of the names and the rows, read %q; want %q", made, wantMade)
				}
				got := f.reads[0].Directories
				want.Projects, want.States = in.Projects, got.States
				if !reflect.DeepEqual(got, want) {
					t.Fatalf("directories %+v; want %+v", got, want)
				}
			})
		}
		_, f, _ := newList(t, order)
		reads, _ := names(f, order)
		for _, read := range reads {
			t.Run(string(order)+"/failed "+read, func(t *testing.T) {
				l, f, in := newList(t, order)
				f.fail = read
				if page, err := l.Read(f.ctx, in); !errors.Is(err, errDisk) || len(f.reads) != 0 || !reflect.DeepEqual(page, app.IssueListPage{}) {
					t.Fatalf("page %+v, %v, reads %d; want the directory's failure and no rows read", page, err, len(f.reads))
				}
			})
		}
	}
}
