package bootstrap

import (
	"net/http"
	"net/url"
	"slices"
	"strings"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver"
)

type protocolEndpoint struct {
	method  string
	handler http.Handler
}

// mountOAuth reserves these trees even when disabled. A POST containing a
// credential must never be redirected to another path or reach the UI.
func mountOAuth(router *httpserver.Router, c composition, clients *identity.Clients, authorize, token, revoke, mcp http.Handler) {
	cfg := c.cfg.MCP
	origin, err := url.Parse(cfg.PublicURL)
	if err != nil {
		origin = &url.URL{}
	}
	dcr := len(cfg.DCRRedirectURIs) > 0
	metadata := identity.Discovery(cfg.PublicURL, cfg.CIMD, dcr)
	endpoints := map[string]protocolEndpoint{}
	limits := httpserver.ProtocolLimits{
		Logger: c.logger, TrustedProxies: c.cfg.Server.TrustedProxies, IPv6PrefixLen: c.cfg.RateLimit.IPv6PrefixLen,
		Timeout: c.cfg.Server.RequestTimeout, MaxBodyBytes: c.cfg.Server.MaxBodyBytes,
		Bucket: bucket(c.limiter, "oauth_anonymous", c.cfg.RateLimit.Anonymous),
	}
	if cfg.Enabled {
		for _, path := range []string{"/.well-known/oauth-protected-resource", "/.well-known/oauth-protected-resource/api/mcp", "/.well-known/oauth-authorization-server"} {
			endpoints[path] = protocolEndpoint{http.MethodGet, metadata}
		}
		endpoints["/api/oauth/authorize"] = protocolEndpoint{http.MethodGet, authorize}
		endpoints["/api/oauth/token"] = protocolEndpoint{http.MethodPost, token}
		if dcr {
			registration := limits
			registration.Bucket = bucket(c.limiter, "oauth_register", c.cfg.RateLimit.RegisterIP)
			endpoints["/api/oauth/register"] = protocolEndpoint{http.MethodPost, registration.Wrap(identity.RegisterClient(clients))}
		}
		endpoints["/api/mcp"] = protocolEndpoint{http.MethodPost, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if mcp == nil || !httpserver.HasBearer(r) {
				identity.Challenge(w, cfg.PublicURL)
				return
			}
			mcp.ServeHTTP(w, r)
		})}
	}
	if cfg.PublicURL != "" {
		endpoints["/api/oauth/revoke"] = protocolEndpoint{http.MethodPost, revoke}
	}
	dispatch := limits.Wrap(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		ep := endpoints[r.URL.Path]
		if ep.handler == nil || r.URL.EscapedPath() != r.URL.Path {
			w.WriteHeader(http.StatusNotFound)
			return
		}
		if origin.Host == "" || !strings.EqualFold(r.Host, origin.Host) {
			w.WriteHeader(http.StatusForbidden)
			return
		}
		if len(r.Header.Values("Origin")) > 0 {
			o := r.Header.Get("Origin")
			if len(r.Header.Values("Origin")) != 1 || o == "" || o != cfg.PublicURL && !slices.Contains(cfg.TrustedOrigins, o) {
				w.WriteHeader(http.StatusForbidden)
				return
			}
			w.Header().Set("Access-Control-Allow-Origin", o)
			w.Header().Add("Vary", "Origin")
			w.Header().Set("Access-Control-Expose-Headers", "WWW-Authenticate, Retry-After, MCP-Protocol-Version")
			if r.Method == http.MethodOptions && r.Header.Get("Access-Control-Request-Method") == ep.method {
				w.Header().Set("Access-Control-Allow-Methods", ep.method)
				w.Header().Set("Access-Control-Allow-Headers", "Authorization, Content-Type, Accept, MCP-Protocol-Version, Mcp-Method, Mcp-Name")
				w.WriteHeader(http.StatusNoContent)
				return
			}
		}
		if r.Method != ep.method {
			w.Header().Set("Allow", ep.method)
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		ep.handler.ServeHTTP(w, r)
	}))
	protected := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Referrer-Policy", "no-referrer")
		dispatch.ServeHTTP(w, r)
	})
	for _, root := range []string{"/api/mcp", "/api/oauth", "/.well-known"} {
		router.RejectPathRedirects(root)
		router.Handle(root, protected)
		router.Handle(root+"/", protected)
	}
}
