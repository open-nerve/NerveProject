package app

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"errors"
	"net/netip"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode"
	"unicode/utf8"
)

// ClientRegistry never derives trust from a public client's display name.
// Revalidate bypasses the discovery cache before a callback or a code grant.
type ClientRegistry interface {
	Resolve(ctx context.Context, id, redirect string) (RegisteredClient, error)
	Revalidate(ctx context.Context, id, redirect, digest string) (RegisteredClient, error)
	Authenticate(ctx context.Context, id, method, secret string) (RegisteredClient, error)
}

type RegisteredClient struct {
	ID, Name, Method, Digest   string
	RedirectURIs, Scopes       []string
	Verified, Native, Multiple bool
}

// ClientRegistration is the server's policy input. Secrets are never returned
// in RegisteredClient. Native and Multiple require explicit pre-registration.
type ClientRegistration struct {
	ID           string   `json:"client_id"`
	Name         string   `json:"client_name"`
	Method       string   `json:"token_endpoint_auth_method"`
	RedirectURIs []string `json:"redirect_uris"`
	Scopes       []string `json:"scopes"`
	Native       bool     `json:"native"`
	Multiple     bool     `json:"multiple"`
	SecretSHA256 string   `json:"secret_sha256"`
}

type ClientStore interface {
	RegisterOAuthClient(ctx context.Context, c ClientRegistration, at time.Time) error
	RegisteredOAuthClient(ctx context.Context, id string) (ClientRegistration, error)
}

type ClientPolicy struct {
	Configured      []ClientRegistration
	DCRRedirectURIs []string
	Store           ClientStore
	LoadDocument    func(context.Context, string) (ClientRegistration, time.Duration, error)
	Now             func() time.Time
}

type cachedClient struct {
	value ClientRegistration
	until time.Time
}

type RegisteredClients struct {
	config        map[string]ClientRegistration
	policy        ClientPolicy
	mu            sync.Mutex
	cache         map[string]cachedClient
	forRevocation func() (*RegisteredClients, error)
}

// ErrInvalidClient is a definitive rejection. Storage and availability
// failures must not cause a client to discard an otherwise valid grant.
var ErrInvalidClient = errors.New("invalid_client")

// RevocationClients keeps registration and authorization unavailable. Only
// client authentication at the retained revocation endpoint can trigger load.
func RevocationClients(load func() (*RegisteredClients, error)) *RegisteredClients {
	// A deployment can suspend the protocol while its registration file is
	// temporarily unmounted. Cache a successful policy, never the outage.
	var mu sync.Mutex
	var active *RegisteredClients
	return &RegisteredClients{forRevocation: func() (*RegisteredClients, error) {
		mu.Lock()
		defer mu.Unlock()
		if active != nil {
			return active, nil
		}
		clients, err := load()
		if err != nil {
			return nil, err
		}
		active = clients
		return active, nil
	}}
}

func NewRegisteredClients(p ClientPolicy) (*RegisteredClients, error) {
	c := &RegisteredClients{policy: p, config: map[string]ClientRegistration{}, cache: map[string]cachedClient{}}
	for _, v := range p.Configured {
		if _, ok := c.config[v.ID]; ok || !validClient(v, true) || strings.HasPrefix(v.ID, "dcr-") || strings.ContainsAny(v.ID, "/?#:") {
			return nil, ErrInvalidClient
		}
		c.config[v.ID] = cloneRegistration(v)
	}
	for _, r := range p.DCRRedirectURIs {
		if !validURI(r, false, false) {
			return nil, ErrInvalidClient
		}
	}
	if len(p.DCRRedirectURIs) > 0 && (p.Store == nil || p.Now == nil) || p.LoadDocument != nil && p.Now == nil {
		return nil, ErrInvalidClient
	}
	c.policy.DCRRedirectURIs = slices.Clone(p.DCRRedirectURIs)
	return c, nil
}

func cloneRegistration(v ClientRegistration) ClientRegistration {
	v.RedirectURIs = slices.Clone(v.RedirectURIs)
	v.Scopes = slices.Clone(v.Scopes)
	return v
}

