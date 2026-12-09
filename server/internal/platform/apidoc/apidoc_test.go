package apidoc

import (
	"bytes"
	"encoding/json"
	"path/filepath"
	"testing"

	"github.com/getkin/kin-openapi/openapi3"
)

// bundlePath is api/dist/openapi.yaml, the bundled contract openapi.json is
// converted from. go test runs a test in its package directory, four
// directories below the repository root.
var bundlePath = filepath.Join("..", "..", "..", "..", "api", "dist", "openapi.yaml")

// The document is one JSON object: an OpenAPI 3.1.0 document with its paths
// and webhooks, whose server is the instance serving it (M8 P3b spec §2.6).
func TestTheDocumentIsAnOpenAPIObject(t *testing.T) {
	var doc map[string]json.RawMessage
	if err := json.Unmarshal(OpenAPI(), &doc); err != nil {
		t.Fatalf("the document is not one JSON object: %v", err)
	}
	var version string
	if err := json.Unmarshal(doc["openapi"], &version); err != nil || version != "3.1.0" {
		t.Errorf("openapi = %s (%v), want \"3.1.0\"", doc["openapi"], err)
	}
	for _, key := range []string{"paths", "webhooks"} {
		var items map[string]json.RawMessage
		if err := json.Unmarshal(doc[key], &items); err != nil || len(items) == 0 {
			t.Errorf("%s holds %d items (%v), want some", key, len(items), err)
		}
	}
	var servers bytes.Buffer
	if err := json.Compact(&servers, doc["servers"]); err != nil || servers.String() != `[{"url":"/"}]` {
		t.Errorf("servers = %s (%v), want [{\"url\":\"/\"}]", doc["servers"], err)
	}
}

// OpenAPI hands out a copy: bootstrap takes the bytes once at start, and a
// caller changing its copy changes no one else's (M8 P3b spec §2.6).
func TestOpenAPIHandsOutACopy(t *testing.T) {
	first, second := OpenAPI(), OpenAPI()
	if len(first) == 0 || !bytes.Equal(first, second) {
		t.Fatalf("two calls gave %d and %d bytes, want the same document twice", len(first), len(second))
	}
	want := bytes.Clone(second)
	kept := first[0]
	first[0] = 'x'
	t.Cleanup(func() { first[0] = kept })
	if !bytes.Equal(second, want) {
		t.Errorf("changing the first call's bytes changed the second's")
	}
	if !bytes.Equal(OpenAPI(), want) {
		t.Errorf("changing the first call's bytes changed what a later call gets")
	}
}

// The embedded bytes are the bundled contract: kin-openapi loads
// api/dist/openapi.yaml and the embedded JSON, and the two models write the
// same JSON. A hand edit of openapi.json, or a bundle not converted again,
// shows here in the server job, without waiting for gen-check-web. kin's model
// drops four things of the text (an empty properties: {} and three
// required: false): an edit there is for gen-check-web, which converts again
// and compares with the committed file; the two guards complete each other
// (M8 P3b spec §2.6, R3).
func TestTheEmbeddedDocumentIsTheBundledContract(t *testing.T) {
	bundle, err := openapi3.NewLoader().LoadFromFile(bundlePath)
	if err != nil {
		t.Fatalf("load %s: %v", bundlePath, err)
	}
	embedded, err := openapi3.NewLoader().LoadFromData(OpenAPI())
	if err != nil {
		t.Fatalf("load the embedded document: %v", err)
	}
	want, err := json.Marshal(bundle)
	if err != nil {
		t.Fatalf("write the bundle's model: %v", err)
	}
	got, err := json.Marshal(embedded)
	if err != nil {
		t.Fatalf("write the embedded document's model: %v", err)
	}
	if !bytes.Equal(got, want) {
		at := firstDifference(got, want)
		t.Errorf("the embedded document is not the bundle (run make gen-web): its model (%d bytes) differs from the bundle's (%d) at byte %d:\n embedded %q\n bundle   %q",
			len(got), len(want), at, around(got, at), around(want, at))
	}
}

func firstDifference(a, b []byte) int {
	n := min(len(a), len(b))
	for i := range n {
		if a[i] != b[i] {
			return i
		}
	}
	return n
}

// around is up to 60 bytes either side of at.
func around(b []byte, at int) []byte {
	return b[max(0, at-60):min(len(b), at+60)]
}
