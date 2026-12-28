package httpserver

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"net/netip"
	"slices"
	"strings"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/bodyshape"
)

// Authenticator checks a bearer token (M2 design 3.6). The identity module
// implements it; the platform does not know what an account is.
type Authenticator interface {
	// Authenticate returns a context carrying the caller, and the caller's
	// rate-limit key (session:<id> or pat:<id>). An invalid token is an
	// error with ProblemStatus() 401; for a token that is valid but for its
	// expiry, the error also has ExpiredCredential() true. Any other error
	// is an internal fault.
	Authenticate(ctx context.Context, token string) (context.Context, string, error)
}

// expiredCredential is optional on the 401 error of an Authenticator: a
// validly signed access token whose exp has passed is the client's normal
// cue to refresh, and does not count as a failure.
type expiredCredential interface {
	ExpiredCredential() bool
}

// APIConfig is what the platform's per-route middlewares need.
type APIConfig struct {
	Logger        *slog.Logger
	Authenticator Authenticator
	// PublicOperations are the route patterns that need no token, e.g.
	// "POST /api/v0/auth/register": the union of every module's list.
	PublicOperations []string
	MaxBodyBytes     int64          // server.max_body_bytes
	RequestTimeout   time.Duration  // server.request_timeout
	TrustedProxies   []netip.Prefix // server.trusted_proxies
	IPv6PrefixLen    int            // ratelimit.ipv6_prefix_len
	// The rate-limit buckets of the platform (M2 design 3.10).
	Anonymous     Limiter // ratelimit.anonymous: public operations, by client IP
	Authenticated Limiter // ratelimit.authenticated: the rest, by credential
	AuthFailure   Limiter // ratelimit.auth_failure: the gate before authentication, by client IP
	// Calls takes every call that reaches the call log's hook; optional:
	// nil, and the hook is not there (M8 P3a spec R10).
	Calls CallRecorder
	// Answer gives an error of a request that is no ProblemError the one it is
	// to be answered with, itself with it for the log, and returns any other as
	// it is; optional. It is for what any request can fail of, whichever
	// module's it is and before it is any's: the credential's read too.
	Answer func(err error) error
}

// API is what the platform hands to every module's HTTP adapter: the error
// mapping for the generated code, and the per-route middlewares.
type API struct {
	Errors         APIErrors
	logger         *slog.Logger
	authenticator  Authenticator
	public         map[string]bool
	maxBodyBytes   int64
	requestTimeout time.Duration
	clients        *clientIPs
	anonymous      Limiter
	authenticated  Limiter
	authFailure    Limiter
	calls          CallRecorder
}

// NewAPI returns the API value for cfg; every dependency of cfg is required
// but Calls and Answer, and IPv6PrefixLen is from 1 to 128. The error names every
// problem at once.
func NewAPI(cfg APIConfig) (*API, error) {
	var missing, problems []string
	for _, dep := range []struct {
		name string
		nil  bool
	}{
		{"Logger", cfg.Logger == nil},
		{"Authenticator", cfg.Authenticator == nil},
		{"Anonymous", cfg.Anonymous == nil},
		{"Authenticated", cfg.Authenticated == nil},
		{"AuthFailure", cfg.AuthFailure == nil},
	} {
		if dep.nil {
			missing = append(missing, dep.name)
		}
	}
	if len(missing) > 0 {
		problems = append(problems, "lacks "+strings.Join(missing, ", "))
	}
	if cfg.IPv6PrefixLen < 1 || cfg.IPv6PrefixLen > 128 {
		problems = append(problems, fmt.Sprintf("has IPv6PrefixLen %d, outside 1-128", cfg.IPv6PrefixLen))
	}
	if len(problems) > 0 {
		return nil, fmt.Errorf("httpserver: APIConfig %s", strings.Join(problems, "; "))
	}
	public := make(map[string]bool, len(cfg.PublicOperations))
	for _, p := range cfg.PublicOperations {
		public[p] = true
	}
	return &API{
		Errors:         APIErrors{logger: cfg.Logger, answer: cfg.Answer},
		logger:         cfg.Logger,
		authenticator:  cfg.Authenticator,
		public:         public,
		maxBodyBytes:   cfg.MaxBodyBytes,
		requestTimeout: cfg.RequestTimeout,
		clients:        &clientIPs{logger: cfg.Logger, trusted: cfg.TrustedProxies, v6Prefix: cfg.IPv6PrefixLen},
		anonymous:      cfg.Anonymous,
		authenticated:  cfg.Authenticated,
		authFailure:    cfg.AuthFailure,
		calls:          cfg.Calls,
	}, nil
}

// Middlewares returns the per-route middlewares for a module's generated
// StdHTTPServerOptions.Middlewares; bodies is the module's generated
// bodyshape table. They run in this order (M2 design 3.6; the call log's
// hook right after the rate limit, M8 P3a spec R2):
//
//	request meta → request deadline → body limit → failure gate and
//	authentication → rate limit → call log → body structure
//
// The generated code wraps the last middleware of its list outermost, so
// the list is in reverse.
func (a *API) Middlewares(bodies *bodyshape.Table) []func(http.Handler) http.Handler {
	inOrder := []func(http.Handler) http.Handler{
		a.requestMeta,
		a.deadline,
		a.bodyLimit,
		a.authenticate,
		a.rateLimit,
		a.recordCall,
		bodyshape.Middleware(bodies, a.Errors.BodyError),
	}
	slices.Reverse(inOrder)
	return inOrder
}