func validClient(v ClientRegistration, configured bool) bool {
	if len(v.ID) > 2048 || strings.TrimSpace(v.ID) == "" || strings.IndexFunc(v.ID, func(r rune) bool { return r <= 32 || r > 126 }) >= 0 ||
		strings.TrimSpace(v.Name) == "" || utf8.RuneCountInString(v.Name) > 120 || strings.IndexFunc(v.Name, func(r rune) bool { return unicode.IsControl(r) || unicode.Is(unicode.Cf, r) }) >= 0 ||
		len(v.RedirectURIs) == 0 || len(v.RedirectURIs) > 8 || !configured && (v.Native || v.Multiple || v.Method != "none") {
		return false
	}
	switch v.Method {
	case "none":
		if v.SecretSHA256 != "" {
			return false
		}
	case "client_secret_basic":
		key, err := hex.DecodeString(v.SecretSHA256)
		if err != nil || len(key) != sha256.Size || v.Native {
			return false
		}
	default:
		return false
	}
	for i, r := range v.RedirectURIs {
		if !validURI(r, v.Native, false) || slices.Contains(v.RedirectURIs[:i], r) {
			return false
		}
	}
	for i, s := range v.Scopes {
		if s != "nerve.read" && s != "nerve.collaborate" && s != "nerve.delegate" || slices.Contains(v.Scopes[:i], s) {
			return false
		}
	}
	return true
}

// A server-configured native registration alone may bind a loopback IP.
// Path, query, scheme, and the literal IP stay fixed when the port varies.
func validURI(raw string, native, metadata bool) bool {
	if len(raw) > 2048 || strings.ContainsAny(raw, "#*\\") || strings.IndexFunc(raw, func(r rune) bool { return r <= 32 || r > 126 }) >= 0 {
		return false
	}
	u, err := url.Parse(raw)
	if err != nil || u.Hostname() == "" || u.User != nil || u.Opaque != "" || u.String() != raw || strings.HasSuffix(u.Host, ":") || strings.Contains(u.Host, "%") {
		return false
	}
	if p := u.Port(); p != "" {
		if n, err := strconv.ParseUint(p, 10, 16); err != nil || n == 0 {
			return false
		}
	}
	ip, _ := netip.ParseAddr(u.Hostname())
	if native && u.Scheme == "http" && ip.IsLoopback() {
		if ip.Is4In6() {
			return false
		}
	} else if u.Scheme != "https" || ip.IsValid() && (!ip.IsGlobalUnicast() || ip.IsPrivate()) || strings.EqualFold(strings.TrimSuffix(u.Hostname(), "."), "localhost") {
		return false
	}
	if strings.ContainsAny(u.Path, "*\\\r\n") || strings.HasPrefix(u.Path, "//") {
		return false
	}
	if metadata {
		return u.Path != "" && u.Path != "/" && u.RawQuery == "" && !u.ForceQuery
	}
	q, err := url.ParseQuery(u.RawQuery)
	if err != nil {
		return false
	}
	for k, vs := range q {
		switch strings.ToLower(k) {
		case "code", "error", "iss", "state", "next", "url", "redirect", "redirect_uri", "redirect_url", "return_to", "return_url":
			return false
		}
		if len(vs) != 1 || strings.ContainsAny(vs[0], "\\\r\n*") || strings.Contains(vs[0], "//") {
			return false
		}
	}
	return true
}

func acceptsCallback(v ClientRegistration, raw string) bool {
	if !validURI(raw, v.Native, false) {
		return false
	}
	if slices.Contains(v.RedirectURIs, raw) {
		return true
	}
	if !v.Native {
		return false
	}
	u, _ := url.Parse(raw)
	if u.Scheme != "http" || u.Port() == "" {
		return false
	}
	for _, r := range v.RedirectURIs {
		base, _ := url.Parse(r)
		if base.Scheme == "http" && base.Hostname() == u.Hostname() {
			base.Host = u.Host
			if base.String() == raw {
				return true
			}
		}
	}
	return false
}

func registered(v ClientRegistration, verified bool) RegisteredClient {
	encoded, _ := json.Marshal(v)
	sum := sha256.Sum256(encoded)
	v = cloneRegistration(v)
	if len(v.Scopes) == 0 {
		v.Scopes = []string{"nerve.read", "nerve.collaborate", "nerve.delegate"}
	}
	return RegisteredClient{ID: v.ID, Name: v.Name, Method: v.Method, Digest: hex.EncodeToString(sum[:]),
		RedirectURIs: v.RedirectURIs, Scopes: v.Scopes, Native: v.Native, Multiple: v.Multiple, Verified: verified}
}

