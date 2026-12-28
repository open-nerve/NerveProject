package domain

import (
	"maps"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// Catch dropped range bounds, reversed bounds, treating none as a date,
// and accepting a range with no endpoints.
func TestParseListDateFilter(t *testing.T) {
	for _, tc := range []struct {
		value, from, to string
		none            bool
	}{
		{"2026-10-25", "2026-10-25", "2026-10-25", false},
		{"2026-01-01..2026-12-31", "2026-01-01", "2026-12-31", false},
		{"2026-10-25..2026-10-25", "2026-10-25", "2026-10-25", false},
		{"..2026-10-25", "", "2026-10-25", false},
		{"2026-10-25..", "2026-10-25", "", false},
		{"0001-01-01..9999-12-31", "0001-01-01", "9999-12-31", false},
		{"none", "", "", true},
	} {
		t.Run(tc.value, func(t *testing.T) {
			got, err := ParseListDateFilter(tc.value)
			if err != nil {
				t.Fatal(err)
			}
			from, to := "", ""
			if got.From != nil {
				from = got.From.String()
			}
			if got.To != nil {
				to = got.To.String()
			}
			if got.None != tc.none || from != tc.from || to != tc.to {
				t.Errorf("got none=%v from=%q to=%q, want none=%v from=%q to=%q", got.None, from, to, tc.none, tc.from, tc.to)
			}
		})
	}
	for _, value := range []string{"", "..", "2026-12-31..2026-01-01", "2026-10-25..2026-10-26..2026-10-27", "none..2026-10-25", "2026-10-25..none", "2026-10-25,2026-10-26", "2026-02-30", "0000-01-01", "10000-01-01", "2026-1-01", "2026-01-1", "2026-10-25T00:00:00Z", " 2026-10-25", "2026-10-25 ", "NONE"} {
		t.Run("reject_"+value, func(t *testing.T) {
			if got, err := ParseListDateFilter(value); err == nil {
				t.Errorf("must reject %q, got %+v", value, got)
			}
		})
	}
}

// However many conditions are given on a date, a list and a search ask for
// one: the days from the latest start to the earliest end, which no day is
// in when the conditions share none.
func TestSeveralConditionsOnADateAreOne(t *testing.T) {
	actor := uuid.MustParse("00000000-0000-0000-0000-000000000001")
	var many []string
	first, last := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC), time.Date(2100, 1, 1, 0, 0, 0, 0, time.UTC)
	for n := range 5000 {
		many = append(many, first.AddDate(0, 0, n).Format(time.DateOnly)+"..", ".."+last.AddDate(0, 0, -n).Format(time.DateOnly))
	}
	for _, tc := range []struct {
		name   string
		values []string
		want   string // as shownDates shows it
	}{
		{"none given", nil, "any"},
		{"a day", []string{"2026-01-02"}, "2026-01-02..2026-01-02"},
		{"missing", []string{"none"}, "none"},
		{"two that overlap", []string{"2026-01-01..2026-01-20", "2026-01-10..2026-01-31"}, "2026-01-10..2026-01-20"},
		{"the same two the other way round", []string{"2026-01-10..2026-01-31", "2026-01-01..2026-01-20"}, "2026-01-10..2026-01-20"},
		{"one inside another", []string{"2026-01-01..2026-01-31", "2026-01-05..2026-01-06"}, "2026-01-05..2026-01-06"},
		{"starts alone", []string{"2026-01-03..", "2026-01-09..", "2026-01-05.."}, "2026-01-09.."},
		{"ends alone", []string{"..2026-01-09", "..2026-01-03", "..2026-01-05"}, "..2026-01-03"},
		{"a start and an end", []string{"2026-01-03..", "..2026-01-05"}, "2026-01-03..2026-01-05"},
		{"that meet in one day", []string{"2026-01-01..2026-01-03", "2026-01-03..2026-01-05"}, "2026-01-03..2026-01-03"},
		{"that share no day", []string{"2026-01-01..2026-01-03", "2026-02-01.."}, "2026-02-01..2026-01-03"},
		{"the last day there is and the first", []string{"..9999-12-31", "0001-01-01"}, "0001-01-01..0001-01-01"},
		{"ten thousand", many, "2039-09-09..2086-04-25"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			for _, field := range []string{"start_date", "target_date"} {
				raw := map[string][]string{}
				if tc.values != nil {
					raw[field] = tc.values
				}
				list, err := ParseListQuery(raw, ProjectList, actor)
				if err != nil {
					t.Fatalf("a list's %s: %v", field, err)
				}
				search, err := ParseSearchQuery(raw)
				if err != nil {
					t.Fatalf("a search's %s: %v", field, err)
				}
				ofList, ofSearch := list.Filters.Start, search.StartDate
				if field == "target_date" {
					ofList, ofSearch = list.Filters.Target, search.TargetDate
				}
				if got := shownDates(ofList); got != tc.want {
					t.Errorf("a list asks for the %s %s, want %s", field, got, tc.want)
				}
				if got := shownDates(ofSearch); got != tc.want {
					t.Errorf("a search asks for the %s %s, want %s", field, got, tc.want)
				}
			}
		})
	}
}

