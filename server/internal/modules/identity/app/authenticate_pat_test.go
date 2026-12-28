package app_test

import (
	"bytes"
	"context"
	"errors"
	"log/slog"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/identity/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/clock/clocktest"
	"github.com/open-nerve/NerveProject/server/internal/shared"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

var tokenID = uuid.MustParse("0199a2b4-0000-7000-8000-000000000003")

// samplePAT is a token whose bytes all differ.
func samplePAT() domain.PAT {
	var p domain.PAT
	for i := range p {
		p[i] = byte(i*5 + 1)
	}
	return p
}

// newPATAuthenticate authenticates samplePAT as cred; the access tokens and
// sessions it holds are there to show that a PAT never reaches them.
func newPATAuthenticate(cred app.APITokenCredential) (*app.Authenticate, *fakeAPITokens, *fakeTokens, *fakeStore) {
	uc, tokens, access, sessions, _ := newPATAuthenticateLogging(cred)
	return uc, tokens, access, sessions
}

// newPATAuthenticateLogging is newPATAuthenticate with the buffer its JSON
// logger writes to.
func newPATAuthenticateLogging(cred app.APITokenCredential) (*app.Authenticate, *fakeAPITokens, *fakeTokens, *fakeStore, *bytes.Buffer) {
	tokens := &fakeAPITokens{log: &callLog{}, credential: cred, hash: samplePAT().Hash()}
	access, sessions, logs := newFakeTokens(), &fakeStore{}, &bytes.Buffer{}
	uc := app.NewAuthenticate(app.AuthenticateDeps{
		AccessTokens: access, Sessions: sessions, APITokens: tokens, Touch: tokens, Tx: &sharedtest.Tx{}, Clock: clocktest.At(now),
		Logger: slog.New(slog.NewJSONHandler(logs, nil)),
	})
	return uc, tokens, access, sessions, logs
}

func validToken() app.APITokenCredential {
	expires := now.Add(time.Hour)
	return app.APITokenCredential{ID: tokenID, UserID: userID, ExpiresAt: &expires, UserActive: true}
}

// A token without expires_at never expires, as Plane creates it by default;
// the tests below use one that expires in an hour.
func TestAuthenticateAPAT(t *testing.T) {
	cred := validToken()
	cred.ExpiresAt = nil
	uc, tokens, access, sessions := newPATAuthenticate(cred)

	actor, err := uc.Execute(context.Background(), samplePAT().String())

	if err != nil || actor != (shared.Actor{UserID: userID, APITokenID: tokenID}) {
		t.Errorf("Execute() = %+v, %v; want the token's account and id", actor, err)
	}
	if len(tokens.log.calls) != 1 || len(access.verifiedAt) != 0 || len(sessions.credentials) != 0 {
		t.Errorf("lookups = %q, access tokens verified %d, sessions read %d; want one lookup by hash, no JWT, no session",
			tokens.log.calls, len(access.verifiedAt), len(sessions.credentials))
	}
	// Never used before: last_used_at is written, at the clock's time.
	if want := []touch{{tokenID, now, now.Add(-time.Minute)}}; len(tokens.touches) != 1 || tokens.touches[0] != want[0] {
		t.Errorf("touches = %+v, want %+v", tokens.touches, want)
	}
}

// last_used_at is written at most once a minute (M2 design 3.5): not when it
// is less than a minute old.
func TestAuthenticateAPATTouchesAtMostOnceAMinute(t *testing.T) {
	for _, tt := range []struct {
		name    string
		used    time.Duration // before now
		touched bool
	}{
		{"used 59 seconds ago", 59 * time.Second, false},
		{"used a minute ago", time.Minute, false},
		{"used 61 seconds ago", 61 * time.Second, true},
	} {
		t.Run(tt.name, func(t *testing.T) {
			cred := validToken()
			used := now.Add(-tt.used)
			cred.LastUsedAt = &used
			uc, tokens, _, _ := newPATAuthenticate(cred)

			if _, err := uc.Execute(context.Background(), samplePAT().String()); err != nil {
				t.Fatal(err)
			}
			if got := len(tokens.touches) == 1; got != tt.touched {
				t.Errorf("touched = %v, want %v", got, tt.touched)
			}
		})
	}
}

func TestAuthenticateRejectsAPAT(t *testing.T) {
	other := uuid.MustParse("0199a2b4-0000-7000-8000-000000000009")
	tests := []struct {
		name   string
		token  string
		cred   func(*app.APITokenCredential)
		reason string
		looked bool // whether the token was looked up
	}{
		{"malformed", domain.PATPrefix + "AAAA", nil, "personal access token is malformed", false},
		{"unknown", func() string { p := samplePAT(); p[0]++; return p.String() }(), nil, "personal access token does not exist", true},
		{"revoked", "", func(c *app.APITokenCredential) { c.Revoked = true }, "personal access token is revoked", true},
		{"expiring now", "", func(c *app.APITokenCredential) { c.ExpiresAt = &now }, "personal access token has expired", true},
		{"of a deactivated account", "", func(c *app.APITokenCredential) { c.UserActive = false }, "account is deactivated", true},
		{"of another account", "", func(c *app.APITokenCredential) { c.UserID = other }, "", true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			cred := validToken()
			if tt.cred != nil {
				tt.cred(&cred)
			}
			uc, tokens, _, _ := newPATAuthenticate(cred)
			token := tt.token
			if token == "" {
				token = samplePAT().String()
			}

			actor, err := uc.Execute(context.Background(), token)

			if tt.reason == "" {
				// A token authenticates its own account, whichever that is.
				if err != nil || actor.UserID != other {
					t.Errorf("Execute() = %+v, %v; want the token's own account", actor, err)
				}
				return
			}
			var se *shared.Error
			if !errors.As(err, &se) || se.ProblemStatus() != 401 || err.Error() != "Authentication is required.: "+tt.reason {
				t.Errorf("Execute() = %v, want 401 because %s", err, tt.reason)
			}
			if looked := len(tokens.log.calls) > 0; looked != tt.looked || len(tokens.touches) != 0 {
				t.Errorf("looked up %v, touched %d; want looked up %v, never touched", looked, len(tokens.touches), tt.looked)
			}
		})
	}
}

