package app

import (
	"testing"
	"time"
	"uuid"
)

func TestTokenWindowAndNarrowing(t *testing.T) {
	now := time.Now()
	if _, ok := narrow("nerve.read", "nerve.delegate"); ok {
		t.Error("elevation")
	}
	if scope, ok := narrow("nerve.read nerve.collaborate", "nerve.read"); !ok || scope != "nerve.read" {
		t.Error(scope)
	}
	grant := DelegatedGrant{ID: uuid.New(), ExpiresAt: now.Add(3 * time.Minute)}
	c := DelegatedCredential{GrantID: grant.ID, FamilyID: uuid.New(), SessionID: uuid.New(), Scope: "nerve.read"}
	for _, kind := range []string{"access", "refresh"} {
		raw, row := renew(c, grant, kind, now)
		if !row.ExpiresAt.Equal(grant.ExpiresAt) || row.Kind != kind || len(raw) < 43 || len(row.Digest) != 32 || row.FamilyID != c.FamilyID {
			t.Fatal(kind, row.ExpiresAt)
		}
	}
}