func (c *RegisteredClients) Resolve(ctx context.Context, id, redirect string) (RegisteredClient, error) {
	return c.resolve(ctx, id, redirect, "", false)
}
func (c *RegisteredClients) Revalidate(ctx context.Context, id, redirect, digest string) (RegisteredClient, error) {
	if digest == "" {
		return RegisteredClient{}, ErrInvalidClient
	}
	return c.resolve(ctx, id, redirect, digest, true)
}
func (c *RegisteredClients) resolve(ctx context.Context, id, redirect, digest string, fresh bool) (RegisteredClient, error) {
	v, err := c.lookup(ctx, id, fresh)
	if err != nil {
		return RegisteredClient{}, err
	}
	if !acceptsCallback(v, redirect) {
		return RegisteredClient{}, ErrInvalidClient
	}
	_, verified := c.config[id]
	client := registered(v, verified)
	if fresh && client.Digest != digest {
		c.mu.Lock()
		delete(c.cache, id)
		c.mu.Unlock()
		return RegisteredClient{}, ErrInvalidClient
	}
	return client, nil
}
func (c *RegisteredClients) Authenticate(ctx context.Context, id, method, secret string) (RegisteredClient, error) {
	if c.forRevocation != nil {
		active, err := c.forRevocation()
		if err != nil {
			return RegisteredClient{}, err
		}
		return active.Authenticate(ctx, id, method, secret)
	}
	v, err := c.lookup(ctx, id, true)
	if err != nil {
		return RegisteredClient{}, err
	}
	if method != v.Method {
		return RegisteredClient{}, ErrInvalidClient
	}
	if method == "client_secret_basic" {
		key, _ := hex.DecodeString(v.SecretSHA256)
		sum := sha256.Sum256([]byte(secret))
		if secret == "" || subtle.ConstantTimeCompare(key, sum[:]) != 1 {
			return RegisteredClient{}, ErrInvalidClient
		}
	} else if method != "none" || secret != "" {
		return RegisteredClient{}, ErrInvalidClient
	}
	_, verified := c.config[id]
	return registered(v, verified), nil
}

func (c *RegisteredClients) lookup(ctx context.Context, id string, fresh bool) (ClientRegistration, error) {
	if err := ctx.Err(); err != nil {
		return ClientRegistration{}, err
	}
	if v, ok := c.config[id]; ok {
		return v, nil
	}
	if strings.HasPrefix(id, "dcr-") && len(c.policy.DCRRedirectURIs) > 0 {
		v, err := c.policy.Store.RegisteredOAuthClient(ctx, id)
		if err != nil && !IsInvalidGrant(err) {
			return ClientRegistration{}, err
		}
		if err != nil || v.ID != id || !c.allowedDynamic(v) {
			return ClientRegistration{}, ErrInvalidClient
		}
		return v, nil
	}
	if c.policy.LoadDocument == nil || !validURI(id, false, true) {
		return ClientRegistration{}, ErrInvalidClient
	}
	now := c.policy.Now()
	c.mu.Lock()
	entry, hit := c.cache[id]
	if hit && !fresh && now.Before(entry.until) {
		c.mu.Unlock()
		return entry.value, nil
	}
	delete(c.cache, id)
	c.mu.Unlock()
	v, ttl, err := c.policy.LoadDocument(ctx, id)
	if err != nil {
		return ClientRegistration{}, err
	}
	if v.ID != id || !validClient(v, false) {
		return ClientRegistration{}, ErrInvalidClient
	}
	if !fresh && ttl > 0 {
		c.mu.Lock()
		if len(c.cache) >= 128 {
			clear(c.cache)
		}
		c.cache[id] = cachedClient{cloneRegistration(v), now.Add(min(ttl, 30*time.Second))}
		c.mu.Unlock()
	}
	return v, nil
}

func (c *RegisteredClients) allowedDynamic(v ClientRegistration) bool {
	if !validClient(v, false) {
		return false
	}
	for _, r := range v.RedirectURIs {
		if !slices.Contains(c.policy.DCRRedirectURIs, r) {
			return false
		}
	}
	return true
}

func (c *RegisteredClients) Register(ctx context.Context, v ClientRegistration) (RegisteredClient, error) {
	if v.ID != "" || len(c.policy.DCRRedirectURIs) == 0 {
		return RegisteredClient{}, ErrInvalidClient
	}
	v.ID = "dcr-" + rand.Text()
	if len(v.Scopes) == 0 {
		v.Scopes = []string{"nerve.read"}
	}
	if !c.allowedDynamic(v) {
		return RegisteredClient{}, ErrInvalidClient
	}
	if err := c.policy.Store.RegisterOAuthClient(ctx, v, c.policy.Now()); err != nil {
		return RegisteredClient{}, err
	}
	return registered(v, false), nil
}
