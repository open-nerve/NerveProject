package httpserver

import (
	"context"
	"log/slog"
	"net/http"
	"net/netip"
	"strconv"
	"strings"
	"time"
)

// ProtocolLimits applies the ordinary client address policy, IP quotas,
// deadlines and body limits without passing protocol-only routes through
// the REST session and PAT authenticator.
type ProtocolLimits struct {
	Logger         *slog.Logger
	TrustedProxies []netip.Prefix
	IPv6PrefixLen  int
	Timeout        time.Duration
	MaxBodyBytes   int64
	Bucket         Limiter
}

func (p ProtocolLimits) Wrap(next http.Handler) http.Handler {
	addresses := &clientIPs{logger: p.Logger, trusted: p.TrustedProxies, v6Prefix: p.IPv6PrefixLen}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		ip := addresses.of(r)
		m := RequestMeta{ClientIP: ip, IPKey: addresses.key(ip), UserAgent: r.UserAgent()}
		if retry, ok := p.Bucket.Allow(m.IPKey); !ok {
			w.Header().Set("Retry-After", strconv.Itoa(max(1, int((retry+time.Second-1)/time.Second))))
			w.WriteHeader(http.StatusTooManyRequests)
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), p.Timeout)
		defer cancel()
		r.Body = http.MaxBytesReader(w, r.Body, p.MaxBodyBytes)
		next.ServeHTTP(w, r.WithContext(context.WithValue(ctx, metaKey{}, m)))
	})
}

// HasBearer checks syntax only. Only the resource authenticator can check
// audience, token expiry, revocation and grant version.
func HasBearer(r *http.Request) bool {
	v := r.Header.Values("Authorization")
	if len(v) != 1 {
		return false
	}
	token, ok := bearerToken(v[0])
	token = strings.TrimRight(token, "=")
	if !ok || token == "" {
		return false
	}
	for _, c := range token {
		if (c < 'a' || c > 'z') && (c < 'A' || c > 'Z') && (c < '0' || c > '9') && !strings.ContainsRune("-._~+/", c) {
			return false
		}
	}
	return true
}
