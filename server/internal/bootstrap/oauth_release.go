//go:build !mcpfixture

package bootstrap

import (
	"net/http"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
)

func fixtureRight(string) bool { return false }

// No tool has passed its independent acceptance gate in P2.
func serveAuthorized(w http.ResponseWriter, _ *http.Request, _ identity.DelegatedAccess) {
	w.WriteHeader(http.StatusNotImplemented)
}
