package bootstrap

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

func TestOAuthResourceFailureClassifiesUnavailableAccess(t *testing.T) {
	t.Parallel()
	var c composition
	for _, tc := range []struct {
		cause error
		want  int
	}{
		{context.DeadlineExceeded, http.StatusGatewayTimeout},
		{errors.New("transient lookup"), http.StatusServiceUnavailable},
		{shared.ErrNotVisible, http.StatusUnauthorized},
		{shared.Forbidden(), http.StatusUnauthorized},
		{shared.Unauthenticated(), http.StatusUnauthorized},
	} {
		w := httptest.NewRecorder()
		c.resourceFailure(w, t.Context(), fmt.Errorf("private target detail: %w", tc.cause))
		challenge := w.Header().Get("WWW-Authenticate")
		if w.Code != tc.want || strings.Contains(w.Body.String(), "private target detail") || w.Header().Get("Cache-Control") != "no-store" {
			t.Errorf("%v produced %d %s", tc.cause, w.Code, w.Body)
		}
		if tc.want == http.StatusUnauthorized {
			if !strings.Contains(challenge, `error="invalid_token"`) || !strings.Contains(challenge, "resource_metadata=") {
				t.Error("lost invalid credential challenge")
			}
		} else if challenge != "" || w.Body.Len() != 0 {
			t.Fatal("temporary outage advertised reauthorization or disclosed target details")
		}
	}
}
