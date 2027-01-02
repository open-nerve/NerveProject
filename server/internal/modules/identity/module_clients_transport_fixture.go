//go:build mcpfixture

package identity

import (
	"context"
	"errors"

	"github.com/open-nerve/NerveProject/server/internal/platform/outbound"
)

// The browser suite exercises parsing, client binding and consent without
// contacting any external origin. Only transport is replaced in its binary.
type clientDocuments struct{ *outbound.Client }

func (clientDocuments) GetNoRedirect(_ context.Context, id string, _ outbound.Limits) (outbound.Response, error) {
	if id != "https://agent.example/client.json" {
		return outbound.Response{}, errors.New("client document not in fixture")
	}
	body := `{"client_id":"https://agent.example/client.json","client_name":"Remote agent",
        "redirect_uris":["https://agent.example/callback"],"token_endpoint_auth_method":"none","scope":"nerve.read nerve.collaborate"}`
	return outbound.Response{FinalURL: id, StatusCode: 200, ContentType: "application/json", CacheControl: "no-store", Body: []byte(body)}, nil
}
