package httpadapter_test

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/audit/app"
	"github.com/open-nerve/NerveProject/server/internal/platform/clock/clocktest"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
)

type historyRows struct{}

func (historyRows) HasHistory(_ context.Context, actor, connection uuid.UUID, _ time.Time) (bool, error) {
	return actor == aliceID && connection == tokenID, nil
}

func (historyRows) ListHistory(_ context.Context, q app.HistoryQuery) ([]app.HistoryEvent, error) {
	if q.Actor != aliceID || q.Since.After(logged) {
		return nil, nil
	}
	return []app.HistoryEvent{{ID: uuid.NewV7(), Connection: tokenID, CreatedAt: logged, Kind: "delegation", Event: "disconnect"}}, nil
}

func TestConnectionHistory(t *testing.T) {
	h := serverWithHistory(t, &fakeList{}, app.NewHistory(historyRows{}, clocktest.At(logged), 30*24*time.Hour))
	for _, c := range []struct {
		query  string
		status int
	}{{"", 200}, {"?connection_id=" + tokenID.String(), 200}, {"?connection_id=" + aliceID.String(), 403}, {"?limit=101", 422}, {"?cursor=not-a-cursor", 400},
		{"?since=December", 422}, {"?since=2027-01-01T00:00:00Z&until=2026-12-08T10:00:00Z", 422}} {
		req := httptest.NewRequest(http.MethodGet, "/api/v0/me/connection-history"+c.query, nil)
		req.Header.Set("Authorization", "Bearer alice")
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		res := rec.Result()
		apitest.Load(t).CheckResponse(t, req, res)
		if res.StatusCode != c.status || res.Header.Get("Cache-Control") != "no-store" {
			t.Fatalf("history status=%d, want=%d and no-store", res.StatusCode, c.status)
		}
		if c.status == 200 {
			var page struct {
				Data []struct{ Event string }
				Next *string `json:"next_cursor"`
			}
			if err := json.NewDecoder(res.Body).Decode(&page); err != nil || len(page.Data) != 1 || page.Data[0].Event != "disconnect" || page.Next != nil {
				t.Error("wrong page", err)
			}
		}
		_ = res.Body.Close()
	}
}
