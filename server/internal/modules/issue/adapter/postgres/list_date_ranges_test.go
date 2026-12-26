package postgresadapter_test

import (
	"context"
	"maps"
	"slices"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
)

// The four reads that take conditions on a date compare each work item with
// the one range they make: both its days are in it, an open end bounds
// nothing, and one that ends before it starts holds nothing. A work item
// without the date is in no range, only in none.
func TestDateRangesOfEveryRead(t *testing.T) {
	s, pool := newStore(t)
	a := newAccount(t, pool, "ranges")
	p := newProject(t, pool, newWorkspace(t, pool, "ranges"), "RANGE")
	ids := make([]uuid.UUID, 4) // of the first three days of a month, and the last without dates
	for n := range ids {
		ids[n] = uuid.NewV7()
		newIssue(t, pool, p, ids[n], n+1, a)
		if n < 3 {
			exec(t, pool, "UPDATE issues SET start_date='2026-01-01'::date+$2::int, target_date='2026-02-01'::date+$2::int WHERE id=$1", ids[n], n)
		}
	}
	projects := []app.VisibleProject{{ID: p.id}}
	list := func(read func(context.Context, app.ListRead) ([]app.ListRecord, error), groups map[string][]string) func(*testing.T, map[string][]string) []uuid.UUID {
		return func(t *testing.T, raw map[string][]string) []uuid.UUID {
			raw = maps.Clone(raw)
			maps.Copy(raw, groups)
			q, err := domain.ParseListQuery(raw, domain.ProjectList, a)
			if err != nil {
				t.Fatal(err)
			}
			rows, err := read(context.Background(), app.ListRead{ActorID: a, Query: q, Directories: app.ListDirectories{Projects: projects,
				States: []app.ListState{{ID: p.state, Group: "backlog", Key: "backlog"}}}})
			if err != nil {
				t.Fatal(err)
			}
			var got []uuid.UUID
			for _, r := range rows {
				got = append(got, r.Issue.ID)
			}
			return got
		}
	}
	search := func(t *testing.T, raw map[string][]string) []uuid.UUID {
		q, err := domain.ParseSearchQuery(raw)
		if err != nil {
			t.Fatal(err)
		}
		rows, err := s.Search(context.Background(), app.SearchRead{ActorID: a, Projects: projects, Query: q})
		if err != nil {
			t.Fatal(err)
		}
		var got []uuid.UUID
		for _, issue := range rows {
			got = append(got, issue.ID)
		}
		return got
	}
	for name, read := range map[string]func(*testing.T, map[string][]string) []uuid.UUID{
		"flat":   list(s.Flat, nil),
		"groups": list(s.Groups, map[string][]string{"group_by": {"priority"}}),
		"cells":  list(s.Subgroups, map[string][]string{"group_by": {"priority"}, "sub_group_by": {"state_group"}}),
		"search": search,
	} {
		for field, month := range map[string]string{"start_date": "2026-01-", "target_date": "2026-02-"} {
			for _, tc := range []struct {
				name       string
				conditions []string
				want       []uuid.UUID
			}{
				{"no condition", nil, ids},
				{"none", []string{"none"}, ids[3:]},
				{"a day", []string{month + "02"}, ids[1:2]},
				{"from a day", []string{month + "02.."}, ids[1:3]},
				{"to a day", []string{".." + month + "02"}, ids[:2]},
				{"two ranges that overlap", []string{month + "01.." + month + "02", month + "02.." + month + "03"}, ids[1:2]},
				{"two ranges that share no day", []string{month + "03..", ".." + month + "01"}, nil},
			} {
				t.Run(name+"/"+field+"/"+tc.name, func(t *testing.T) {
					raw := map[string][]string{}
					if tc.conditions != nil {
						raw[field] = tc.conditions
					}
					got := read(t, raw)
					slices.SortFunc(got, uuid.UUID.Compare)
					if !slices.Equal(got, tc.want) {
						t.Errorf("work items %v, want %v", got, tc.want)
					}
				})
			}
		}
	}
}
