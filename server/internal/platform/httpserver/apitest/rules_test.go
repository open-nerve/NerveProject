package apitest

import (
	"fmt"
	"maps"
	"regexp"
	"slices"
	"strings"
	"testing"

	"github.com/getkin/kin-openapi/openapi3"
)

// TestContractFollowsAuthoringRules holds api/dist/openapi.yaml to the
// authoring rules of spec P3 2.4. Generated Go code and the TS client rely
// on them, but neither the bundler nor doc.Validate enforces them.
func TestContractFollowsAuthoringRules(t *testing.T) {
	c := Load(t)
	if c.doc.Paths.Len() == 0 {
		t.Fatal("the contract has no paths")
	}
	modules, err := moduleNames()
	if err != nil || len(modules) == 0 {
		t.Fatalf("module files = %q, %v; want at least one", modules, err)
	}
	for _, v := range authoringViolations(c.doc, modules) {
		t.Error(v)
	}
}

// pathOwners maps every path of api/modules/*.yaml to its module.
func pathOwners(t *testing.T) map[string]string {
	t.Helper()
	names, err := moduleNames()
	if err != nil || len(names) == 0 {
		t.Fatalf("module files = %q, %v; want at least one", names, err)
	}
	owners := map[string]string{}
	for _, name := range names {
		doc, err := loadModule(name)
		if err != nil {
			t.Fatal(err)
		}
		for path := range doc.Paths.Map() {
			owners[path] = name
		}
	}
	return owners
}

// Go serves every path of api/modules/*.yaml, but the TS client and the
// contract tests know only the paths that the root api/openapi.yaml lists.
func TestRootListsEveryModulePath(t *testing.T) {
	c := Load(t)
	owners := pathOwners(t)
	for _, path := range slices.Sorted(maps.Keys(owners)) {
		if c.doc.Paths.Value(path) == nil {
			t.Errorf("api/modules/%s.yaml declares %s, which api/dist/openapi.yaml lacks: list it in api/openapi.yaml and run make gen",
				owners[path], path)
		}
	}
}

// The permission matrix (bootstrap) finds a module's operations by tag, so
// every operation of api/modules/<m>.yaml carries exactly the tag <m>.
func TestEveryOperationIsTaggedWithItsModule(t *testing.T) {
	names, err := moduleNames()
	if err != nil || len(names) == 0 {
		t.Fatalf("module files = %q, %v; want at least one", names, err)
	}
	for _, name := range names {
		doc, err := loadModule(name)
		if err != nil {
			t.Fatal(err)
		}
		for _, path := range slices.Sorted(maps.Keys(doc.Paths.Map())) {
			ops := doc.Paths.Value(path).Operations()
			for _, method := range slices.Sorted(maps.Keys(ops)) {
				if tags := ops[method].Tags; !slices.Equal(tags, []string{name}) {
					t.Errorf("%s %s in api/modules/%s.yaml: tags = %q, want [%q]", method, path, name, tags, name)
				}
			}
		}
	}
}

// authoringViolations reports where doc breaks the authoring rules of spec P3
// 2.4 and M2 design 3.11–3.12, as M3 design 11.7 revises them; modules are
// nerve's modules, those with a file in api/modules/. It takes the document
// so that each check is proven on hand-built bad documents
// (rules_cases_test.go) as well as applied to the real contract.
func authoringViolations(doc *openapi3.T, modules []string) []string {
	r := &ruleCheck{doc: doc, modules: modules, lowerCamel: regexp.MustCompile(`^[a-z][A-Za-z0-9]*$`)}
	r.topCodes()
	for _, path := range slices.Sorted(maps.Keys(doc.Paths.Map())) {
		r.path(path, doc.Paths.Value(path))
	}
	for _, name := range slices.Sorted(maps.Keys(doc.Webhooks)) {
		r.outbound("webhooks/"+name, doc.Webhooks[name])
	}
	if doc.Components != nil {
		r.components(doc.Components)
	}
	return r.found
}

// ruleCheck walks one document and collects its violations: path checks the
// /api/v0/ prefix, operation the operationId, tags, default problem,
// security and problem codes, outbound the webhooks: root's items,
// parameter and requestBody the shapes the whole-program tests build, and
// schema the keywords that oapi-codegen mistranslates and, through
// closedObject, additionalProperties.
type ruleCheck struct {
	doc        *openapi3.T
	modules    []string
	lowerCamel *regexp.Regexp
	found      []string
}

