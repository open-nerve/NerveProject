// Package apitest checks HTTP responses against nerve's OpenAPI contract,
// api/dist/openapi.yaml, with kin-openapi. Architecture rule 8 lets only
// tests import this package, which keeps it out of the nerve binary. That
// kin-openapi stays out of the binary by any other route too (generated code
// with an embedded spec, a validator middleware) is guarded separately, by
// archtest's check of the binary's transitive dependencies.
package apitest

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"path/filepath"
	"regexp"
	"runtime"
	"slices"
	"strings"
	"sync"
	"testing"

	"github.com/getkin/kin-openapi/openapi3"
	"github.com/getkin/kin-openapi/openapi3filter"
	"github.com/getkin/kin-openapi/routers"
	"github.com/getkin/kin-openapi/routers/legacy"
)

// Contract is the loaded and validated OpenAPI document.
type Contract struct {
	doc    *openapi3.T
	router routers.Router
	// statuses are the statuses of the problem codes (api/problem-codes.json),
	// nil for a document of this package's own tests that gives none.
	statuses map[string]int
}

// contract is the document of api/dist/openapi.yaml with the statuses of the
// problem codes, read once in a test binary. Nothing changes it after, and
// parallel tests share it.
var contract = sync.OnceValues(func() (*Contract, error) {
	c, err := load(contractPath())
	if err != nil {
		return nil, err
	}
	if c.statuses, err = problemStatuses(filepath.Join(apiDir(), "problem-codes.json")); err != nil {
		return nil, err
	}
	return c, nil
})

// Load returns the contract, api/dist/openapi.yaml, and fails t unless it is
// a valid OpenAPI document.
func Load(t testing.TB) *Contract {
	t.Helper()
	c, err := contract()
	if err != nil {
		t.Fatal(err)
	}
	return c
}

// CheckResponse fails t unless res, the response to req, is documented by
// req's operation: the status, the Content-Type, the body schema and, for a
// problem, a code the operation may answer (x-problem-codes, M2 design
// 3.11) under the code's one status. The code is recorded for Main and
// Answers.
// res.Body stays readable for the caller.
func (c *Contract) CheckResponse(t testing.TB, req *http.Request, res *http.Response) {
	t.Helper()
	body, err := io.ReadAll(res.Body)
	if err != nil {
		t.Fatalf("read response body: %v", err)
	}
	res.Body = io.NopCloser(bytes.NewReader(body))
	test, _, _ := strings.Cut(t.Name(), "/")
	if err := c.validateResponse(test, req, res.StatusCode, res.Header, body); err != nil {
		t.Errorf("%s %s answered %d %s: %v", req.Method, req.URL.Path, res.StatusCode, body, err)
	}
}

// CheckRequest fails t unless req, a request a test is about to send, is
// documented: path, method, parameters and body. Security is not checked:
// tests send tokens the contract cannot judge. req.Body stays readable. A
// test that sends a request breaking the contract on purpose skips it.
func (c *Contract) CheckRequest(t testing.TB, req *http.Request) {
	t.Helper()
	if err := c.validateRequest(req); err != nil {
		t.Errorf("%s %s does not follow the contract: %v", req.Method, req.URL.Path, err)
	}
}

// CheckSchema fails t unless body is a JSON value valid against the schema
// components.schemas[name], e.g. "Problem".
func (c *Contract) CheckSchema(t testing.TB, name string, body []byte) {
	t.Helper()
	if err := c.validateSchema(name, body); err != nil {
		t.Errorf("%s: %v", body, err)
	}
}

// Enum returns the string enum of property in components.schemas[name], e.g.
// Enum(t, "FieldError", "code") for the field codes, and fails t unless the
// property has one. Of a property that may be null too, written as the
// authoring rules ask (oneOf or anyOf with {type: 'null'}), it is the enum
// of the other schema.
func (c *Contract) Enum(t testing.TB, name, property string) []string {
	t.Helper()
	values, err := c.enum(name, property)
	if err != nil {
		t.Fatal(err)
	}
	return values
}

