package app_test

import (
	"bytes"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/modules/instance/app"
)

// The API document's entity tag is the SHA-256 of its bytes in hex, in
// double quotes (M8 P3b spec §2.7, R4): a strong validator that the same
// bytes always give and one byte changed does not.
func TestTheAPIDocumentsETagIsTheSHA256OfItsBytes(t *testing.T) {
	body := []byte(`{"openapi":"3.1.0"}`)
	uc := app.NewGetAPIDocument(body)

	doc := uc.Execute()

	want := `"1f7b61c52c664d551376cf25d7c387f8c0832ba9fe00995f7d12dd1909ea0de5"`
	if !bytes.Equal(doc.Body, body) || doc.ETag != want {
		t.Errorf("Execute() = %s with ETag %s, want %s with ETag %s", doc.Body, doc.ETag, body, want)
	}
	if again := uc.Execute(); again.ETag != want {
		t.Errorf("a second Execute() has ETag %s, want %s again", again.ETag, want)
	}
	if same := app.NewGetAPIDocument([]byte(`{"openapi":"3.1.0"}`)).Execute(); same.ETag != want {
		t.Errorf("the same bytes in another use case have ETag %s, want %s", same.ETag, want)
	}
	changed := app.NewGetAPIDocument([]byte(`{"openapi":"3.1.1"}`)).Execute()
	if changed.ETag != `"e3122fb0f0bbbe03ba379b2dcc5b03fa5f55e381c0c4a2fbad8e30aa91ef2b47"` {
		t.Errorf("a document one byte apart has ETag %s, want its own SHA-256, not %s", changed.ETag, want)
	}
}