func (r *ruleCheck) report(where, format string, args ...any) {
	r.found = append(r.found, where+": "+fmt.Sprintf(format, args...))
}

func (r *ruleCheck) path(path string, item *openapi3.PathItem) {
	if !strings.HasPrefix(path, "/api/v0/") {
		r.report(path, "does not start with /api/v0/")
	}
	for _, p := range item.Parameters {
		r.parameter(path+" parameters/"+p.Value.Name, p)
	}
	ops := item.Operations()
	for _, method := range slices.Sorted(maps.Keys(ops)) {
		r.operation(method+" "+path, ops[method])
	}
}

// topCodes checks the codes every operation can answer: only platform
// codes, listed once at the top level.
func (r *ruleCheck) topCodes() {
	codes, present, err := problemCodes(r.doc.Extensions)
	switch {
	case err != nil:
		r.report("top level", "%v", err)
	case !present:
		r.report("top level", "has no %s", problemCodesKey)
	}
	for _, code := range codes {
		if !slices.Contains(platformCodes, code) {
			r.report("top level", "%s holds %q, which is not a platform code", problemCodesKey, code)
		}
	}
}

// security: every operation declares its own security, [{bearer: []}] or []
// for a public one (M0-P3 handoff 3): the bundler drops a module file's
// top-level security, and doc.Validate accepts a reference to a scheme the
// bundle lacks.
func (r *ruleCheck) security(where string, op *openapi3.Operation) {
	if op.Security == nil {
		r.report(where, "declares no security; write [{bearer: []}], or [] for a public operation")
		return
	}
	for _, req := range *op.Security {
		for _, name := range slices.Sorted(maps.Keys(req)) {
			if r.doc.Components == nil || r.doc.Components.SecuritySchemes[name] == nil {
				r.report(where, "security scheme %q is not declared in components.securitySchemes", name)
			}
		}
	}
}

// problemCodes: every operation lists the codes it can answer beyond the
// top-level ones (M2 design 3.11). A module's code is prefixed with a module
// of nerve, the one that refuses, which need not be the file that declares
// the path (M3 design 11.7): a project operation answers
// workspace.not_found. A code without prefix is a platform code.
func (r *ruleCheck) problemCodes(where string, op *openapi3.Operation) {
	codes, present, err := problemCodes(op.Extensions)
	switch {
	case err != nil:
		r.report(where, "%v", err)
	case !present:
		r.report(where, "has no %s; write [] when it answers only the top-level codes", problemCodesKey)
	}
	for _, code := range codes {
		prefix, _, prefixed := strings.Cut(code, ".")
		switch {
		case !codePattern.MatchString(code):
			r.report(where, "problem code %q is not spelled [module.]lower_snake", code)
		case prefixed && !slices.Contains(r.modules, prefix):
			r.report(where, "problem code %q is prefixed with %q, which is not a module: want one of %q", code, prefix, r.modules)
		case !prefixed && !slices.Contains(platformCodes, code):
			r.report(where, "problem code %q has no module prefix and is not a platform code", code)
		}
	}
}

func (r *ruleCheck) operation(where string, op *openapi3.Operation) {
	r.security(where, op)
	r.problemCodes(where, op)
	if !r.lowerCamel.MatchString(op.OperationID) {
		r.report(where, "operationId %q is not lower camelCase", op.OperationID)
	}
	if len(op.Tags) == 0 {
		r.report(where, "has no tag")
	}
	for _, tag := range op.Tags {
		if r.doc.Tags.Get(tag) == nil {
			r.report(where, "tag %q is not declared in the top-level tags", tag)
		}
	}
	if !r.defaultIsProblem(op) {
		r.report(where, "has no default response whose application/problem+json schema is the Problem component")
	}
	for _, p := range op.Parameters {
		r.parameter(where+" parameters/"+p.Value.Name, p)
	}
	if body := op.RequestBody; body != nil && body.Ref == "" {
		r.requestBody(where+" requestBody", body.Value.Content)
	}
	responses := op.Responses.Map()
	for _, status := range slices.Sorted(maps.Keys(responses)) {
		r.response(where+" responses/"+status, responses[status])
	}
}

