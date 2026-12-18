package domain_test

import (
	"strings"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/modules/instance/domain"
)

// SourceURL puts the commit in place of {commit} when it is known for sure,
// 40 lowercase hex digits; any other commit cuts the template back to its
// first two path segments, the repository's home; a template without
// {commit} is the address as it is (M8 P7c spec §2.7, R2).
func TestSourceURL(t *testing.T) {
	const (
		template = "https://github.com/open-nerve/NerveProject/tree/{commit}"
		home     = "https://github.com/open-nerve/NerveProject"
		commit   = "6ec0a8334128f01a6703a4e1c2da1af006d7928c"
		slashed  = "https://git.example.org:3000/me/nerve/src/commit/{commit}/"
		plain    = "https://example.org/nerve"
	)
	for _, tt := range []struct {
		name, template, commit, want string
	}{
		{"a commit of 40 lowercase hex digits", template, commit, "https://github.com/open-nerve/NerveProject/tree/" + commit},
		{"unknown", template, "unknown", home},
		{"empty", template, "", home},
		{"39 hex digits", template, commit[:39], home},
		{"uppercase hex digits", template, strings.ToUpper(commit), home},
		{"a template without {commit}", plain, commit, plain},
		{"a template without {commit}, the commit unknown", plain, "unknown", plain},
		{"a template ending in a slash", slashed, commit, "https://git.example.org:3000/me/nerve/src/commit/" + commit + "/"},
		{"a template ending in a slash, the commit unknown", slashed, "unknown", "https://git.example.org:3000/me/nerve"},
		{"a GitLab subgroup, the commit unknown", "https://gitlab.example.com/group/sub/nerve/-/tree/{commit}", "unknown", "https://gitlab.example.com/group/sub"},
	} {
		t.Run(tt.name, func(t *testing.T) {
			if got := domain.SourceURL(tt.template, tt.commit); got != tt.want {
				t.Errorf("SourceURL(%q, %q) = %q, want %q", tt.template, tt.commit, got, tt.want)
			}
		})
	}
}
