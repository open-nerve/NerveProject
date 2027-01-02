package mcp

import (
	"net/url"
	"reflect"
	"strings"
	"testing"
)

type oauthSample struct {
	Challenge, Authorize, Token, Success, Rejected string
	Resource, Discovery, Client                    map[string]any
	TokenError                                     map[string]string
}

const (
	issuer   = "https://nerve.example.com"
	resource = issuer + "/api/mcp"
	clientID = "https://client.example.org/mcp-client.json"
	callback = "https://client.example.org/complete"
)

func TestDiscoveryAndCallbacks(t *testing.T) {
	var s oauthSample
	readFixture(t, "oauth", &s)
	if s.Challenge != `Bearer resource_metadata="https://nerve.example.com/.well-known/oauth-protected-resource/api/mcp", scope="nerve.delegate"` {
		t.Fatal(s.Challenge)
	}
	if !reflect.DeepEqual(s.Resource, map[string]any{
		"resource": resource, "authorization_servers": []any{issuer}, "scopes_supported": []any{"nerve.read", "nerve.collaborate", "nerve.delegate"}, "bearer_methods_supported": []any{"header"},
	}) {
		t.Fatal(s.Resource)
	}
	if !reflect.DeepEqual(s.Discovery, map[string]any{
		"issuer": issuer, "authorization_endpoint": issuer + "/api/oauth/authorize", "token_endpoint": issuer + "/api/oauth/token", "revocation_endpoint": issuer + "/api/oauth/revoke",
		"response_types_supported": []any{"code"}, "grant_types_supported": []any{"authorization_code", "refresh_token"}, "token_endpoint_auth_methods_supported": []any{"none", "client_secret_basic"},
		"code_challenge_methods_supported": []any{"S256"}, "authorization_response_iss_parameter_supported": true, "client_id_metadata_document_supported": true,
	}) {
		t.Fatal(s.Discovery)
	}
	if !reflect.DeepEqual(s.TokenError, map[string]string{"error": "invalid_grant"}) {
		t.Fatal("leaky token error")
	}
	if s.Client["client_id"] != clientID || s.Client["client_name"] == "" || !reflect.DeepEqual(s.Client["redirect_uris"], []any{callback}) || s.Client["token_endpoint_auth_method"] != "none" {
		t.Fatal(s.Client)
	}
	// Simulate a public client pinned to the issuer and callback chosen before authorization.
	valid := func(raw, key, value string) bool {
		u, err := url.Parse(raw)
		if err != nil || u.Fragment != "" {
			return false
		}
		q, err := url.ParseQuery(u.RawQuery)
		u.RawQuery = ""
		return err == nil && u.String() == callback && reflect.DeepEqual(q, url.Values{"iss": {issuer}, "state": {"fixture-state"}, key: {value}})
	}
	for _, tc := range []struct{ raw, key, value string }{{s.Success, "code", "fixture-code"}, {s.Rejected, "error", "access_denied"}} {
		if !valid(tc.raw, tc.key, tc.value) {
			t.Fatal(tc.raw)
		}
		for _, raw := range []string{strings.Replace(tc.raw, "nerve.example.com", "other.example.com", 1), strings.Replace(tc.raw, "fixture-state", "other", 1), strings.Replace(tc.raw, "iss=", "missing=", 1), tc.raw + "&iss=other", tc.raw + "&code=other", tc.raw + "#bad"} {
			if valid(raw, tc.key, tc.value) {
				t.Fatalf("accepted %s", raw)
			}
		}
	}
}

func TestOAuthRequests(t *testing.T) {
	var s oauthSample
	readFixture(t, "oauth", &s)
	b := Binding{ClientID: clientID, RedirectURI: callback, Resource: resource}
	parse := func(raw string) url.Values {
		q, err := ParseForm(raw)
		if err != nil {
			t.Fatal(err)
		}
		return q
	}
	q := parse(s.Authorize)
	token := parse(s.Token)
	if !b.ValidAuthorization(q) || q.Get("state") != "fixture-state" || q.Get("scope") != "nerve.delegate" {
		t.Fatal("authorization request failed")
	}
	challenge := q.Get("code_challenge")
	if !b.ValidExchange(token, challenge) || token.Get("code") != "fixture-code" {
		t.Fatal("token request failed")
	}
	if !b.ValidExchange(parse(s.Token+"&redirect_uri="+url.QueryEscape(callback)), challenge) {
		t.Fatal("legacy redirect must match")
	}
	for _, raw := range []string{s.Authorize, s.Token} {
		for key := range parse(raw) {
			if _, err := ParseForm(raw + "&" + key + "=other"); err == nil {
				t.Fatalf("accepted duplicate %s", key)
			}
		}
	}
	for _, bad := range []string{"resource=%ZZ", "resource=%ff", "client_id=x&%63lient_id=y", "client_id=a;b"} {
		if _, err := ParseForm(bad); err == nil {
			t.Errorf("accepted %s", bad)
		}
	}
	for key, val := range map[string]string{
		"response_type": "token", "client_id": "other", "redirect_uri": callback + "/", "resource": resource + "/", "code_challenge_method": "plain", "code_challenge": "bad",
	} {
		changed := parse(s.Authorize)
		changed.Set(key, val)
		if b.ValidAuthorization(changed) {
			t.Errorf("accepted wrong %s", key)
		}
		changed.Del(key)
		if b.ValidAuthorization(changed) {
			t.Errorf("accepted missing %s", key)
		}
	}
	if b.ValidAuthorization(parse(strings.ReplaceAll(s.Authorize, "code_challenge", "challenge"))) {
		t.Fatal("accepted abbreviated PKCE fields")
	}
	for key, val := range map[string]string{"grant_type": "password", "client_id": "other", "redirect_uri": callback + "/", "resource": resource + "/", "code_verifier": strings.Repeat("a", 43), "code": ""} {
		changed := parse(s.Token)
		changed.Set(key, val)
		if b.ValidExchange(changed, challenge) {
			t.Errorf("accepted wrong %s", key)
		}
	}
	for _, verifier := range []string{strings.Repeat("a", 42), strings.Repeat("a", 129), strings.Repeat("!", 43)} {
		if ValidVerifier(verifier) {
			t.Fatal("invalid verifier")
		}
	}
	for _, method := range []string{"", "client_secret_post", "private_key_jwt", "tls_client_auth"} {
		if SupportedAuthMethod(method) {
			t.Fatalf("accepted %q", method)
		}
	}
	if !SupportedAuthMethod("none") || !SupportedAuthMethod("client_secret_basic") {
		t.Fatal("missing auth method")
	}
}
