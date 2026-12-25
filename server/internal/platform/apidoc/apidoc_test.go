package apidoc

import (
	"bytes"
	"encoding/json"
	"maps"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"testing"

	"github.com/getkin/kin-openapi/openapi3"
)

// apiDir is the repository's api/. go test runs a test in its package
// directory, four directories below the repository root.
var apiDir = filepath.Join("..", "..", "..", "..", "api")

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

// The embedded document says what the bundled contract says: without the
// texts written out at the end of the API's and of each operation's
// description, the notes on codes that go into them, and which objects are
// closed (TestTheDocumentOpensWhatAnAnswerHolds), kin-openapi's models of
// the two write the same JSON. A hand edit of openapi.json, or a bundle
// it was not written from again, shows here in the server job, without
// waiting for gen-check-web. kin's model drops four things of the text (an
// empty properties: {} and three required: false): an edit there is for
// gen-check-web, which writes the file again and compares; the two guards
// complete each other (M8 P3b spec §2.6, R3).
func TestTheDocumentSaysWhatTheContractSays(t *testing.T) {
	contract, public := documents(t)
	delete(contract.Extensions, "x-problem-code-notes")
	public.Info.Description, _ = splitText(t, "the API", public.Info.Description, contract.Info.Description)
	for path, item := range public.Paths.Map() {
		for method, op := range item.Operations() {
			op.Description, _ = splitText(t, op.OperationID, op.Description, contract.Paths.Value(path).GetOperation(method).Description)
		}
	}
	want, err := json.Marshal(contract)
	if err != nil {
		t.Fatalf("write the contract's model: %v", err)
	}
	got, err := json.Marshal(public)
	if err != nil {
		t.Fatalf("write the embedded document's model: %v", err)
	}
	closed := regexp.MustCompile(`"additionalProperties":false,?`)
	if got, want = closed.ReplaceAll(got, nil), closed.ReplaceAll(want, nil); !bytes.Equal(got, want) {
		at := firstDifference(got, want)
		t.Errorf("the embedded document is not the contract's (run make gen-web): its model (%d bytes) differs from the contract's (%d) at byte %d:\n embedded %q\n contract %q",
			len(got), len(want), at, around(got, at), around(want, at))
	}
}

// An object that an answer or a webhook delivery holds is open: a client
// generated from the document, or a receiver that checks a delivery against
// it, takes a property nerve adds later. So is one that a request holds
// too, although nerve refuses a property it does not know there: the
// document promises the reader first, and its text says the other. An
// object that only a request holds is closed, as the contract closes all.
func TestTheDocumentOpensWhatAnAnswerHolds(t *testing.T) {
	_, public := documents(t)
	inRequests, inAnswers := map[*openapi3.Schema]bool{}, map[*openapi3.Schema]bool{}
	for _, item := range public.Paths.Map() {
		for _, p := range item.Parameters {
			reach(p.Value.Schema, inRequests)
		}
		for _, op := range item.Operations() {
			for _, p := range op.Parameters {
				reach(p.Value.Schema, inRequests)
			}
			if op.RequestBody != nil {
				reach(op.RequestBody.Value.Content["application/json"].Schema, inRequests)
			}
			for _, answer := range op.Responses.Map() {
				for _, media := range answer.Value.Content {
					reach(media.Schema, inAnswers)
				}
			}
		}
	}
	for _, item := range public.Webhooks {
		reach(item.Post.RequestBody.Value.Content["application/json"].Schema, inAnswers)
	}
	open, shared, closed := 0, 0, 0
	for schema := range inAnswers {
		if schema.Type.Includes("object") {
			open++
			if inRequests[schema] {
				shared++
			}
			if schema.AdditionalProperties.Has != nil {
				t.Errorf("an object with %q, which an answer holds, says additionalProperties", slices.Sorted(maps.Keys(schema.Properties)))
			}
		}
	}
	for schema := range inRequests {
		if schema.Type.Includes("object") && !inAnswers[schema] {
			closed++
			if has := schema.AdditionalProperties.Has; has == nil || *has {
				t.Errorf("an object with %q, which only a request holds, is open", slices.Sorted(maps.Keys(schema.Properties)))
			}
		}
	}
	if shared == 0 || shared == open || closed == 0 {
		t.Errorf("the document has %d objects in answers, %d of them in requests too, and %d in requests alone: want some of each", open, shared, closed)
	}
}

