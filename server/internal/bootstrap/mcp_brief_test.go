package bootstrap

import (
	"net/http"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

func TestMCPBriefBoundaries(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	ops := createdProject(t, w.contract, w.base, w.tokens["alice"], "acme", "Operations", "OPS")
	secret := createdProject(t, w.contract, w.base, w.tokens["alice"], "acme", "Other", "OTHER")
	w.makeMember(t, "bob", ops, shared.RoleMember)
	listSeedSQL(t, w, "UPDATE projects SET timezone=CASE WHEN id=$1 THEN 'Pacific/Kiritimati' ELSE 'Pacific/Pago_Pago' END WHERE id=$1 OR id=$2", w.web, ops)
	today := func(zone string) string {
		loc, err := time.LoadLocation(zone)
		if err != nil {
			t.Fatal(err)
		}
		return e.clock.Now().In(loc).Format(time.DateOnly)
	}
	east, west := today("Pacific/Kiritimati"), today("Pacific/Pago_Pago")
	if east <= west {
		t.Fatal("test clock")
	}
	mine := func(project uuid.UUID, date string) uuid.UUID {
		body := `{"name":"Mine","assignee_ids":["` + w.ids["bob"].String() + `"]`
		if date != "" {
			body += `,"target_date":"` + date + `"`
		}
		return w.newWorkItemIn(t, project, body+"}")
	}
	left, right := mine(w.web, west), mine(ops, east)
	mine(w.web, east)
	other := mine(ops, "")
	w.newWorkItemIn(t, w.web, `{"name":"done","assignee_ids":["`+w.ids["bob"].String()+`"],"state_id":"`+w.done.String()+`"}`)
	hidden := w.newWorkItemIn(t, secret, `{"name":"hidden"}`)
	w.send(t, "alice", http.MethodPost, relationsOf(hidden), relating("blocking", other), 201)
	w.send(t, "alice", http.MethodPost, relationsOf(right), relating("blocking", left), 201)
	token := e.readToken(t, w.ids["bob"], w.acme, w.web, ops)
	for _, version := range []string{"2026-07-28", "2025-11-25"} {
		check := func(focus string, want int, extra map[string]any) {
			t.Helper()
			extra["focus"] = focus
			a, _, bad := mcpToolHTTP(t, e.router, token, version, "get_brief", extra)
			data, _ := a["data"].(map[string]any)
			if bad || data["total"] != float64(want) {
				t.Fatal("incorrect brief total", focus, data["total"])
			}
			if focus != "mine" || want != 4 {
				return
			}
			rows, _ := data["projects"].([]any)
			if len(rows) != 2 {
				t.Fatal("project dates")
			}
			for _, entry := range rows {
				r, _ := entry.(map[string]any)
				if r["project"] == "OPS" {
					if r["today"] != west || r["later"] != float64(1) || r["no_due"] != float64(1) {
						t.Fatal("west")
					}
				} else if r["today"] != east || r["overdue"] != float64(1) || r["due_today"] != float64(1) {
					t.Fatal("east")
				}
			}
		}
		check("mine", 4, map[string]any{})
		check("overdue", 1, map[string]any{})
		check("mine", 2, map[string]any{"period": map[string]any{"start": east, "end": east}})
		check("blocked", 1, map[string]any{"project": "WEB"})
		check("blocked", 1, map[string]any{})
		check("blocked", 0, map[string]any{"project": "OPS"})
	}
}