// deliveryHeaders are the headers each delivery of a webhook carries (M8
// design 3.4).
var deliveryHeaders = []string{"X-Nerve-Event", "X-Nerve-Delivery", "X-Nerve-Signature"}

// outbound checks an item of the webhooks: root, a request nerve posts to
// a receiver and no operation of nerve's (M8 P2c spec §2.6, R3): a post
// alone, tagged webhook; security left out or exactly [], as nerve asks for
// no credential (re-106 m8); neither problem codes nor an operationId; the
// delivery headers, each required; a required body of application/json
// alone whose schema is a $ref to its envelope, a component closedObject
// checks; and a 2XX answer alone.
func (r *ruleCheck) outbound(where string, item *openapi3.PathItem) {
	op := item.Post
	if ops := item.Operations(); op == nil || len(ops) != 1 {
		r.report(where, "has %q; want a post alone", slices.Sorted(maps.Keys(ops)))
	}
	if op == nil {
		return
	}
	if op.Security != nil && len(*op.Security) > 0 {
		r.report(where, "declares security; a delivery asks for no credential: write [] or leave it out")
	}
	if _, present := op.Extensions[problemCodesKey]; present {
		r.report(where, "has %s, which only nerve's operations answer", problemCodesKey)
	}
	if op.OperationID != "" {
		r.report(where, "has operationId %q, which only nerve's operations have", op.OperationID)
	}
	if !slices.Equal(op.Tags, []string{"webhook"}) {
		r.report(where, "tags = %q, want [webhook]", op.Tags)
	}
	for _, name := range deliveryHeaders {
		if p := op.Parameters.GetByInAndName("header", name); p == nil || !p.Required {
			r.report(where, "does not require the header %s", name)
		}
	}
	for _, p := range op.Parameters {
		r.parameter(where+" parameters/"+p.Value.Name, p)
	}
	if body := op.RequestBody; body == nil || !body.Value.Required || len(body.Value.Content) != 1 ||
		body.Value.Content["application/json"] == nil || body.Value.Content["application/json"].Schema.Ref == "" {
		r.report(where, "has no required requestBody of application/json alone whose schema is a $ref to its envelope")
	}
	responses := op.Responses.Map()
	statuses := slices.Sorted(maps.Keys(responses))
	if !slices.Equal(statuses, []string{"2XX"}) {
		r.report(where, "answers %q; want 2XX alone", statuses)
	}
	for _, status := range statuses {
		r.response(where+" responses/"+status, responses[status])
	}
}

// defaultIsProblem compares by schema identity: the bundler turns every
// reference into a local $ref, and the loader resolves each one to the
// component's own *Schema.
func (r *ruleCheck) defaultIsProblem(op *openapi3.Operation) bool {
	res := op.Responses.Default()
	if r.doc.Components == nil || res == nil || res.Value == nil {
		return false
	}
	problem := r.doc.Components.Schemas["Problem"]
	media := res.Value.Content["application/problem+json"]
	return problem != nil && media != nil && media.Schema != nil && media.Schema.Value == problem.Value
}

func (r *ruleCheck) components(c *openapi3.Components) {
	for _, name := range slices.Sorted(maps.Keys(c.Schemas)) {
		r.schema("components/schemas/"+name, c.Schemas[name])
	}
	for _, name := range slices.Sorted(maps.Keys(c.Parameters)) {
		r.parameter("components/parameters/"+name, c.Parameters[name])
	}
	for _, name := range slices.Sorted(maps.Keys(c.Headers)) {
		if h := c.Headers[name]; h.Ref == "" {
			r.schema("components/headers/"+name, h.Value.Schema)
		}
	}
	for _, name := range slices.Sorted(maps.Keys(c.RequestBodies)) {
		if body := c.RequestBodies[name]; body.Ref == "" {
			r.requestBody("components/requestBodies/"+name, body.Value.Content)
		}
	}
	for _, name := range slices.Sorted(maps.Keys(c.Responses)) {
		r.response("components/responses/"+name, c.Responses[name])
	}
}