// ParameterEnum returns the string enum of a query parameter, e.g.
// ParameterEnum(t, "searchIssues", "for"), or of the items of one that takes
// several, and fails t unless the operation has the parameter and there is
// an enum.
func (c *Contract) ParameterEnum(t testing.TB, operationID, name string) []string {
	t.Helper()
	values, err := c.parameterEnum(operationID, name)
	if err != nil {
		t.Fatal(err)
	}
	return values
}

// Description returns the description of property in components.schemas[name],
// and fails t unless the property has one. A list of words that grows with
// nerve is there, not in an enum; Words reads it.
func (c *Contract) Description(t testing.TB, name, property string) string {
	t.Helper()
	schema, ok := c.doc.Components.Schemas[name]
	if !ok || schema.Value.Properties[property] == nil || schema.Value.Properties[property].Value.Description == "" {
		t.Fatalf("the contract describes no %s.%s", name, property)
	}
	return schema.Value.Properties[property].Value.Description
}

// Texts returns the contract's descriptions and summaries, by where they
// stand.
func (c *Contract) Texts(t testing.TB) map[string]string {
	t.Helper()
	texts, err := textsOf(c.doc)
	if err != nil {
		t.Fatal(err)
	}
	return texts
}

func textsOf(doc *openapi3.T) (map[string]string, error) {
	raw, err := json.Marshal(doc)
	if err != nil {
		return nil, err
	}
	var tree any
	if err := json.Unmarshal(raw, &tree); err != nil {
		return nil, err
	}
	texts := map[string]string{}
	var walk func(where string, node any)
	walk = func(where string, node any) {
		switch node := node.(type) {
		case map[string]any:
			for key, value := range node {
				if text, ok := value.(string); ok && (key == "description" || key == "summary") {
					texts[where+"/"+key] = text
					continue
				}
				walk(where+"/"+key, value)
			}
		case []any:
			for n, value := range node {
				walk(fmt.Sprintf("%s/%d", where, n), value)
			}
		}
	}
	walk("", tree)
	return texts, nil
}

// Words returns the words a description gives in backticks, sorted.
func Words(description string) []string {
	var words []string
	for _, match := range wordInText.FindAllStringSubmatch(description, -1) {
		words = append(words, match[1])
	}
	slices.Sort(words)
	return words
}

var wordInText = regexp.MustCompile("`([a-z_]+)`")

// apiDir locates the repository's api/ from this file, five directories below
// the repository root (tests run without -trimpath).
func apiDir() string {
	_, file, _, _ := runtime.Caller(0)
	return filepath.Join(filepath.Dir(file), "..", "..", "..", "..", "..", "api")
}

// contractPath is api/dist/openapi.yaml, the bundled contract.
func contractPath() string {
	return filepath.Join(apiDir(), "dist", "openapi.yaml")
}

// newLoader returns the loader for contract documents. IncludeOrigin records
// the keywords each schema spells out: the authoring-rules test needs them to
// see `const: null` and `nullable: false`, which the decoded fields cannot
// tell from an absent keyword.
func newLoader() *openapi3.Loader {
	loader := openapi3.NewLoader()
	loader.IncludeOrigin = true
	return loader
}

func load(path string) (*Contract, error) {
	loader := newLoader()
	doc, err := loader.LoadFromFile(path)
	if err != nil {
		return nil, fmt.Errorf("load %s: %w", path, err)
	}
	if err := doc.Validate(loader.Context); err != nil {
		return nil, fmt.Errorf("validate %s: %w", path, err)
	}
	// Route by path and method only: with servers, the router would also
	// match each request's scheme and host, which no test host satisfies.
	doc.Servers = nil
	for _, item := range doc.Paths.Map() {
		item.Servers = nil
		for _, op := range item.Operations() {
			op.Servers = nil
		}
	}
	router, err := legacy.NewRouter(doc)
	if err != nil {
		return nil, fmt.Errorf("route %s: %w", path, err)
	}
	return &Contract{doc: doc, router: router}, nil
}