// RequestMeta describes the client of a request.
type RequestMeta struct {
	// ClientIP is the client's full address: the connection's peer, or what
	// a trusted proxy forwarded (M2 design 3.10); without zone, and an
	// IPv4-mapped IPv6 address is its IPv4 address. Logs and sessions record
	// it. The zero Addr when the peer address cannot be parsed.
	ClientIP netip.Addr
	// IPKey is what the per-IP rate-limit buckets count the client by: an
	// IPv4 address, or the prefix of an IPv6 one (ratelimit.ipv6_prefix_len).
	IPKey     string
	UserAgent string
}

type metaKey struct{}

// RequestMetaFrom returns the request's meta; the zero value outside the
// per-route middlewares.
func RequestMetaFrom(ctx context.Context) RequestMeta {
	m, _ := ctx.Value(metaKey{}).(RequestMeta)
	return m
}

func (a *API) requestMeta(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		ip := a.clients.of(r)
		meta := RequestMeta{ClientIP: ip, IPKey: a.clients.key(ip), UserAgent: r.UserAgent()}
		next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), metaKey{}, meta)))
	})
}

// deadline bounds the handler: server.write_timeout only fails the writes
// and never cancels the request's context (M0-P2 handoff 5).
func (a *API) deadline(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), a.requestTimeout)
		defer cancel()
		next.ServeHTTP(w, r.WithContext(ctx))
	})
}

// bodyLimit makes reading more than server.max_body_bytes fail with
// *http.MaxBytesError, which APIErrors answers with 413.
func (a *API) bodyLimit(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		r.Body = http.MaxBytesReader(w, r.Body, a.maxBodyBytes)
		next.ServeHTTP(w, r)
	})
}

// credentialKey carries the rate-limit key of the request's credential from
// authenticate to rateLimit.
type credentialKey struct{}

// authenticate denies by default (M2 design 3.6): every operation needs a
// valid bearer token, except the public ones, which never look at it.
//
// The failure gate comes first: a request with a token reserves a unit of
// its client IP's auth_failure bucket before the authenticator runs, and
// gets 429 without running it when the bucket is empty. A credential that
// fails keeps the unit; success, an expired access token and an internal
// fault give it back. Reserving first holds concurrent requests to the
// bucket too, so failures never exceed it.
func (a *API) authenticate(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if a.public[r.Pattern] {
			next.ServeHTTP(w, r)
			return
		}
		token, ok := bearerToken(r.Header.Get("Authorization"))
		if !ok {
			a.unauthorized(w, r, errors.New("no bearer token"), false)
			return
		}
		refund, retry, ok := a.authFailure.Reserve(RequestMetaFrom(r.Context()).IPKey)
		if !ok {
			a.tooManyRequests(w, r, "auth_failure", retry)
			return
		}
		ctx, credential, err := a.authenticator.Authenticate(r.Context(), token)
		if err != nil {
			var pe ProblemError
			if errors.As(err, &pe) && pe.ProblemStatus() == http.StatusUnauthorized {
				var ec expiredCredential
				if errors.As(err, &ec) && ec.ExpiredCredential() {
					refund()
				}
				a.unauthorized(w, r, err, true)
				return
			}
			refund()
			a.Errors.Write(w, r, err)
			return
		}
		refund()
		next.ServeHTTP(w, r.WithContext(context.WithValue(ctx, credentialKey{}, credential)))
	})
}

// unauthorized answers 401 with WWW-Authenticate (RFC 6750 3). Why the
// credential failed goes to the debug log only.
func (a *API) unauthorized(w http.ResponseWriter, r *http.Request, reason error, invalidToken bool) {
	a.logger.LogAttrs(r.Context(), slog.LevelDebug, "authentication failed",
		slog.String("request_id", RequestID(r.Context())), slog.String("route", r.Pattern), slog.Any("error", reason))
	challenge, detail := "Bearer", "This operation requires a bearer token."
	if invalidToken {
		challenge, detail = `Bearer error="invalid_token"`, "The bearer token is invalid or has expired."
	}
	w.Header().Set("WWW-Authenticate", challenge)
	WriteProblem(w, Problem{
		Status: http.StatusUnauthorized,
		Code:   CodeUnauthorized,
		Title:  http.StatusText(http.StatusUnauthorized),
		Detail: detail,
	})
}

// bearerToken returns the token of an "Authorization: Bearer <token>"
// header; the scheme is case-insensitive (RFC 9110 11.1).
func bearerToken(header string) (string, bool) {
	scheme, token, ok := strings.Cut(header, " ")
	token = strings.TrimSpace(token)
	if !ok || !strings.EqualFold(scheme, "Bearer") || token == "" || strings.ContainsAny(token, " \t") {
		return "", false
	}
	return token, true
}
