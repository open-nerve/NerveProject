// Package delegation implements the protocol-only HTTP boundary of identity.
package delegation

import (
	"context"
	"encoding/json/v2"
	"errors"
	"io"
	"mime"
	"net/http"
	"net/url"
	"os"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity/app"
	"github.com/open-nerve/NerveProject/server/internal/platform/outbound"
)

var errClient = app.ErrInvalidClient
var errClientUnavailable = errors.New("client metadata unavailable")

// ClientCredentials separates transport parsing from registered-method
// authentication. Never mix a form secret, identifier and Basic credentials.
func ClientCredentials(r *http.Request, q url.Values) (id, method, secret string, err error) {
	if q.Has("client_secret") || q.Has("client_assertion") || q.Has("client_assertion_type") || len(r.Header.Values("Authorization")) > 1 {
		return "", "", "", errClient
	}
	if len(r.Header.Values("Authorization")) == 0 {
		if len(q["client_id"]) != 1 || q.Get("client_id") == "" {
			return "", "", "", errClient
		}
		return q.Get("client_id"), "none", "", nil
	}
	user, password, ok := r.BasicAuth()
	if !ok || q.Has("client_id") {
		return "", "", "", errClient
	}
	id, e1 := url.QueryUnescape(user)
	secret, e2 := url.QueryUnescape(password)
	if e1 != nil || e2 != nil || !utf8.ValidString(id) || !utf8.ValidString(secret) || id == "" || secret == "" {
		return "", "", "", errClient
	}
	return id, "client_secret_basic", secret, nil
}

func LoadConfiguredClients(path string) ([]app.ClientRegistration, error) {
	if path == "" {
		return nil, nil
	}
	f, err := os.Open(path) //nolint:gosec // Operator-configured file path, never request input.
	if err != nil {
		return nil, errClient
	}
	defer func() { _ = f.Close() }()
	data, err := io.ReadAll(io.LimitReader(f, 1<<20+1))
	var c []app.ClientRegistration
	if err != nil || len(data) > 1<<20 || json.Unmarshal(data, &c, json.RejectUnknownMembers(true)) != nil || len(c) == 0 {
		return nil, errClient
	}
	return c, nil
}

type documentSource interface {
	GetNoRedirect(context.Context, string, outbound.Limits) (outbound.Response, error)
}

type clientMetadata struct {
	ID          string   `json:"client_id,omitzero"`
	Name        string   `json:"client_name"`
	Method      string   `json:"token_endpoint_auth_method"`
	Redirects   []string `json:"redirect_uris"`
	Scope       string   `json:"scope,omitzero"`
	Grants      []string `json:"grant_types,omitzero"`
	Responses   []string `json:"response_types,omitzero"`
	Application string   `json:"application_type,omitzero"`
}

func (d clientMetadata) registration() (app.ClientRegistration, error) {
	if d.Method == "" {
		d.Method = "none"
	}
	if d.Method != "none" || d.Application != "" && d.Application != "web" && d.Application != "native" ||
		d.Responses != nil && !slices.Equal(d.Responses, []string{"code"}) ||
		d.Grants != nil && (!slices.Contains(d.Grants, "authorization_code") || len(d.Grants) > 2 || len(d.Grants) == 2 && !slices.Contains(d.Grants, "refresh_token")) {
		return app.ClientRegistration{}, errClient
	}
	var scopes []string
	if d.Scope != "" {
		scopes = strings.Split(d.Scope, " ")
	}
	return app.ClientRegistration{ID: d.ID, Name: d.Name, Method: d.Method, RedirectURIs: d.Redirects, Scopes: scopes,
		Native: false, Multiple: false, SecretSHA256: ""}, nil
}

// DocumentLoader performs a public, unauthenticated GET. Only callers of
// app.RegisteredClients supply a validated metadata URL. No metadata links,
// logos, keys, or other URLs are dereferenced.
func DocumentLoader(fetch documentSource) func(context.Context, string) (app.ClientRegistration, time.Duration, error) {
	const budget = 64 << 10
	return func(ctx context.Context, id string) (app.ClientRegistration, time.Duration, error) {
		r, err := fetch.GetNoRedirect(ctx, id, outbound.Limits{ConnectTimeout: time.Second, Timeout: 3 * time.Second, MaxBytes: budget})
		if errors.Is(err, outbound.ErrTimeout) || errors.Is(err, context.DeadlineExceeded) {
			return app.ClientRegistration{}, 0, context.DeadlineExceeded
		}
		if errors.Is(err, outbound.ErrUnreachable) || errors.Is(err, outbound.ErrUnresolvable) ||
			r.StatusCode >= 500 || r.StatusCode == http.StatusTooManyRequests || r.StatusCode == http.StatusRequestTimeout {
			return app.ClientRegistration{}, 0, errClientUnavailable
		}
		kind, _, parseErr := mime.ParseMediaType(r.ContentType)
		var doc clientMetadata
		if err != nil || parseErr != nil || kind != "application/json" || r.StatusCode != 200 || r.FinalURL != id || len(r.Body) > budget || json.Unmarshal(r.Body, &doc) != nil || doc.ID != id {
			return app.ClientRegistration{}, 0, errClient
		}
		v, err := doc.registration()
		return v, cacheDuration(r.CacheControl), err
	}
}

func cacheDuration(header string) time.Duration {
	var ttl time.Duration
	for raw := range strings.SplitSeq(strings.ToLower(header), ",") {
		name, value, _ := strings.Cut(strings.TrimSpace(raw), "=")
		switch name {
		case "private", "no-cache", "no-store":
			return 0
		case "max-age":
			n, err := strconv.ParseUint(value, 10, 32)
			if err != nil || ttl != 0 || n == 0 {
				return 0
			}
			ttl = time.Duration(min(n, 30)) * time.Second
		}
	}
	return ttl
}