func (c *Contract) validateResponse(test string, req *http.Request, status int, header http.Header, body []byte) error {
	route, pathParams, err := c.router.FindRoute(req)
	if err != nil {
		return fmt.Errorf("no documented operation: %w", err)
	}
	in := &openapi3filter.ResponseValidationInput{
		RequestValidationInput: &openapi3filter.RequestValidationInput{Request: req, PathParams: pathParams, Route: route},
		Status:                 status,
		Header:                 header,
		Options:                &openapi3filter.Options{IncludeResponseStatus: true, MultiError: true},
	}
	in.SetBodyBytes(body)
	if err := openapi3filter.ValidateResponse(context.Background(), in); err != nil {
		return err
	}
	return c.checkProblemCode(test, route.Operation, status, header, body)
}

func (c *Contract) validateRequest(req *http.Request) error {
	var body []byte
	if req.Body != nil {
		var err error
		if body, err = io.ReadAll(req.Body); err != nil {
			return fmt.Errorf("read request body: %w", err)
		}
	}
	defer func() { req.Body = io.NopCloser(bytes.NewReader(body)) }()
	req.Body = io.NopCloser(bytes.NewReader(body))
	route, pathParams, err := c.router.FindRoute(req)
	if err != nil {
		return fmt.Errorf("no documented operation: %w", err)
	}
	// SkipSettingDefaults: a checked request is sent as the test wrote it,
	// so that a parameter left out reaches the server's own default
	// (M7-M8-06.1; M8 P3b spec R10). Unset, kin-openapi writes a
	// parameter's documented default into the request, re-encoding the
	// whole query for one, and a body property's into the body wherever
	// it validates the body itself.
	return openapi3filter.ValidateRequest(context.Background(), &openapi3filter.RequestValidationInput{
		Request:    req,
		PathParams: pathParams,
		Route:      route,
		Options: &openapi3filter.Options{AuthenticationFunc: openapi3filter.NoopAuthenticationFunc, MultiError: true,
			SkipSettingDefaults: true},
	})
}

func (c *Contract) validateSchema(name string, body []byte) error {
	schema, ok := c.doc.Components.Schemas[name]
	if !ok {
		return fmt.Errorf("no schema %q in the contract", name)
	}
	var value any
	if err := json.Unmarshal(body, &value); err != nil {
		return fmt.Errorf("not JSON: %w", err)
	}
	opts := []openapi3.SchemaValidationOption{openapi3.MultiErrors()}
	if c.doc.IsOpenAPI31OrLater() {
		opts = append(opts, openapi3.EnableJSONSchema2020())
	}
	return schema.Value.VisitJSON(value, opts...)
}

func (c *Contract) enum(name, property string) ([]string, error) {
	schema, ok := c.doc.Components.Schemas[name]
	if !ok {
		return nil, fmt.Errorf("no schema %q in the contract", name)
	}
	prop, ok := schema.Value.Properties[property]
	if !ok {
		return nil, fmt.Errorf("%s has no property %s", name, property)
	}
	return stringEnum(name+"."+property, besidesNull(prop.Value))
}

// besidesNull is what s may be other than null when it is one of two
// schemas, null and another; else s itself.
func besidesNull(s *openapi3.Schema) *openapi3.Schema {
	either := slices.Concat(s.OneOf, s.AnyOf)
	if len(either) == 2 {
		for i, ref := range either {
			if ref.Value.Type.Is(openapi3.TypeNull) {
				return either[1-i].Value
			}
		}
	}
	return s
}

func (c *Contract) parameterEnum(operationID, name string) ([]string, error) {
	for _, op := range c.Operations() {
		for _, p := range op.inQuery() {
			if op.ID == operationID && p.Name == name {
				s := p.Schema.Value
				if s.Type.Is(openapi3.TypeArray) {
					s = s.Items.Value
				}
				return stringEnum(operationID+"'s "+name, s)
			}
		}
	}
	return nil, fmt.Errorf("no operation %s with a query parameter %s in the contract", operationID, name)
}

// stringEnum is the enum of s, whose place in the contract is what.
func stringEnum(what string, s *openapi3.Schema) ([]string, error) {
	if len(s.Enum) == 0 {
		return nil, fmt.Errorf("%s has no enum", what)
	}
	values := make([]string, len(s.Enum))
	for i, v := range s.Enum {
		word, ok := v.(string)
		if !ok {
			return nil, fmt.Errorf("%s: enum value %v is not a string", what, v)
		}
		values[i] = word
	}
	return values, nil
}
