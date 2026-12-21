package config

import (
	"net/url"
	"slices"
	"strings"
)

// InstanceConfig describes the running instance to its users (M8 P7c spec
// §2.7).
type InstanceConfig struct {
	// SourceURL is the address of the running build's source (AGPL-3.0
	// section 13): a template whose {commit} the instance module replaces
	// with the running commit, or, when that is unknown, cuts back to the
	// address's first two path segments (M8 P7c spec R2).
	SourceURL string `koanf:"source_url"`
}

// commitPlaceholder stands for the running commit in instance.source_url; the
// instance module's domain replaces the same text (M8 P7c spec §2.7).
const commitPlaceholder = "{commit}"

// validate checks instance.source_url, so that every template the instance
// module may meet resolves to an address (M8 P7c spec §2.7, R2): an http or
// https address with a host and no user info, the placeholder at most once,
// a whole path segment after at least two others, which are the address to
// fall back to. One problem is reported, the first.
func (i InstanceConfig) validate(fail func(key, format string, args ...any)) {
	const key = "instance.source_url"
	template := i.SourceURL
	if template == "" {
		fail(key, "is required")
		return
	}
	if n := strings.Count(template, commitPlaceholder); n > 1 {
		fail(key, "holds {commit} %d times, at most once", n)
		return
	}
	// The address as it is answered once a commit is in place; user info is
	// not echoed, the value may hold a password.
	u, err := url.Parse(strings.Replace(template, commitPlaceholder, strings.Repeat("0", 40), 1))
	switch {
	case err != nil:
		fail(key, "must be an http or https address")
		return
	case u.Scheme != "http" && u.Scheme != "https":
		fail(key, "must be an http or https address, got scheme %q", u.Scheme)
		return
	case u.Hostname() == "":
		fail(key, "must name a host")
		return
	case u.User != nil:
		fail(key, "must hold no user name or password: GET /api/v0/instance answers it to anyone")
		return
	}
	if !strings.Contains(template, commitPlaceholder) {
		return // answered as it is
	}
	// The template as written, cut at its authority and at its query or
	// fragment: url.Parse would escape the braces of the path.
	_, rest, _ := strings.Cut(template, "//")
	cut := strings.IndexAny(rest, "/?#")
	if cut < 0 {
		cut = len(rest)
	}
	authority, path := rest[:cut], rest[cut:]
	if end := strings.IndexAny(path, "?#"); end >= 0 {
		path = path[:end]
	}
	segments := strings.Split(path, "/") // "", then the segments
	at := slices.Index(segments, commitPlaceholder)
	switch {
	case strings.Contains(authority, commitPlaceholder) || !strings.Contains(path, commitPlaceholder):
		fail(key, "may hold {commit} only in its path")
	case at < 0:
		fail(key, "must hold {commit} as a whole path segment, as in /tree/{commit}")
	case at < 3 || segments[1] == "" || segments[2] == "":
		fail(key, "must have two path segments before {commit}: the address it falls back to while the commit is unknown, e.g. /<owner>/<repository>")
	}
}
