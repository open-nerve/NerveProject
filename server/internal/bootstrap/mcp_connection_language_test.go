package bootstrap

import (
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

func TestMCPConnectionDetailsFollowToolLanguage(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	a := shared.Actor{UserID: w.ids["alice"], SessionID: uuid.NewV7()}
	insertSession(t, w.pool, a.SessionID, a.UserID, e.clock.Now().Add(time.Hour))
	ctx := shared.WithActor(t.Context(), a)
	token := e.issuedToken(t, a.UserID, w.acme, "nerve.delegate", false)
	var previous string
	for _, language := range []string{"zh-CN", "en"} {
		if _, err := w.pool.Exec(ctx, "UPDATE profiles SET language=$1 WHERE user_id=$2", language, a.UserID); err != nil {
			t.Fatal(err)
		}
		access, err := e.service.Access(ctx, token)
		if err != nil || access.Language != language {
			t.Fatal("account language unavailable", err)
		}
		rows, err := e.service.Connections(ctx)
		if err != nil || len(rows) != 1 {
			t.Fatal("connections", err)
		}
		q, err := e.composition.toolQuery(access)
		if err != nil {
			t.Fatal(err)
		}
		cards, next, ok := q.Cards("", 100)
		if !ok || next != "" || len(cards) == 0 || len(cards) != len(rows[0].Tools) {
			t.Fatal("connection tool count mismatch")
		}
		for i, tool := range rows[0].Tools {
			if cards[i]["name"] != tool.Name || cards[i]["description"] != tool.Description {
				t.Fatalf("%s connection details disagree on %s", language, tool.Name)
			}
		}
		if rows[0].Tools[0].Description == previous {
			t.Fatal("stale tool description")
		}
		previous = rows[0].Tools[0].Description
	}
}
