package bootstrap

import (
	"context"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
)

// During suspension the revoke endpoint loads client policy only on demand.
// A temporarily missing mount must not disable revocation until another restart.
func TestOAuthDisabledRevokeRecoversAfterRegistrationOutage(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	code := e.issue(t, "public", true)
	pair := readExchange(t, e.post("token", code.form(), ""), 200, "")
	form := url.Values{"client_id": {"public"}, "token": {pair.Refresh}}
	registered := e.cfg.MCP.ClientsFile
	e.cfg.MCP.Enabled = false
	e.cfg.MCP.ClientsFile = filepath.Join(t.TempDir(), "unavailable.json")
	e.restart(t)
	unavailable := e.post("revoke", form, "")
	if unavailable.Code != 503 || unavailable.Header().Get("WWW-Authenticate") != "" || unavailable.Body.String() != `{"error":"temporarily_unavailable"}` {
		t.Fatal("registration outage was not reported as a temporary failure", unavailable.Code)
	}
	if err := os.Rename(registered, e.cfg.MCP.ClientsFile); err != nil {
		t.Fatal(err)
	}
	recovered := e.post("revoke", form, "")
	if recovered.Code != 200 || recovered.Body.Len() != 0 {
		t.Fatal("revocation still unavailable after registration returned", recovered.Code)
	}
	e.cfg.MCP.Enabled = true
	e.restart(t)
	e.access(t, pair.Access, false)
	readExchange(t, e.post("token", refreshForm(pair.Refresh), ""), 400, "invalid_grant")
}

type slowOAuthTargets struct {
	identity.ConsentTargets
	lookups atomic.Int32
	skip    int32
	after   func()
}

func (s *slowOAuthTargets) ListConsentTargets(ctx context.Context, user uuid.UUID, scope string) ([]identity.ConsentWorkspace, []identity.ConsentRight, error) {
	workspaces, rights, err := s.ConsentTargets.ListConsentTargets(ctx, user, scope)
	if err == nil && s.lookups.Add(1) == s.skip+1 {
		s.after()
	}
	return workspaces, rights, err
}

func TestOAuthReadRecheckDuringTargetLookup(t *testing.T) {
	t.Parallel()
	for _, event := range []string{"expired", "revoked"} {
		t.Run(event, func(t *testing.T) {
			e := newExchangeRig(t)
			code := e.issue(t, "public", true)
			pair := readExchange(t, e.post("token", code.form(), ""), 200, "")
			initial, err := e.service.Access(t.Context(), pair.Access)
			if err != nil {
				t.Fatal(err)
			}
			e.clock.Advance(10*time.Minute - time.Second)
			e.service.Targets = &slowOAuthTargets{ConsentTargets: e.service.Targets, after: func() {
				if event == "expired" {
					e.clock.Advance(time.Second)
					return
				}
				if r := e.post("revoke", url.Values{"client_id": {"public"}, "token": {pair.Refresh}}, ""); r.Code != 200 {
					t.Fatal("revoke", r.Code)
				}
			}}
			got, err := e.service.RevalidateRead(t.Context(), initial)
			if !identity.IsInvalidGrant(err) || got.Grant.ID != uuid.Nil() {
				t.Fatal("released a stale result after the grant or access ended", err)
			}
		})
	}
}

func TestOAuthExpiryDuringTargetLookup(t *testing.T) {
	t.Parallel()
	for _, kind := range []string{"code", "access", "refresh"} {
		t.Run(kind, func(t *testing.T) {
			e := newExchangeRig(t)
			code := e.issue(t, "public", true)
			form := code.form()
			advance := time.Minute
			access := ""
			if kind != "code" {
				pair := readExchange(t, e.post("token", form, ""), 200, "")
				form = refreshForm(pair.Refresh)
				access = pair.Access
				advance = 7 * 24 * time.Hour
				if kind == "access" {
					advance = 10 * time.Minute
				}
			}
			e.clock.Advance(advance - time.Second)
			e.service.Targets = &slowOAuthTargets{ConsentTargets: e.service.Targets, after: func() { e.clock.Advance(time.Second) }}
			if kind == "access" {
				e.access(t, access, false)
			} else {
				readExchange(t, e.post("token", form, ""), 400, "invalid_grant")
			}
			want := 1
			if kind != "code" {
				want = 3
			}
			var issued int
			var untouched bool
			err := e.world.pool.QueryRow(t.Context(), `SELECT
				(SELECT count(*) FROM oauth_credentials WHERE grant_id=g.id),
				g.last_used_at IS NULL AND NOT EXISTS(SELECT FROM oauth_credentials
					WHERE grant_id=g.id AND kind=$2 AND consumed_at IS NOT NULL)
				FROM oauth_grants g WHERE g.id=$1`, code.grant, kind).Scan(&issued, &untouched)
			if err != nil || issued != want || !untouched {
				t.Fatal("expiry changed the grant or issued credentials", err, issued, untouched)
			}
		})
	}
}

// The first lookup authenticates the request. Revoke during the second,
// after the response is serialized, to exercise the actual release check.
func TestOAuthRevokedBeforeHTTPRelease(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	targets := e.service.Targets
	for _, version := range []string{"2025-11-25", "2026-07-28"} {
		e.service.Targets = targets
		code := e.issue(t, "public", true)
		pair := readExchange(t, e.post("token", code.form(), ""), 200, "")
		slow := &slowOAuthTargets{ConsentTargets: targets, skip: 1, after: func() {
			if r := e.post("revoke", url.Values{"client_id": {"public"}, "token": {pair.Refresh}}, ""); r.Code != 200 {
				t.Fatal("revoke", r.Code)
			}
		}}
		e.service.Targets = slow
		r := listingFrame(t, e.router, pair.Access, version, "")
		if slow.lookups.Load() != 2 || r.Code != 401 || !strings.Contains(r.Header().Get("WWW-Authenticate"), `error="invalid_token"`) ||
			strings.Contains(r.Body.String(), "tools") || r.Header().Get("Cache-Control") != "no-store" {
			t.Fatal("revocation did not withhold the directory", version, r.Code, slow.lookups.Load())
		}
	}
}