// shownDates is f as a query spells it: none, a..b, a.. or ..b; "any" for no
// filter.
func shownDates(f *DateFilter) string {
	switch {
	case f == nil:
		return "any"
	case f.None:
		return "none"
	}
	var from, to string
	if f.From != nil {
		from = f.From.String()
	}
	if f.To != nil {
		to = f.To.String()
	}
	return from + ".." + to
}

// A query's conditions on a date are each checked on their own, and refused at
// their place, alike in every list and in the search.
func TestAWrongConditionOnADateIsRefusedAtItsPlace(t *testing.T) {
	list := func(scope ListScope, more map[string][]string) func(string, []string) error {
		return func(field string, values []string) error {
			raw := map[string][]string{field: values}
			maps.Copy(raw, more)
			_, err := ParseListQuery(raw, scope, uuid.NewV7())
			return err
		}
	}
	const unreadable, alone = "must be a date, date range, or none", "must not be combined with another date condition"
	for query, parse := range map[string]func(field string, values []string) error{
		"a project's list":  list(ProjectList, nil),
		"a member's list":   list(MemberList, map[string][]string{"relation": {"assigned"}}),
		"a workspace's one": list(WorkspaceList, nil),
		"the search": func(field string, values []string) error {
			_, err := ParseSearchQuery(map[string][]string{field: values})
			return err
		},
	} {
		for _, field := range []string{"start_date", "target_date"} {
			for _, tc := range []struct {
				name   string
				values []string
				want   []shared.FieldError
			}{
				{"none, a date", []string{"none", "2026-10-27"}, []shared.FieldError{{Field: field + "[0]", Code: "not_allowed", Message: alone}}},
				{"a date, none", []string{"2026-10-27", "none"}, []shared.FieldError{{Field: field + "[1]", Code: "not_allowed", Message: alone}}},
				{"none twice", []string{"none", "none"}, []shared.FieldError{{Field: field + "[0]", Code: "not_allowed", Message: alone}}},
				{"a word, none", []string{"bad", "none"}, []shared.FieldError{{Field: field + "[1]", Code: "not_allowed", Message: alone}}},
				{"no such day", []string{"2026-10-27", "2026-02-30"}, []shared.FieldError{{Field: field + "[1]", Code: "invalid_format", Message: unreadable}}},
				{"nothing", []string{""}, []shared.FieldError{{Field: field + "[0]", Code: "invalid_format", Message: unreadable}}},
				{"no end", []string{".."}, []shared.FieldError{{Field: field + "[0]", Code: "invalid_format", Message: unreadable}}},
				{"two days in one", []string{"2026-01-01,2026-01-02"}, []shared.FieldError{{Field: field + "[0]", Code: "invalid_format", Message: unreadable}}},
				{"reversed, a date, a word", []string{"2026-10-28..2026-10-27", "2026-10-27", "bad"},
					[]shared.FieldError{{Field: field + "[0]", Code: "invalid_format", Message: unreadable}, {Field: field + "[2]", Code: "invalid_format", Message: unreadable}}},
			} {
				t.Run(query+"/"+field+"/"+tc.name, func(t *testing.T) {
					assertFieldErrors(t, parse(field, tc.values), tc.want)
				})
			}
		}
	}
}
