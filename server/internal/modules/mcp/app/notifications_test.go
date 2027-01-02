package app

import (
	"context"
	"fmt"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/domain"
)

func TestMCPNotificationConsumesOnlyReturnedRows(t *testing.T) {
	q := querySample(t)
	q.Tool, q.Right = "get_notifications", "N.inbox"
	q.Projects[0].Keys = domain.PersonalCatalog().Choices()
	q.Catalog = domain.PersonalCatalog().Project(q.Projects[0].Keys, false)
	rows := map[string][]InboxItem{}
	at := q.Now.Truncate(time.Second)
	for i := 40; i >= 1; i-- {
		id, _ := uuid.Parse(fmt.Sprintf("00000000-0000-7000-8000-%012d", i))
		tab := "all"
		if i%2 == 0 {
			tab = "mentions"
		}
		rows[tab] = append(rows[tab], InboxItem{ID: id, Project: q.Projects[0].ID, At: at, After: id.String(), Key: fmt.Sprintf("WEB-%d", i), Title: "topic"})
	}
	read := func(_ context.Context, tab string, f InboxFilter, cursor string, limit int) ([]InboxItem, bool, error) {
		var out []InboxItem
		for _, v := range rows[tab] {
			if cursor == "" || v.After < cursor {
				out = append(out, v)
			}
		}
		return out[:min(limit, len(out))], len(out) > limit, nil
	}
	next := 40
	for page := 1; page <= 40; page++ {
		a, err := Notifications(t.Context(), q, [2]int{21, 19}, read)
		if err != nil || a.Status != "ok" {
			t.Fatal("page", page, err, a.Code)
		}
		for _, item := range a.Data["items"].([]object) {
			if item["key"] != fmt.Sprintf("WEB-%d", next) {
				t.Fatalf("skipped or repeated interleaved item %d", next)
			}
			next--
		}
		if a.Next == nil {
			break
		}
		q.Args = a.Next.Arguments
		if page == 1 {
			other := q
			other.Version++
			if bad, _ := Notifications(t.Context(), other, [2]int{}, read); bad.Status == "ok" {
				t.Fatal("cross grant continuation")
			}
			other = q
			other.Args = object{"cursor": q.Args["cursor"], "read": true}
			if bad, _ := Notifications(t.Context(), other, [2]int{}, read); bad.Status == "ok" {
				t.Fatal("changed filter on continuation")
			}
		}
	}
	if next != 0 {
		t.Fatal("remaining", next)
	}
}
