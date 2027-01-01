//go:build !mcpfixture

package identity

import "github.com/open-nerve/NerveProject/server/internal/platform/outbound"

// The ordinary build has only the outbound HTTP implementation.
type clientDocuments struct{ *outbound.Client }