// reach adds to seen the schema of ref and every schema under it.
func reach(ref *openapi3.SchemaRef, seen map[*openapi3.Schema]bool) {
	if ref == nil || seen[ref.Value] {
		return
	}
	s := ref.Value
	seen[s] = true
	for _, under := range slices.Concat(slices.Collect(maps.Values(s.Properties)), s.AllOf, s.OneOf, s.AnyOf) {
		reach(under, seen)
	}
	reach(s.Items, seen)
	reach(s.AdditionalProperties.Schema, seen)
}

// The texts written out are the problem codes a documentation page does not
// show: at the end of an operation's description the codes of its
// x-problem-codes, at the end of the API's every code there is, each with
// the status it is answered with (api/problem-codes.json).
func TestTheDocumentWritesOutTheProblemCodes(t *testing.T) {
	contract, public := documents(t)
	var source struct {
		Codes map[string]struct{ Status int }
	}
	readJSON(t, "problem-codes.json", &source)
	var storage struct {
		Codes []string `json:"x-problem-codes"`
	}
	readJSON(t, "storage-local.json", &storage)
	withStatus := func(codes []string) map[string]int {
		statuses := make(map[string]int, len(codes))
		for _, code := range codes {
			statuses[code] = source.Codes[code].Status
		}
		return statuses
	}

	every := slices.Concat(codesOf(t, contract.Extensions), []string{"unauthorized", "not_found"}, storage.Codes)
	for path, item := range contract.Paths.Map() {
		for method, op := range item.Operations() {
			codes := codesOf(t, op.Extensions)
			every = append(every, codes...)
			_, added := splitText(t, op.OperationID, public.Paths.Value(path).GetOperation(method).Description, op.Description)
			got := map[string]int{}
			for _, group := range inText.FindAllStringSubmatch(added, -1) {
				for _, code := range strings.Split(group[2], ", ") {
					got[strings.Trim(code, "`")], _ = strconv.Atoi(group[1])
				}
			}
			if want := withStatus(codes); !maps.Equal(got, want) {
				t.Errorf("%s: the document writes out %v, want the contract's %v", op.OperationID, got, want)
			}
		}
	}

	_, added := splitText(t, "the API", public.Info.Description, contract.Info.Description)
	got := map[string]int{}
	for _, line := range inList.FindAllStringSubmatch(added, -1) {
		got[line[2]], _ = strconv.Atoi(line[1])
	}
	if want := withStatus(every); !maps.Equal(got, want) {
		t.Errorf("the API's description lists %v, want every code of the contract %v", got, want)
	}
}

// inText matches one status of an operation's text and its codes, "404
// `issue.not_found`, `project.not_found`", and inList one code of the API's:
// its status, the code and what it means.
var (
	inText = regexp.MustCompile("(\\d{3}) (`[a-z_.]+`(?:, `[a-z_.]+`)*)")
	inList = regexp.MustCompile("(?m)^- (\\d{3}) `([a-z_.]+)`: .+\\.$")
)

// documents are the bundled contract and the embedded document.
func documents(t *testing.T) (contract, public *openapi3.T) {
	t.Helper()
	contract, err := openapi3.NewLoader().LoadFromFile(filepath.Join(apiDir, "dist", "openapi.yaml"))
	if err != nil {
		t.Fatalf("load the contract: %v", err)
	}
	public, err = openapi3.NewLoader().LoadFromData(OpenAPI())
	if err != nil {
		t.Fatalf("load the embedded document: %v", err)
	}
	return contract, public
}

// splitText splits a description of the embedded document into the
// contract's and what is written out after it. It fails t when the text does
// not go on from the contract's.
func splitText(t *testing.T, of, public, contract string) (kept, added string) {
	t.Helper()
	added, ok := strings.CutPrefix(public, contract+"\n\n")
	if !ok {
		t.Errorf("%s: the document's description does not go on from the contract's:\n%q\n%q", of, public, contract)
	}
	return contract, added
}

// codesOf are the x-problem-codes of ext.
func codesOf(t *testing.T, ext map[string]any) []string {
	t.Helper()
	list, ok := ext["x-problem-codes"].([]any)
	if !ok {
		t.Fatalf("x-problem-codes = %v, want a list", ext["x-problem-codes"])
	}
	codes := make([]string, len(list))
	for i, code := range list {
		codes[i], _ = code.(string)
	}
	return codes
}

// readJSON reads a file of api/ into value.
func readJSON(t *testing.T, name string, value any) {
	t.Helper()
	data, err := os.ReadFile(filepath.Join(apiDir, name))
	if err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal(data, value); err != nil {
		t.Fatalf("%s: %v", name, err)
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
