package app_test

import (
	"reflect"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"

	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

func groupRecord(id uuid.UUID, key string, total int64, parent *uuid.UUID) app.ListRecord {
	r := listRecord(id, parent)
	r.Total = 5
	r.GroupKey = key
	r.GroupTotal = total
	return r
}

func TestIssueGroupListing(t *testing.T) {
	l, f, in := listingFixture(t)
	in.Query.GroupBy = "label_id"
	first, second, third, parent := uuid.NewV7(), uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
	f.pages = [][]app.ListRecord{{groupRecord(first, "a", 3, &parent), groupRecord(second, "a", 3, nil), groupRecord(third, "none", 2, &parent)}}
	page, err := l.Read(f.ctx, in)
	if err != nil {
		t.Fatal(err)
	}
	if page.Total != 5 || page.Data != nil || len(page.Groups) != 2 || page.NextCursor != "" {
		t.Fatalf("group envelope %+v", page)
	}
	if page.Groups[0].Key != "a" || page.Groups[0].Total != 3 || len(page.Groups[0].Data) != 1 || page.Groups[0].Data[0].ID != first || page.Groups[0].Data[0].ParentID != nil || page.Groups[0].Data[0].SubIssuesCount != 7 {
		t.Fatalf("first group %+v", page.Groups[0])
	}
	c, err := domain.DecodeListCursor(page.Groups[0].NextCursor, in.Query.Order)
	if err != nil || c.ID != first {
		t.Fatalf("cursor %+v %v", c, err)
	}
	if page.Groups[1].Key != "none" || page.Groups[1].Total != 2 || page.Groups[1].NextCursor != "" || page.Groups[1].Data[0].ID != third || page.Groups[1].Data[0].ParentID != nil {
		t.Fatalf("last group %+v", page.Groups[1])
	}
	sharedtest.WantOrder(t, f.calls, "states", "groups", "parents")
	page.Groups[0].Data[0].AssigneeIDs[0] = carol
	if f.pages[0][0].Issue.AssigneeIDs[0] != bob || f.pages[0][0].Issue.ParentID == nil {
		t.Fatalf("mutated repository row: f.pages = %+v", f.pages)
	}
}
func TestIssueGroupContinuation(t *testing.T) {
	for _, empty := range []bool{false, true} {
		for _, cursor := range []bool{false, true} {
			t.Run(map[bool]string{true: "empty", false: "rows"}[empty]+map[bool]string{true: " cursor", false: " first"}[cursor], func(t *testing.T) {
				l, f, in := listingFixture(t)
				key := "none"
				in.Query.GroupBy = "target_date"
				in.Query.GroupKey = &key
				in.Query.Filters.Labels.IDs = []uuid.UUID{uuid.NewV7()}
				in.Query.Filters.Priorities = []domain.Priority{"high"}
				r := groupRecord(uuid.NewV7(), key, 3, nil)
				r.Total = 8
				f.pages = [][]app.ListRecord{{r}}
				if empty {
					f.pages = [][]app.ListRecord{nil, {r}}
				}
				if cursor {
					c := r.Position
					in.Query.Cursor = &c
				}
				before := in.Query
				page, err := l.Read(f.ctx, in)
				if err != nil {
					t.Fatal(err)
				}
				want := int64(3)
				if empty && !cursor {
					want = 0
				}
				if page.WholeTotal == nil || *page.WholeTotal != 8 {
					t.Fatalf("the whole list's total %v, want 8", page.WholeTotal)
				}
				if page.Total != want || page.Data == nil || page.Groups != nil {
					t.Fatalf("selected envelope %+v", page)
				}
				if !reflect.DeepEqual(in.Query, before) {
					t.Fatalf("query mutated: in.Query = %+v, want %+v", in.Query, before)
				}
				if empty {
					wantRead := f.reads[0]
					wantRead.Query.Cursor = nil
					wantRead.Query.Limit = 1
					if !cursor {
						wantRead = ofTheWholeList(wantRead)
					}
					if len(f.reads) != 2 || !reflect.DeepEqual(f.reads[1], wantRead) {
						t.Fatalf("total read %+v", f.reads)
					}
				} else if len(f.reads) != 1 {
					t.Fatalf("extra reads %v", f.calls)
				}
			})
		}
	}
}

// ofTheWholeList is the read of the first row of read's list, in no groups:
// where a group or a cell with nothing in it has the list's total from.
func ofTheWholeList(read app.ListRead) app.ListRead {
	read.Query.GroupBy, read.Query.GroupKey, read.Query.SubGroupBy, read.Query.SubGroupKey = "", nil, "", nil
	read.Query.Cursor, read.Query.Limit = nil, 1
	return read
}

// ofTheGroup is the read of the first row of the group of read's list that key
// names of those by divides it into: where a cell with nothing in it has the
// totals of its group and of its lane from.
func ofTheGroup(read app.ListRead, by domain.ListGroup, key string) app.ListRead {
	read = ofTheWholeList(read)
	read.Query.GroupBy, read.Query.GroupKey = by, &key
	return read
}

func TestIssueGroupFailuresAndEmpty(t *testing.T) {
	for _, failure := range []string{"groups", "group total", "total", "parents"} {
		t.Run(failure, func(t *testing.T) {
			l, f, in := listingFixture(t)
			in.Query.GroupBy = "label_id"
			f.fail = failure
			parent := uuid.NewV7()
			r := groupRecord(uuid.NewV7(), "none", 1, &parent)
			f.pages = [][]app.ListRecord{{r}}
			if failure == "group total" {
				key := "none"
				in.Query.GroupKey = &key
				in.Query.Cursor = &r.Position
				f.pages = [][]app.ListRecord{nil, {r}}
			}
			if failure == "total" {
				key := "none"
				in.Query.GroupKey = &key
				f.pages = [][]app.ListRecord{nil, {r}}
			}
			page, err := l.Read(f.ctx, in)
			if err != errDisk || !reflect.DeepEqual(page, app.IssueListPage{}) {
				t.Fatalf("failure %+v %v", page, err)
			}
		})
	}
	for _, scope := range []bool{false, true} {
		l, f, in := listingFixture(t)
		in.Query.GroupBy = "label_id"
		if scope {
			in.Projects = nil
		}
		page, err := l.Read(f.ctx, in)
		if err != nil || page.Data != nil || page.Groups == nil || len(page.Groups) != 0 || page.Total != 0 {
			t.Fatalf("empty group %+v %v", page, err)
		}
		key := "none"
		in.Query.GroupKey = &key
		f.pages, f.reads = [][]app.ListRecord{nil, nil}, nil
		if page, err = l.Read(f.ctx, in); err != nil || page.Total != 0 || page.WholeTotal == nil || *page.WholeTotal != 0 {
			t.Fatalf("a group of an empty list %+v %v", page, err)
		}
	}
}
