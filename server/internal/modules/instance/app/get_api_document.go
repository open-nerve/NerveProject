package app

import (
	"crypto/sha256"
	"encoding/hex"
)

// Document is the OpenAPI document of the API this instance runs, as
// GET /api/v0/openapi.json answers it: its bytes and their entity tag.
type Document struct {
	Body []byte
	ETag string
}

// GetAPIDocument hands out the API's OpenAPI document (M8 P3b spec §2.7).
type GetAPIDocument struct {
	doc Document
}

// NewGetAPIDocument returns the use case over body, the document's bytes,
// which it keeps and never changes. The entity tag is computed here, once:
// the SHA-256 of body in hex, in double quotes, a strong validator that the
// same build always answers and another document does not (M8 P3b spec R4).
func NewGetAPIDocument(body []byte) *GetAPIDocument {
	sum := sha256.Sum256(body)
	return &GetAPIDocument{doc: Document{Body: body, ETag: `"` + hex.EncodeToString(sum[:]) + `"`}}
}

// Execute returns the document.
func (uc *GetAPIDocument) Execute() Document {
	return uc.doc
}
