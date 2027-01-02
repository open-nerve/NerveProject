package bootstrap

import "testing"

func TestMCPNotificationContinuationKeepsLocalFilterGrants(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	side := createdProject(t, w.contract, w.base, w.tokens["alice"], "acme", "Side", "SIDE")
	seedInbox(t, e, "all", 3, side)
	seedInbox(t, e, "all", 12, w.web)
	d := e.delegateIssues(t, "alice", nil)
	a, err := d.service.Access(t.Context(), d.token)
	if err != nil {
		t.Fatal(err)
	}
	inboxSQL(t, e, "UPDATE oauth_project_limits SET rights=array_remove(rights,'N.inbox:read') WHERE grant_id=$1 AND project_id=$2", a.Grant.ID, side)
	for _, tc := range []struct {
		first planArgs
		count int
	}{{planArgs{"read": false}, 12}, {planArgs{}, 15}} {
		args := tc.first
		seen := 0
		for page := 0; page < 10; page++ {
			answer, _, _ := mcpToolHTTP(t, e.router, d.token, "2026-07-28", "get_notifications", args)
			if answer["status"] != "ok" {
				t.Fatal("notification page failed", page, answer["code"])
			}
			data := answer["data"].(planArgs)
			got := data["unread"].(planArgs)["all"]
			if got != float64(tc.count) {
				t.Errorf("page %d unread=%v, want %d", page, got, tc.count)
			}
			seen += len(data["items"].([]any))
			if answer["next"] == nil {
				break
			}
			args = answer["next"].(planArgs)["arguments"].(planArgs)
		}
		if seen != tc.count {
			t.Errorf("received %d items, want %d", seen, tc.count)
		}
	}
}
