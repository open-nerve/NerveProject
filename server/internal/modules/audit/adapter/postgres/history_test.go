package postgresadapter_test

import (
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/audit/app"
	"github.com/open-nerve/NerveProject/server/internal/platform/clock/clocktest"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

func TestMCPConnectionHistory(t *testing.T) {
	t.Parallel()
	ctx := t.Context()
	store, pool, _ := open(t, pgtest.NewDatabase(t))
	owner, other, first, second, request := id(1), id(2), id(3), id(4), id(5)
	actor := shared.WithActor(ctx, shared.Actor{UserID: owner, SessionID: id(6)})
	list := app.NewHistory(store, clocktest.At(now), 30*24*time.Hour)
	for _, a := range []shared.Actor{{UserID: owner, APITokenID: id(9)}, {UserID: owner, GrantID: id(8)}, {UserID: owner, SessionID: id(6), GrantID: id(8)}} {
		if _, err := list.Execute(shared.WithActor(ctx, a), app.HistoryFilter{Connection: &first}); err == nil {
			t.Fatal("non-session inspected history")
		}
	}
	for i := 0; i < 5; i++ {
		exec(t, pool, `INSERT INTO delegation_events(id,actor_id,connection_id,event,created_at,request_id) VALUES($1,$2,$3,'disconnect',$4,$5)`, id(30+i), owner, first, now, request)
	}
	exec(t, pool, `INSERT INTO delegation_events(id,actor_id,connection_id,event,created_at) VALUES
 ($1,$2,$3,'invalidated',$4),($5,$6,$7,'disconnect',$4),($8,$6,$3,'replay',$4 - interval '31 days')`, id(41), other, first, now, id(42), owner, second, id(43))
	limit := 2
	f := app.HistoryFilter{Connection: &first, Limit: &limit}
	page, err := list.Execute(actor, f)
	if err != nil || len(page.Events) != 2 || page.Next == "" || page.Events[0].ID != id(34) || page.Events[1].ID != id(33) {
		t.Fatal("unstable or foreign first page", err)
	}
	f.Cursor = &page.Next
	if _, err := list.Execute(actor, app.HistoryFilter{Connection: &second, Cursor: f.Cursor}); err == nil {
		t.Fatal("cursor crossed connections")
	}
	if _, err := list.Execute(shared.WithActor(ctx, shared.Actor{UserID: other, SessionID: id(7)}), f); err == nil {
		t.Fatal("cursor crossed actors")
	}
	next, err := list.Execute(actor, f)
	if err != nil || len(next.Events) != 2 || next.Next == "" || next.Events[0].ID != id(32) {
		t.Fatal("bad second page", err)
	}
	f.Cursor = &next.Next
	last, err := list.Execute(actor, f)
	if err != nil || len(last.Events) != 1 || last.Next != "" || last.Events[0].ID != id(30) {
		t.Fatal("expired data or broken tail", err)
	}
	since := now.Format(time.RFC3339Nano)
	filtered, err := list.Execute(actor, app.HistoryFilter{Request: &request, Since: &since})
	if err != nil || len(filtered.Events) != 5 {
		t.Fatal("request filtering", err)
	}
	until, err := list.Execute(actor, app.HistoryFilter{Until: &since})
	if err != nil || len(until.Events) != 0 {
		t.Fatal("until or retention not enforced", err)
	}
	foreign := shared.WithActor(ctx, shared.Actor{UserID: id(99), SessionID: uuid.NewV7()})
	if _, err := list.Execute(foreign, app.HistoryFilter{Connection: &first}); err == nil {
		t.Fatal("another administrator could inspect history")
	}
	if n, err := store.ExpireLogs(ctx, now, 20); err != nil || n != 1 {
		t.Fatal("cleanup at boundary", err)
	}
}
