package app_test

import (
	"reflect"
	"slices"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"

	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

func cellRecord(id uuid.UUID, group, lane string, parent *uuid.UUID) app.ListRecord {
	r := groupRecord(id, group, 3, parent)
	r.SubGroupKey, r.SubgroupTotal, r.CellTotal = lane, 4, 2
	return r
}

func TestIssueSubgroupsListing(t *testing.T) {
	l, f, in := listingFixture(t)
	in.Query.GroupBy, in.Query.SubGroupBy = "label_id", "priority"
	first, second, parent, lookParent := uuid.NewV7(), uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
	f.pages = [][]app.ListRecord{{
		cellRecord(first, "a", "low", &parent), cellRecord(second, "a", "low", &lookParent),
		cellRecord(second, "b", "urgent", &parent), cellRecord(first, "b", "urgent", nil),
		cellRecord(first, "b", "low", &parent),
	}}
	page, err := l.Read(f.ctx, in)
	if err != nil {
		t.Fatal(err)
	}
	if page.Total != 5 || page.Data != nil || page.NextCursor != "" || len(page.Groups) != 2 || !reflect.DeepEqual(page.SubgroupTotals, []app.ListTotal{{Key: "urgent", Total: 4}, {Key: "low", Total: 4}}) {
		t.Fatalf("lane envelope %+v", page)
	}
	for n, group := range page.Groups {
		if group.Total != 3 || group.Data != nil || group.NextCursor != "" || len(group.Subgroups) != n+1 {
			t.Fatalf("group %+v", group)
		}
		for _, cell := range group.Subgroups {
			if cell.Total != 2 || len(cell.Data) != 1 || cell.Data[0].ParentID != nil || cell.Data[0].SubIssuesCount != 7 || cell.Subgroups != nil {
				t.Fatalf("cell %+v", cell)
			}
		}
	}
	for n, id := range []uuid.UUID{first, second} {
		c, err := domain.DecodeListCursor(page.Groups[n].Subgroups[0].NextCursor, in.Query.Order)
		if err != nil || c.ID != id {
			t.Fatalf("independent cursor %+v %v", c, err)
		}
	}
	if page.Groups[1].Subgroups[1].NextCursor != "" || !slices.Equal(f.parentIDs, []uuid.UUID{parent}) {
		t.Fatalf("output-only parent read / cursors: %+v %v", page, f.parentIDs)
	}
	sharedtest.WantOrder(t, f.calls, "states", "subgroups", "parents")
	page.Groups[0].Subgroups[0].Data[0].AssigneeIDs[0] = carol
	if f.pages[0][0].Issue.ParentID == nil || f.pages[0][0].Issue.AssigneeIDs[0] != bob {
		t.Fatalf("mutated repository row: f.pages = %+v", f.pages)
	}
}

func TestIssueCellContinuation(t *testing.T) {
	for _, mode := range []string{"first", "past end", "absent", "empty first", "empty first, its lane too", "empty first, its group and lane too"} {
		t.Run(mode, func(t *testing.T) {
			l, f, in := listingFixture(t)
			group, lane := "none", "high"
			in.Query.GroupBy, in.Query.SubGroupBy = "label_id", "priority"
			in.Query.GroupKey, in.Query.SubGroupKey = &group, &lane
			in.Query.Filters.Labels.IDs = []uuid.UUID{uuid.NewV7()}
			in.Query.Filters.Assignees.IDs = []uuid.UUID{bob}
			r := cellRecord(uuid.NewV7(), group, lane, nil)
			// what else its group holds, and its lane
			inGroup, inLane := groupRecord(uuid.NewV7(), group, 3, nil), groupRecord(uuid.NewV7(), lane, 4, nil)
			want, wantGroup, wantLane := int64(2), int64(3), int64(4)
			switch mode {
			case "first":
				f.pages = [][]app.ListRecord{{r}}
			case "past end":
				f.pages = [][]app.ListRecord{nil, {r}}
			case "absent":
				f.pages = [][]app.ListRecord{nil, nil, {inGroup}, {inLane}}
			case "empty first":
				f.pages = [][]app.ListRecord{nil, {inGroup}, {inLane}}
			case "empty first, its lane too":
				f.pages = [][]app.ListRecord{nil, {inGroup}, nil}
				wantLane = 0
			case "empty first, its group and lane too":
				f.pages = [][]app.ListRecord{nil, nil, nil, {r}}
				wantGroup, wantLane = 0, 0
			}
			if mode == "past end" || mode == "absent" {
				in.Query.Cursor = &r.Position
			}
			if mode != "first" && mode != "past end" {
				want = 0
			}
			before := in.Query
			page, err := l.Read(f.ctx, in)
			if err != nil || page.Total != want || page.Data == nil || page.Groups != nil || page.SubgroupTotals != nil || page.NextCursor != "" {
				t.Fatalf("selected cell %+v %v", page, err)
			}
			for _, total := range []struct {
				of   string
				got  *int64
				want int64
			}{{"the whole list", page.WholeTotal, r.Total}, {"its group", page.GroupTotal, wantGroup}, {"its lane", page.SubgroupTotal, wantLane}} {
				if total.got == nil {
					t.Fatalf("no total of %s, want %d", total.of, total.want)
				}
				if *total.got != total.want {
					t.Fatalf("the total of %s is %d, want %d", total.of, *total.got, total.want)
				}
			}
			if !reflect.DeepEqual(before, in.Query) {
				t.Fatalf("input query mutated: before = %+v, want %+v", before, in.Query)
			}
			wantReads := f.reads[:1:1]
			if in.Query.Cursor != nil {
				first := f.reads[0]
				first.Query.Cursor, first.Query.Limit = nil, 1
				wantReads = append(wantReads, first)
			}
			if want == 0 {
				wantReads = append(wantReads, ofTheGroup(f.reads[0], "label_id", group), ofTheGroup(f.reads[0], "priority", lane))
				if wantGroup+wantLane == 0 {
					wantReads = append(wantReads, ofTheWholeList(f.reads[0]))
				}
			}
			if !reflect.DeepEqual(f.reads, wantReads) {
				t.Fatalf("reads %+v; want %+v", f.reads, wantReads)
			}
		})
	}
}

func TestIssueSubgroupsFailuresAndEmpty(t *testing.T) {
	for _, failure := range []string{"subgroups", "cell total", "parents"} {
		l, f, in := listingFixture(t)
		in.Query.GroupBy, in.Query.SubGroupBy = "label_id", "assignee_id"
		f.fail = failure
		parent, key := uuid.NewV7(), "none"
		r := cellRecord(uuid.NewV7(), key, key, &parent)
		f.pages = [][]app.ListRecord{{r}}
		if failure == "cell total" {
			in.Query.GroupKey, in.Query.SubGroupKey = &key, &key
			in.Query.Cursor = &r.Position
			f.pages = [][]app.ListRecord{nil, {r}}
		}
		page, err := l.Read(f.ctx, in)
		if err != errDisk || !reflect.DeepEqual(page, app.IssueListPage{}) {
			t.Fatalf("%s failure %+v %v", failure, page, err)
		}
	}
	for _, emptyScope := range []bool{false, true} {
		l, f, in := listingFixture(t)
		in.Query.GroupBy, in.Query.SubGroupBy = "label_id", "assignee_id"
		if emptyScope {
			in.Projects = nil
		}
		page, err := l.Read(f.ctx, in)
		if err != nil || page.Total != 0 || page.Data != nil || page.Groups == nil || len(page.Groups) != 0 || page.SubgroupTotals == nil || len(page.SubgroupTotals) != 0 {
			t.Fatalf("empty lanes %+v %v", page, err)
		}
	}
}
