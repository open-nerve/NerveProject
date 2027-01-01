package app

import (
	"strings"
	"testing"
	"time"
	"uuid"
)

func TestWebhookDestinationIsPrivateAndBound(t *testing.T) {
	q := querySample(t)
	id := uuid.NewV7()
	raw := "https://notify.private.example.invalid/use/DO-NOT-PRINT?pass=private"
	token, expires := q.SealDestination("update", id, "frozen", raw)
	if strings.Contains(token, "private") || token == "" || !expires.After(q.Now) {
		t.Fatal("bad destination reference")
	}
	if got, ok := q.OpenDestination(token, "update", id, "frozen"); !ok || got != raw {
		t.Fatal("destination lost")
	}
	for _, change := range []func(*Query){
		func(q *Query) { q.User = uuid.NewV7() }, func(q *Query) { q.Grant = uuid.NewV7() },
		func(q *Query) { q.Version++ }, func(q *Query) { q.Epoch++ }, func(q *Query) { q.Now = expires.Add(time.Second) },
	} {
		other := q
		change(&other)
		if _, ok := other.OpenDestination(token, "update", id, "frozen"); ok {
			t.Fatal("foreign or expired reference opened")
		}
	}
	if _, ok := q.OpenDestination(token, "create", id, "frozen"); ok {
		t.Fatal("substituted action")
	}
	if _, ok := q.OpenDestination(token, "update", id, "different"); ok {
		t.Fatal("stale destination")
	}
	if _, ok := q.OpenDestination(token, "update", uuid.NewV7(), "frozen"); ok {
		t.Fatal("different hook")
	}
	if _, ok := q.OpenDestination(raw, "update", id, "frozen"); ok {
		t.Fatal("accepted raw URL")
	}
}
