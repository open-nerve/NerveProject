package outbound

import (
	"errors"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
)

func TestMetadataCannotRedirect(t *testing.T) {
	var calls atomic.Int32
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		w.Header().Set("Location", "/second")
		w.WriteHeader(302)
	}))
	defer s.Close()
	c := fixtureClient(t, fixtureDeps(t, s.Listener.Addr().String()))
	_, err := c.GetNoRedirect(t.Context(), "http://preview.test/start", testLimits())
	if !errors.Is(err, ErrBlocked) || calls.Load() != 1 {
		t.Fatal("followed a forbidden redirect")
	}
}
