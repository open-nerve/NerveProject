package config

import (
	"net/netip"
	"net/url"
	"strconv"
	"strings"
	"time"
)

// MCPConfig fixes canonical origins at startup. Client registrations are
// mounted separately so hashes and callback lists never enter the log.
type MCPConfig struct {
	RecoveryInterval time.Duration `koanf:"recovery_interval"`
	Enabled          bool          `koanf:"enabled"`
	PublicURL        string        `koanf:"public_url"`
	AllowLoopback    bool          `koanf:"allow_loopback"`
	CIMD             bool          `koanf:"cimd"`
	DCRRedirectURIs  []string      `koanf:"dcr_redirect_uris"`
	ClientsFile      string        `koanf:"clients_file"`
	TrustedOrigins   []string      `koanf:"trusted_origins"`
}

func (m MCPConfig) validate(env string, fail failFunc) {
	if m.RecoveryInterval < time.Second {
		fail("mcp.recovery_interval", "must be at least 1s, got %s", m.RecoveryInterval)
	}
	loopback := m.AllowLoopback && (env == EnvDev || env == EnvTest)
	if m.AllowLoopback && !loopback {
		fail("mcp.allow_loopback", "only available in dev and test")
	}
	if (m.Enabled || m.PublicURL != "") && !validMCPOrigin(m.PublicURL, loopback) {
		fail("mcp.public_url", "must be a canonical origin without credentials, path, query or fragment")
	}
	for _, o := range m.TrustedOrigins {
		if !validMCPOrigin(o, loopback) {
			fail("mcp.trusted_origins", "must contain only exact trusted origins")
		}
	}
	for _, s := range m.DCRRedirectURIs {
		u, err := url.Parse(s)
		if err != nil || u.User != nil || !validMCPOrigin(u.Scheme+"://"+u.Host, false) || strings.ContainsAny(s, "*#\\") {
			fail("mcp.dcr_redirect_uris", "requires exact HTTPS callback URLs")
		}
	}
}

func validMCPOrigin(raw string, loopback bool) bool {
	u, err := url.Parse(raw)
	if err != nil || u.Hostname() == "" || raw != u.Scheme+"://"+u.Host || strings.ContainsAny(raw, "#*%\\") || strings.HasSuffix(raw, ":") || u.Host != strings.ToLower(u.Host) {
		return false
	}
	if p := u.Port(); p != "" {
		if n, err := strconv.ParseUint(p, 10, 16); err != nil || n == 0 || strconv.FormatUint(n, 10) != p {
			return false
		}
	}
	host := u.Hostname()
	ip, err := netip.ParseAddr(host)
	if err != nil {
		if len(host) > 253 {
			return false
		}
		for label := range strings.SplitSeq(host, ".") {
			if len(label) == 0 || len(label) > 63 || label[0] == '-' || label[len(label)-1] == '-' {
				return false
			}
			for _, c := range label {
				if (c < 'a' || c > 'z') && (c < '0' || c > '9') && c != '-' {
					return false
				}
			}
		}
	}
	return u.Scheme == "https" || u.Scheme == "http" && loopback && (host == "localhost" || ip.IsLoopback() && !ip.Is4In6())
}