// closedObject lets contract tests catch undocumented fields: every object
// schema, a component or an inline one, must set additionalProperties: false.
// The rule targets response objects and is applied to request schemas as
// well, where it keeps the decoder's case-insensitive match of field names
// out of reach (M2 design 3.11, invariant 2). Exempt are
// composition wrappers (allOf, oneOf or anyOf without properties of their
// own): additionalProperties does not see the subschemas' properties, so
// closing a wrapper would reject every instance.
func (r *ruleCheck) closedObject(where string, ref *openapi3.SchemaRef) {
	s := ref.Value
	if ref.Ref != "" || !s.Type.Includes("object") {
		return
	}
	if len(s.Properties) == 0 && len(s.AllOf)+len(s.OneOf)+len(s.AnyOf) > 0 {
		return
	}
	if closed := s.AdditionalProperties.Has; closed == nil || *closed {
		r.report(where, "object schema does not set additionalProperties: false")
	}
}

// parameter: a parameter declares schema, not content. The whole-program
// tests fill each parameter from its schema (Operation.Target).
func (r *ruleCheck) parameter(where string, p *openapi3.ParameterRef) {
	if p.Ref != "" {
		return
	}
	if len(p.Value.Content) > 0 {
		r.report(where, "declares content; write schema")
	}
	r.schema(where, p.Value.Schema)
	r.content(where, p.Value.Content)
}

// requestBody: a JSON request body is an object, which can take new
// properties without breaking clients. The whole-program tests build every
// body as one (Operation.BodyCases).
func (r *ruleCheck) requestBody(where string, content openapi3.Content) {
	if media := content.Get("application/json"); media != nil && media.Schema != nil && !isObject(media.Schema.Value) {
		r.report(where, "application/json schema is not an object")
	}
	r.content(where, content)
}

func (r *ruleCheck) response(where string, res *openapi3.ResponseRef) {
	if res.Ref != "" {
		return
	}
	for _, name := range slices.Sorted(maps.Keys(res.Value.Headers)) {
		if h := res.Value.Headers[name]; h.Ref == "" {
			r.schema(where+" headers/"+name, h.Value.Schema)
		}
	}
	r.content(where, res.Value.Content)
}

func (r *ruleCheck) content(where string, content openapi3.Content) {
	for _, media := range slices.Sorted(maps.Keys(content)) {
		r.schema(where+" "+media, content[media].Schema)
	}
}

// schema checks that an object is closed and the keywords that oapi-codegen
// mistranslates, in the schema and, recursively, its inline subschemas; a
// $ref is checked where its target is defined. kin-openapi decodes `nullable: false` and `const: null` to zero
// values that look like an absent keyword, so the keys the loader recorded
// per schema (Origin) are checked as well as the decoded fields. Walking the
// raw YAML instead would need a direct YAML dependency and would have to
// tell a schema's keywords from, say, a property named const.
func (r *ruleCheck) schema(where string, ref *openapi3.SchemaRef) {
	if ref == nil || ref.Ref != "" || ref.Value == nil {
		return
	}
	r.closedObject(where, ref)
	s := ref.Value
	if s.Nullable || spells(s, "nullable") {
		r.report(where, "uses nullable, the OpenAPI 3.0 keyword; write type: [T, 'null']")
	}
	if s.Const != nil || spells(s, "const") {
		r.report(where, "uses const, which oapi-codegen turns into interface{}; write a single-value enum")
	}
	if slices.Contains(s.Enum, nil) {
		r.report(where, `has null in enum, which adds a "<nil>" Go constant; write oneOf: [{$ref: …}, {type: 'null'}]`)
	}
	for _, name := range slices.Sorted(maps.Keys(s.Properties)) {
		r.schema(where+"/properties/"+name, s.Properties[name])
	}
	r.schema(where+"/items", s.Items)
	r.schema(where+"/additionalProperties", s.AdditionalProperties.Schema)
	r.schema(where+"/not", s.Not)
	for _, list := range []struct {
		keyword string
		refs    openapi3.SchemaRefs
	}{{"allOf", s.AllOf}, {"oneOf", s.OneOf}, {"anyOf", s.AnyOf}} {
		for i, sub := range list.refs {
			r.schema(fmt.Sprintf("%s/%s/%d", where, list.keyword, i), sub)
		}
	}
}

// spells reports whether the source of s wrote keyword, whatever its value.
func spells(s *openapi3.Schema, keyword string) bool {
	if s.Origin == nil {
		return false
	}
	_, ok := s.Origin.Fields.Lookup(keyword)
	return ok
}
