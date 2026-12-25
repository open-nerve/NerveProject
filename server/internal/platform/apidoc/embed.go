// Package apidoc holds the API document, the description of the API for
// those who write programs against it, embedded in the nerve binary (M8 P3b
// spec §2.6, R3). openapi.json is generated: `make gen-web` writes it from
// the bundled contract api/dist/openapi.yaml with tools/public-api.mjs, which
// says how the two differ. Do not edit it by hand; `make gen-check-web`
// writes it again and fails when the committed file differs.
package apidoc

import _ "embed"

//go:embed openapi.json
var document []byte

// OpenAPI returns a copy of the document's bytes: bootstrap takes them once
// at start, and a caller changing its copy changes no one else's.
func OpenAPI() []byte {
	return append([]byte(nil), document...)
}