// A token that cannot be read is an internal fault, not a 401.
func TestAuthenticateAPATDatabaseFailureIsNot401(t *testing.T) {
	boom := errors.New("connection refused")
	uc, tokens, _, _ := newPATAuthenticate(validToken())
	tokens.readErr = boom

	_, err := uc.Execute(context.Background(), samplePAT().String())

	var se *shared.Error
	if !errors.Is(err, boom) || errors.As(err, &se) {
		t.Errorf("Execute() = %v, want the database error, not a problem", err)
	}
}

// last_used_at is best effort (M2 design 3.6): a write that fails is a warning
// with the token's id and the error, never the token, and the token still
// authenticates.
func TestAuthenticateAPATWhoseLastUsedIsNotWritten(t *testing.T) {
	uc, tokens, _, _, logs := newPATAuthenticateLogging(validToken())
	tokens.touchErr = errors.New("connection refused")

	actor, err := uc.Execute(context.Background(), samplePAT().String())

	if err != nil || actor != (shared.Actor{UserID: userID, APITokenID: tokenID}) || len(tokens.touches) != 1 {
		t.Errorf("Execute() = %+v, %v after %d touches; want the token's account after one", actor, err, len(tokens.touches))
	}
	out := logs.String()
	if !strings.Contains(out, `"level":"WARN","msg":"API token last_used_at not written","token_id":"`+tokenID.String()+`","error":"connection refused"`) {
		t.Errorf("logs = %s, want the warning with token_id and the error", out)
	}
	pat := samplePAT()
	assertNoSecret(t, out, "token", []byte(pat.String()))
	assertNoSecret(t, out, "token bytes", pat[:])
}
