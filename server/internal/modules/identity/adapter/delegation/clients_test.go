package delegation

import (
	"context"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/platform/outbound"
)

type stubMetadata struct{ r outbound.Response }

func (s stubMetadata) GetNoRedirect(_ context.Context, _ string, l outbound.Limits) (outbound.Response, error) {
	if l.Timeout <= 0 || l.Timeout > 5*time.Second || l.MaxBytes > 65536 || l.ConnectTimeout <= 0 {
		panic("unbounded request")
	}
	return s.r, nil
}
func TestCIMDBudgets(t *testing.T) {
	const id = "https://agent.example/metadata"
	valid := outbound.Response{StatusCode: 200, FinalURL: id, ContentType: "application/json", CacheControl: "public,max-age=10", Body: []byte(`{"client_id":"https://agent.example/metadata","client_name":"Test","redirect_uris":["https://agent.example/callback"]}`)}
	got, ttl, err := DocumentLoader(stubMetadata{valid})(t.Context(), id)
	if err != nil || got.Method != "none" || ttl != 10*time.Second {
		t.Fatal("valid public client denied")
	}
	for _, change := range []func(*outbound.Response){
		func(r *outbound.Response) { r.FinalURL += "/other" },
		func(r *outbound.Response) { r.StatusCode = 302 },
		func(r *outbound.Response) { r.ContentType = "text/html" },
		func(r *outbound.Response) { r.Body = append(r.Body, []byte(strings.Repeat(" ", 65536))...) },
		func(r *outbound.Response) { r.Body = []byte(`{"client_id":"a","client_id":"b"}`) },
	} {
		r := valid
		change(&r)
		if _, _, err := DocumentLoader(stubMetadata{r})(t.Context(), id); err == nil {
			t.Error("unsafe metadata accepted")
		}
	}
}

func TestCredentialsAreExclusive(t *testing.T) {
	q := url.Values{"client_id": {"app"}}
	r := httptest.NewRequest("POST", "/api/oauth/token", nil)
	if id, m, _, err := ClientCredentials(r, q); err != nil || id != "app" || m != "none" {
		t.Fatal("public client")
	}
	r.SetBasicAuth("app", "test%2Bvalue")
	if _, _, _, err := ClientCredentials(r, q); err == nil {
		t.Fatal("accepted two identifiers")
	}
	if id, m, s, err := ClientCredentials(r, nil); err != nil || id != "app" || m != "client_secret_basic" || s != "test+value" {
		t.Fatal("basic client")
	}
	r.Header.Add("Authorization", r.Header.Get("Authorization"))
	if _, _, _, err := ClientCredentials(r, nil); err == nil {
		t.Fatal("multiple credentials")
	}
	r.Header.Del("Authorization")
	q.Set("client_secret", "test")
	if _, _, _, err := ClientCredentials(r, q); err == nil {
		t.Fatal("client_secret_post accepted")
	}
}
