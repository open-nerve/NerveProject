package apitest

import (
	"slices"
	"strings"
	"testing"

	"github.com/getkin/kin-openapi/openapi3"
)

// topLevelViolations reports where the root of doc breaks M8 P3b spec §2.5
// (R1): servers is [{url: /}] alone, the instance that serves the document,
// whose paths all start with /api/v0; security is [{bearer: []}], the
// default the document states to its readers, which every operation still
// spells out (authoringViolations). It stays apart from authoringViolations:
// the hand-built documents of rules_cases_test.go have no root items, and
// Load strips servers for routing, so the contract is checked on an
// unstripped load.
func topLevelViolations(doc *openapi3.T) []string {
	var found []string
	if len(doc.Servers) != 1 || doc.Servers[0].URL != "/" {
		found = append(found, "top level: servers is not [{url: /}] alone; write it, the instance that serves the document")
	}
	if !bearerAlone(doc.Security) {
		found = append(found, "top level: security is not [{bearer: []}]; write it, the default every operation also spells out")
	}
	return found
}

// bearerAlone reports whether reqs is one requirement of the scheme bearer
// with no scopes.
func bearerAlone(reqs openapi3.SecurityRequirements) bool {
	if len(reqs) != 1 || len(reqs[0]) != 1 {
		return false
	}
	scopes, ok := reqs[0]["bearer"]
	return ok && len(scopes) == 0
}

// topCasesBase has the root items topLevelViolations asks for; each case of
// TestTopLevelRulesReportViolations changes it once.
const topCasesBase = `
openapi: 3.1.0
info: {title: top level cases, version: v0}
servers:
  - url: /
security:
  - bearer: []
paths: {}
components:
  securitySchemes:
    bearer: {type: http, scheme: bearer}
`

func TestTopLevelRulesReportViolations(t *testing.T) {
	if got := topLevelViolations(parse(t, topCasesBase)); len(got) != 0 {
		t.Fatalf("the base document breaks rules: %q", got)
	}
	const (
		servers  = "top level: servers is not [{url: /}] alone; write it, the instance that serves the document"
		security = "top level: security is not [{bearer: []}]; write it, the default every operation also spells out"
	)
	tests := []struct {
		name, old, new, want string
	}{
		{"no servers", "servers:\n  - url: /\n", "", servers},
		{"another server besides", "  - url: /\n", "  - url: /\n  - url: https://nerve.example.org\n", servers},
		{"an absolute server", "url: /\n", "url: https://nerve.example.org\n", servers},
		{"the prefix of the paths", "url: /\n", "url: /api/v0\n", servers},
		{"no security", "security:\n  - bearer: []\n", "", security},
		{"security []", "security:\n  - bearer: []\n", "security: []\n", security},
		{"another scheme", "  - bearer: []\n", "  - apiKey: []\n", security},
		{"a scope", "  - bearer: []\n", "  - bearer: [read]\n", security},
		{"a second requirement", "  - bearer: []\n", "  - bearer: []\n  - {}\n", security},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if n := strings.Count(topCasesBase, tt.old); n != 1 {
				t.Fatalf("the base document has %q %d times, want once", tt.old, n)
			}
			doc := parse(t, strings.Replace(topCasesBase, tt.old, tt.new, 1))
			if got := topLevelViolations(doc); !slices.Equal(got, []string{tt.want}) {
				t.Errorf("violations = %q, want %q", got, tt.want)
			}
		})
	}
}
