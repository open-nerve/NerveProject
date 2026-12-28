package app_test

import (
	"errors"
	"reflect"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

// readLog runs alice's read of a page of hook's delivery log over l in w.
func readLog(t *testing.T, w *world, l *logs, limit *int, cursor *string) (app.DeliveryPage, error) {
	return app.NewListDeliveries(w.deps(), l).Execute(as(t), hook, limit, cursor)
}

// logRow is hook's log row of the delivery attempted minutes after created, rendered for owner.
func logRow(minutes int, owner uuid.UUID) app.DeliveryLog {
	status, body := 200, "ok"
	return app.DeliveryLog{ID: uuid.NewV7(), WebhookID: hook, OwnerID: owner, DeliveryID: uuid.NewV7(), EventID: uuid.NewV7(),
		EventType: "issue.updated", Attempt: 1, RequestURL: "https://example.com/hook", RequestHeaders: map[string]string{"X-Nerve-Event": "issue.updated"},
		RequestBody: "{}", ResponseStatus: &status, ResponseBody: &body, DurationMS: 3, CreatedAt: created.Add(time.Duration(minutes) * time.Minute)}
}

// intp is &n.
func intp(n int) *int { return &n }

// The delivery log of a webhook answers only the rows rendered for the caller (M8 design 3.7, M8 P2c spec §2.11): hook
// is bob's, and alice, another admin of acme, who took it over once and gave it back, reads the two rows rendered for
// her while it was hers, newest first, never bob's. It reads in one read-only snapshot: the webhook without a lock,
// webhook.read decided on its workspace, then the log, one row more than the page to tell whether another follows; this
// page is the last.
func TestTheDeliveryLogIsTheCallersRowsAlone(t *testing.T) {
	w := newWorld()
	l := &logs{w: w, rows: []app.DeliveryLog{logRow(1, alice), logRow(2, bob), logRow(3, alice), logRow(4, bob)}}
	page, err := readLog(t, w, l, nil, nil)
	if err != nil {
		t.Fatal(err)
	}
	wantCalls(t, w, "Begin read", "FindWebhook hook", "Authorize alice webhook.read acme", "ListLogs hook for alice", "Commit read")
	if want := (app.DeliveryPage{Logs: []app.DeliveryLog{l.rows[2], l.rows[0]}}); !reflect.DeepEqual(page, want) {
		t.Errorf("page %+v\nwant alice's two, newest first: %+v", page, want)
	}
}

// The log is read a page at a time (M8 P2c spec §2.11, the v0 design's pages): the page's size as limit asks, 50 when
// absent, and a cursor to the next page while one follows, which reads on after this page's last row, by its
// created_at and then its id, so that a page's end between two rows of one moment skips neither; the last page has
// none. A log of none is [] and has none.
func TestTheDeliveryLogAPageAtATime(t *testing.T) {
	w := newWorld()
	l := &logs{w: w}
	for minutes := range 5 {
		l.rows = append(l.rows, logRow(minutes, alice))
	}
	tie := logRow(4, alice)
	l.rows[4].ID, tie.ID = uuid.Nil(), uuid.Max()
	l.rows = append(l.rows, tie)
	newest := []app.DeliveryLog{tie, l.rows[4], l.rows[3], l.rows[2], l.rows[1], l.rows[0]}
	for _, size := range []int{1, 4} {
		var got []app.DeliveryLog
		var cursor *string
		for pages := 1; ; pages++ {
			page, err := readLog(t, w, l, intp(size), cursor)
			if err != nil || pages > 6 {
				t.Fatalf("page %d of %d: %+v, %v", pages, size, page, err)
			}
			got = append(got, page.Logs...)
			if page.NextCursor == "" {
				break
			}
			if len(page.Logs) != size {
				t.Fatalf("a page of %d before the last; want %d", len(page.Logs), size)
			}
			cursor = &page.NextCursor
		}
		if !reflect.DeepEqual(got, newest) {
			t.Errorf("read %d rows in pages of %d; want the six, newest first, at one moment by id descending", len(got), size)
		}
	}
	if page, err := readLog(t, w, l, nil, nil); err != nil || len(page.Logs) != 6 || page.NextCursor != "" {
		t.Errorf("the default page %d rows, %q, %v; want all six of fifty and no cursor", len(page.Logs), page.NextCursor, err)
	}
	none := newWorld()
	if page, err := readLog(t, none, &logs{w: none}, nil, nil); err != nil || page.Logs == nil || len(page.Logs) != 0 || page.NextCursor != "" {
		t.Errorf("a log of none = %#v, %v; want [] and no cursor", page, err)
	}
}

// A cursor that is not this list's is 400 bad_request on cursor, and a limit out of 1–100 is validation_failed, both
// before anything is read, the cursor first: the request's structure (the v0 design's pages). Then its 404 and its
// 403, before the log is read: a webhook gone or of a workspace not seen, a role refused (webhook.read is an admin's).
func TestTheDeliveryLogsRefusals(t *testing.T) {
	another, err := shared.EncodeCursor(map[string]int{"page": 2})
	if err != nil {
		t.Fatal(err)
	}
	badCursor := func(t *testing.T, err error) {
		t.Helper()
		var e *shared.Error
		if !errors.As(err, &e) || e.Kind != shared.KindBadRequest || len(e.Fields) != 1 || e.Fields[0].Field != "cursor" {
			t.Errorf("err = %v; want 400 bad_request on cursor", err)
		}
	}
	badLimit := func(t *testing.T, err error) {
		t.Helper()
		var e *shared.Error
		if !errors.As(err, &e) || e.Code != shared.CodeValidationFailed || len(e.Fields) != 1 || e.Fields[0].Field != "limit" {
			t.Errorf("err = %v; want validation_failed on limit", err)
		}
	}
	for _, tt := range []struct {
		name   string
		world  func(*world)
		limit  *int
		cursor string
		want   func(*testing.T, error)
		read   bool
	}{
		{"not a cursor", nil, intp(0), "%%%", badCursor, false},
		{"another list's cursor", nil, nil, another, badCursor, false},
		{"no rows", nil, intp(0), "", badLimit, false},
		{"too many rows", nil, intp(101), "", badLimit, false},
		{"a webhook gone", func(w *world) { w.rows[hook].deleted = true }, nil, "", same(domain.ErrNotFound), true},
		{"a workspace not seen", decides(shared.Grant{}, shared.ErrNotVisible), nil, "", same(domain.ErrNotFound), true},
		{"a role refused", decides(shared.Grant{WorkspaceRole: shared.RoleMember}, shared.Forbidden()), nil, "", forbidden, true},
	} {
		t.Run(tt.name, func(t *testing.T) {
			w := newWorld()
			if tt.world != nil {
				tt.world(w)
			}
			var cursor *string
			if tt.cursor != "" {
				cursor = &tt.cursor
			}
			page, err := readLog(t, w, &logs{w: w, rows: []app.DeliveryLog{logRow(1, alice)}}, tt.limit, cursor)
			tt.want(t, err)
			if !reflect.DeepEqual(page, app.DeliveryPage{}) || called(w, "Begin ") != tt.read {
				t.Errorf("page %+v, calls %q; want nothing, the webhook read %v", page, w.calls, tt.read)
			}
			sharedtest.WantNone(t, w.calls, "ListLogs")
		})
	}
}
