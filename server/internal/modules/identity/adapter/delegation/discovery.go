package delegation

import (
	"encoding/json/v2"
	"errors"
	"io"
	"mime"
	"net/http"
	"strings"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity/app"
)

const metadataPath = "/.well-known/oauth-protected-resource/api/mcp"

func protocolJSON(w http.ResponseWriter, status int, value any) {
	data, err := json.Marshal(value)
	if err != nil {
		w.WriteHeader(http.StatusInternalServerError)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_, _ = w.Write(data)
}

func Challenge(w http.ResponseWriter, publicURL string) {
	w.Header().Set("WWW-Authenticate", `Bearer resource_metadata="`+publicURL+metadataPath+`", scope="nerve.delegate"`)
	protocolJSON(w, http.StatusUnauthorized, map[string]string{"error": "invalid_token"})
}

// Keep an expired or revoked token distinct from the initial unauthenticated
// discovery probe. Never ask a refreshing client to upgrade its scope.
func InvalidToken(w http.ResponseWriter, publicURL string) {
	w.Header().Set("WWW-Authenticate", `Bearer resource_metadata="`+publicURL+metadataPath+`", error="invalid_token"`)
	protocolJSON(w, http.StatusUnauthorized, map[string]string{"error": "invalid_token"})
}

func Discovery(publicURL string, cimd, dcr bool) http.Handler {
	scopes := []string{"nerve.read", "nerve.collaborate", "nerve.delegate"}
	resource := map[string]any{"resource": publicURL + "/api/mcp", "authorization_servers": []string{publicURL}, "scopes_supported": scopes, "bearer_methods_supported": []string{"header"}}
	methods := []string{"none", "client_secret_basic"}
	as := map[string]any{
		"issuer": publicURL, "authorization_endpoint": publicURL + "/api/oauth/authorize", "token_endpoint": publicURL + "/api/oauth/token", "revocation_endpoint": publicURL + "/api/oauth/revoke",
		"response_types_supported": []string{"code"}, "grant_types_supported": []string{"authorization_code", "refresh_token"},
		"scopes_supported": scopes, "token_endpoint_auth_methods_supported": methods, "revocation_endpoint_auth_methods_supported": methods,
		"code_challenge_methods_supported": []string{"S256"}, "authorization_response_iss_parameter_supported": true,
	}
	if cimd {
		as["client_id_metadata_document_supported"] = true
	}
	if dcr {
		as["registration_endpoint"] = publicURL + "/api/oauth/register"
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/.well-known/oauth-authorization-server" {
			protocolJSON(w, 200, as)
			return
		}
		protocolJSON(w, 200, resource)
	})
}

func RegisterClient(clients *app.RegisteredClients) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		bad := func() { protocolJSON(w, 400, map[string]string{"error": "invalid_client_metadata"}) }
		content, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
		if err != nil || content != "application/json" || len(r.Header.Values("Content-Type")) != 1 || r.URL.RawQuery != "" || r.Header.Get("Authorization") != "" {
			bad()
			return
		}
		body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 16<<10))
		var doc clientMetadata
		if err != nil || json.Unmarshal(body, &doc, json.RejectUnknownMembers(true)) != nil || doc.ID != "" || doc.Method != "none" || doc.Application != "" && doc.Application != "web" {
			bad()
			return
		}
		registration, err := doc.registration()
		if err != nil {
			bad()
			return
		}
		c, err := clients.Register(r.Context(), registration)
		if err != nil {
			if errors.Is(err, app.ErrInvalidClient) {
				bad()
			} else {
				protocolError(w, http.StatusServiceUnavailable, "temporarily_unavailable")
			}
			return
		}
		doc.ID = c.ID
		doc.Scope = strings.Join(c.Scopes, " ")
		protocolJSON(w, 201, doc)
	})
}
