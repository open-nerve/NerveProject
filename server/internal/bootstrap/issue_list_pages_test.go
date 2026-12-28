package bootstrap

import (
	"encoding/json"
	"maps"
	"net/http"
	"net/url"
	"slices"
	"strconv"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

type listRowWant struct {
	labels, assignees []uuid.UUID
	children          int
	links             int64
}

func listSeedSQL(t *testing.T, w issueWorld, sql string, args ...any) {
	t.Helper()
	if _, err := w.pool.Exec(pgtest.Soon(t), sql, args...); err != nil {
		t.Fatal(err)
	}
}

// Fixed seed values supply both the public terminal cursor and independent row
// expectations. Returned IDs are never sorted before comparing the page order.
func checkListPages(t *testing.T, w issueWorld, actor, path string, raw url.Values, want []uuid.UUID, keys map[uuid.UUID]json.RawMessage, rows map[uuid.UUID]listRowWant) {
	t.Helper()
	raw = maps.Clone(raw)
	limit := 1
	if value := raw.Get("limit"); value != "" {
		var err error
		limit, err = strconv.Atoi(value)
		if err != nil || limit < 1 {
			t.Fatal("invalid test page limit", value)
		}
	}
	raw.Set("limit", strconv.Itoa(limit))
	order := raw.Get("order_by")
	if order == "" {
		order = "-created_at"
	}
	// A page of one group or cell says how many the whole list has, whatever
	// that group holds: as many as the same list in no groups. A cell's says so
	// of its group and its lane too: as many as each has as a group of its own.
	totalOf := func(by, key string) *int64 {
		t.Helper()
		other := maps.Clone(raw)
		for _, name := range []string{"group_by", "group_key", "sub_group_by", "sub_group_key", "cursor"} {
			other.Del(name)
		}
		if by != "" {
			other.Set("group_by", raw.Get(by))
			other.Set("group_key", raw.Get(key))
		}
		page := checkListEnvelope(t, w.send(t, actor, http.MethodGet, path+"?"+other.Encode(), "", 200), false, false)
		return &page.Total
	}
	var whole, group, lane *int64
	if raw.Get("group_key") != "" {
		whole = totalOf("", "")
	}
	if raw.Get("sub_group_key") != "" {
		group, lane = totalOf("group_by", "group_key"), totalOf("sub_group_by", "sub_group_key")
	}
	shown := func(total *int64) any {
		if total == nil {
			return "none"
		}
		return *total
	}
	envelope := func(p issueListHTTP) {
		t.Helper()
		for _, total := range []struct {
			of        string
			got, want *int64
		}{{"the whole list", p.ListTotal, whole}, {"its group", p.GroupTotal, group}, {"its lane", p.SubgroupTotal, lane}} {
			if got, want := shown(total.got), shown(total.want); got != want {
				t.Fatalf("the total of %s is %v, want %v", total.of, got, want)
			}
		}
	}
	start := 0
	if cursor := raw.Get("cursor"); cursor != "" {
		// The first row was checked in the nested response; consume that
		// response's actual cursor instead of fetching a new selected first page.
		c, err := domain.DecodeListCursor(cursor, domain.ListOrder(order))
		if len(want) == 0 || err != nil || c.ID != want[0] || string(c.Key) != string(keys[want[0]]) {
			t.Fatalf("initial group/cell cursor %+v / %v", c, err)
		}
		start = 1
	}
	for n := start; n < len(want); n += limit {
		end := min(n+limit, len(want))
		p := checkListEnvelope(t, w.send(t, actor, http.MethodGet, path+"?"+raw.Encode(), "", 200), false, false)
		envelope(p)
		if p.Total != int64(len(want)) || len(p.Data) != end-n {
			t.Fatalf("page %d: %+v; want %d rows / total %d", n, p, end-n, len(want))
		}
		for j, id := range want[n:end] {
			if p.Data[j].ID != id {
				t.Fatalf("page %d row %d: %s want %s", n, j, p.Data[j].ID, id)
			}
			single := p
			single.Data = p.Data[j : j+1]
			checkListPageRow(t, single, rows[id])
		}
		last := want[end-1]
		if end == len(want) {
			if p.NextCursor != nil {
				t.Fatalf("terminal cursor: %s", *p.NextCursor)
			}
		} else {
			if p.NextCursor == nil {
				t.Fatal("lost lookahead/continuation")
			}
			c, err := domain.DecodeListCursor(*p.NextCursor, domain.ListOrder(order))
			if err != nil || c.ID != last || string(c.Key) != string(keys[last]) {
				t.Fatalf("cursor %+v / %v; want %s %s", c, err, last, keys[last])
			}
			raw.Set("cursor", *p.NextCursor)
		}
	}

	if len(want) > 0 {
		last := want[len(want)-1]
		cursor, err := domain.EncodeListCursor(domain.ListCursor{Order: domain.ListOrder(order), ID: last, Key: keys[last]})
		if err != nil {
			t.Fatal(err)
		}
		raw.Set("cursor", cursor)
	}
	p := checkListEnvelope(t, w.send(t, actor, http.MethodGet, path+"?"+raw.Encode(), "", 200), false, false)
	envelope(p)
	if p.Total != int64(len(want)) || len(p.Data) != 0 || p.NextCursor != nil {
		t.Fatalf("past end (original filter/selection must survive): %+v want total %d", p, len(want))
	}
}

func checkListPageRow(t *testing.T, p issueListHTTP, want listRowWant) {
	t.Helper()
	got := p.Data[0]
	labels, assignees := slices.Clone(want.labels), slices.Clone(want.assignees)
	slices.SortFunc(labels, uuid.UUID.Compare)
	slices.SortFunc(assignees, uuid.UUID.Compare)
	if !slices.Equal(got.LabelIDs, labels) || !slices.Equal(got.AssigneeIDs, assignees) || got.SubIssuesCount != want.children || got.LinkCount != want.links {
		t.Fatalf("complete arrays/count: %+v want %+v", got, want)
	}
}
