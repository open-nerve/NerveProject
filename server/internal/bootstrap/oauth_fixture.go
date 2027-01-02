//go:build mcpfixture

package bootstrap

import (
	"encoding/json"
	"net/http"
	"slices"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
)

// Only the separate authorization test executable includes this probe.
func fixtureRight(s string) bool {
	switch s {
	case "C.context", "R.issue", "W.update":
		return true
	}
	return false
}
func serveAuthorized(w http.ResponseWriter, _ *http.Request, a identity.DelegatedAccess) {
	ids := make([]uuid.UUID, 0, len(a.Projects))
	writable, ownOnly := []uuid.UUID{}, []uuid.UUID{}
	for _, p := range a.Projects {
		ids = append(ids, p.ProjectID)
		if p.OwnOnly {
			ownOnly = append(ownOnly, p.ProjectID)
		}
		if slices.Contains(p.Rights, "W.update") {
			writable = append(writable, p.ProjectID)
		}
	}
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	_ = json.NewEncoder(w).Encode(map[string]any{"projects": ids, "ownOnly": ownOnly, "writable": writable})
}

func (c composition) authorizedResource(s *identity.Delegations) func(http.ResponseWriter, *http.Request, identity.DelegatedAccess) {
	return func(w http.ResponseWriter, r *http.Request, a identity.DelegatedAccess) {
		current, err := s.RevalidateRead(r.Context(), a)
		if err != nil {
			identity.Challenge(w, c.cfg.MCP.PublicURL)
			return
		}
		serveAuthorized(w, r, current)
	}
}
