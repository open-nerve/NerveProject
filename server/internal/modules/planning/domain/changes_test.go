package domain_test

import (
	"fmt"
	"reflect"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/planning/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// changesText is changes as "field old→new", a value or an id its text, none <nil>, to read a failure by.
func changesText(changes []shared.Change) string {
	text := func(v any) string {
		switch v := v.(type) {
		case *string:
			if v != nil {
				return fmt.Sprintf("%q", *v)
			}
		case *uuid.UUID:
			if v != nil {
				return v.String()
			}
		}
		return "<nil>"
	}
	var parts []string
	for _, c := range changes {
		parts = append(parts, fmt.Sprintf("%s %s→%s id %s→%s", c.Field, text(c.Old), text(c.New), text(c.OldID), text(c.NewID)))
	}
	return "[" + strings.Join(parts, "; ") + "]"
}

// A cycle's change is one change for each field it changes, by its key in the cycle's read shape and in that order —
// name, description, start_date, end_date, sort_order — with its values as stored: a day as YYYY-MM-DD, nil for none;
// a description as it is, empty too; a sort order as the shortest decimal that reads back as it. A change of nothing
// is none, and a cycle's other columns are no field of a change (M8 P2a spec 2.2, 2.5, R5).
func TestCycleChanges(t *testing.T) {
	before := domain.Cycle{ID: uuid.NewV7(), Name: "Sprint", Dates: domain.Dates{Start: day(t, "2026-11-02"), End: day(t, "2026-11-13")}, SortOrder: 65535}
	at := time.Date(2026, 11, 7, 12, 0, 0, 0, time.UTC)
	for _, tt := range []struct {
		name   string
		change func(c *domain.Cycle)
		want   []shared.Change
	}{
		{"nothing", func(*domain.Cycle) {}, nil},
		{"its name", func(c *domain.Cycle) { c.Name = "Sprint 2" }, []shared.Change{{Field: "name", Old: ptr("Sprint"), New: ptr("Sprint 2")}}},
		{"its description", func(c *domain.Cycle) { c.Description = "Ship it" }, []shared.Change{{Field: "description", Old: ptr(""), New: ptr("Ship it")}}},
		{"its end", func(c *domain.Cycle) { c.Dates.End = day(t, "2026-11-20") },
			[]shared.Change{{Field: "end_date", Old: ptr("2026-11-13"), New: ptr("2026-11-20")}}},
		{"its dates cleared", func(c *domain.Cycle) { c.Dates = domain.Dates{} },
			[]shared.Change{{Field: "start_date", Old: ptr("2026-11-02")}, {Field: "end_date", Old: ptr("2026-11-13")}}},
		{"its sort order", func(c *domain.Cycle) { c.SortOrder = 1.0000000000000002 },
			[]shared.Change{{Field: "sort_order", Old: ptr("65535"), New: ptr("1.0000000000000002")}}},
		{"all of them", func(c *domain.Cycle) {
			c.SortOrder, c.Dates, c.Description, c.Name = -2.5, domain.Dates{Start: day(t, "2026-11-01"), End: day(t, "2026-11-30")}, "x", "y"
		}, []shared.Change{{Field: "name", Old: ptr("Sprint"), New: ptr("y")}, {Field: "description", Old: ptr(""), New: ptr("x")},
			{Field: "start_date", Old: ptr("2026-11-02"), New: ptr("2026-11-01")}, {Field: "end_date", Old: ptr("2026-11-13"), New: ptr("2026-11-30")},
			{Field: "sort_order", Old: ptr("65535"), New: ptr("-2.5")}}},
		{"no field of a change", func(c *domain.Cycle) { c.ArchivedAt, c.UpdatedAt, c.UpdatedByID, c.OwnedByID = &at, at, &c.ID, &c.ID }, nil},
	} {
		t.Run(tt.name, func(t *testing.T) {
			after := before
			tt.change(&after)
			if got := domain.CycleChanges(before, after); !reflect.DeepEqual(got, tt.want) {
				t.Errorf("%s\nwant %s", changesText(got), changesText(tt.want))
			}
		})
	}
	if got := domain.CycleChanges(domain.Cycle{}, domain.Cycle{Dates: domain.Dates{Start: day(t, "2026-11-02"), End: day(t, "2026-11-13")}}); !reflect.DeepEqual(got,
		[]shared.Change{{Field: "start_date", New: ptr("2026-11-02")}, {Field: "end_date", New: ptr("2026-11-13")}}) {
		t.Errorf("a draft dated: %s", changesText(got))
	}
}

// A module's change is one change for each field it changes, by its key in the module's read shape and in that order —
// name, description, start_date, target_date, status, lead_id, member_ids, sort_order (M8 P2a spec 2.2, 2.5, R5): a day
// as YYYY-MM-DD, nil for none; the status by its name; the lead, set, another or cleared, by its ids alone; each member
// it adds, then each it removes, one change each, in id order, by its id alone (DiffMembers). A change of nothing is
// none, and a module's other columns are no field of a change.
func TestModuleChanges(t *testing.T) {
	ids := ascending(5)
	a, b, c, d, lead := ids[0], ids[1], ids[2], ids[3], ids[4]
	before := domain.Module{ID: uuid.NewV7(), Name: "Auth", Description: "Sign in", StartDate: day(t, "2026-11-02"), Status: domain.ModulePlanned,
		LeadID: &lead, MemberIDs: []uuid.UUID{a, c}, SortOrder: 5}
	at := time.Date(2026, 11, 7, 12, 0, 0, 0, time.UTC)
	for _, tt := range []struct {
		name   string
		change func(m *domain.Module)
		want   []shared.Change
	}{
		{"nothing", func(*domain.Module) {}, nil},
		{"its members in another order", func(m *domain.Module) { m.MemberIDs = []uuid.UUID{c, a} }, nil},
		{"its name", func(m *domain.Module) { m.Name = "Auth 2" }, []shared.Change{{Field: "name", Old: ptr("Auth"), New: ptr("Auth 2")}}},
		{"its description cleared", func(m *domain.Module) { m.Description = "" }, []shared.Change{{Field: "description", Old: ptr("Sign in"), New: ptr("")}}},
		{"its start cleared, its target set", func(m *domain.Module) { m.StartDate, m.TargetDate = nil, day(t, "2026-11-13") },
			[]shared.Change{{Field: "start_date", Old: ptr("2026-11-02")}, {Field: "target_date", New: ptr("2026-11-13")}}},
		{"its status", func(m *domain.Module) { m.Status = domain.ModuleInProgress },
			[]shared.Change{{Field: "status", Old: ptr("planned"), New: ptr("in-progress")}}},
		{"another lead", func(m *domain.Module) { m.LeadID = &a }, []shared.Change{{Field: "lead_id", OldID: &lead, NewID: &a}}},
		{"its lead cleared", func(m *domain.Module) { m.LeadID = nil }, []shared.Change{{Field: "lead_id", OldID: &lead}}},
		{"members added and removed", func(m *domain.Module) { m.MemberIDs = []uuid.UUID{d, b} }, []shared.Change{{Field: "member_ids", NewID: &b},
			{Field: "member_ids", NewID: &d}, {Field: "member_ids", OldID: &a}, {Field: "member_ids", OldID: &c}}},
		{"its sort order", func(m *domain.Module) { m.SortOrder = -2.5 }, []shared.Change{{Field: "sort_order", Old: ptr("5"), New: ptr("-2.5")}}},
		{"all of them", func(m *domain.Module) {
			m.SortOrder, m.MemberIDs, m.LeadID, m.Status, m.TargetDate, m.StartDate, m.Description, m.Name = 6, []uuid.UUID{a, b}, nil,
				domain.ModuleCompleted, day(t, "2026-11-13"), nil, "", "Auth 2"
		}, []shared.Change{{Field: "name", Old: ptr("Auth"), New: ptr("Auth 2")}, {Field: "description", Old: ptr("Sign in"), New: ptr("")},
			{Field: "start_date", Old: ptr("2026-11-02")}, {Field: "target_date", New: ptr("2026-11-13")},
			{Field: "status", Old: ptr("planned"), New: ptr("completed")}, {Field: "lead_id", OldID: &lead}, {Field: "member_ids", NewID: &b},
			{Field: "member_ids", OldID: &c}, {Field: "sort_order", Old: ptr("5"), New: ptr("6")}}},
		{"no field of a change", func(m *domain.Module) {
			m.ArchivedAt, m.UpdatedAt, m.UpdatedByID, m.CreatedByID = &at, at, &lead, &lead
		}, nil},
	} {
		t.Run(tt.name, func(t *testing.T) {
			after := before
			tt.change(&after)
			if got := domain.ModuleChanges(before, after); !reflect.DeepEqual(got, tt.want) {
				t.Errorf("%s\nwant %s", changesText(got), changesText(tt.want))
			}
		})
	}
	if got := domain.ModuleChanges(domain.Module{}, domain.Module{LeadID: &lead}); !reflect.DeepEqual(got, []shared.Change{{Field: "lead_id", NewID: &lead}}) {
		t.Errorf("a lead set: %s", changesText(got))
	}
}
