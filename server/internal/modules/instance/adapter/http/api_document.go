package httpadapter

import (
	"context"
	"net/http"
	"strings"

	"github.com/open-nerve/NerveProject/server/internal/modules/instance/adapter/http/gen"
	"github.com/open-nerve/NerveProject/server/internal/modules/instance/app"
)

// documentCaching is the Cache-Control of both answers of
// GET /api/v0/openapi.json: a browser keeps the document and revalidates it
// each time with If-None-Match. It is the one deliberate exception to the
// no-store that the platform sets on every response under /api/ before the
// handler runs (owner, 2026-12-09; M8 P3b spec R4): the document is public,
// carries no credential and is the same for everyone. Both answers set it,
// replacing the platform's value.
const documentCaching = "no-cache"

// GetOpenAPIDocument serves GET /api/v0/openapi.json (M8 P3b spec §2.7): 304
// with the tag when If-None-Match holds it, else the document.
func (h handler) GetOpenAPIDocument(_ context.Context, req gen.GetOpenAPIDocumentRequestObject) (gen.GetOpenAPIDocumentResponseObject, error) {
	doc := h.uc.GetAPIDocument.Execute()
	if req.Params.IfNoneMatch != nil && holdsTag(*req.Params.IfNoneMatch, doc.ETag) {
		return gen.GetOpenAPIDocument304Response{Headers: gen.GetOpenAPIDocument304ResponseHeaders{
			CacheControl: documentCaching,
			ETag:         doc.ETag,
		}}, nil
	}
	return documentAnswer(doc), nil
}

// holdsTag reports whether ifNoneMatch, the field's value, holds etag, a
// strong entity tag (RFC 9110 §13.1.2): "*" holds any; otherwise the value
// is a list of entity tags separated by commas, with optional whitespace and
// empty members, compared weakly (§8.8.3.2: W/ is ignored), and a member that
// is not an entity tag matches nothing, so it is skipped. Splitting at every
// comma is safe: an opaque tag may hold a comma, but etag, hex in quotes,
// does not, so the halves of such a tag match nothing either.
func holdsTag(ifNoneMatch, etag string) bool {
	if strings.Trim(ifNoneMatch, " \t") == "*" {
		return true
	}
	for _, member := range strings.Split(ifNoneMatch, ",") {
		if strings.TrimPrefix(strings.Trim(member, " \t"), "W/") == etag {
			return true
		}
	}
	return false
}

// documentAnswer is the 200 of GET /api/v0/openapi.json, the document's bytes
// written as they are, uncompressed (M8 P3b spec R5): the generated
// GetOpenAPIDocument200JSONResponse encodes its body again through
// json.Encoder, which changes the bytes, and the ETag would no longer be
// theirs.
type documentAnswer app.Document

// VisitGetOpenAPIDocumentResponse implements
// gen.GetOpenAPIDocumentResponseObject.
func (d documentAnswer) VisitGetOpenAPIDocumentResponse(w http.ResponseWriter) error {
	header := w.Header()
	header.Set("Content-Type", "application/json")
	header.Set("ETag", d.ETag)
	header.Set("Cache-Control", documentCaching)
	w.WriteHeader(http.StatusOK)
	_, err := w.Write(d.Body)
	return err
}
