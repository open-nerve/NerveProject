package apitest

import (
	"slices"
	"strings"
	"testing"
)

// ruleCasesBase follows every authoring rule; each case of
// TestAuthoringRulesReportViolations breaks exactly one.
const ruleCasesBase = `
openapi: 3.1.0
info: {title: rule cases, version: v0}
x-problem-codes: [bad_request, internal_error]
tags:
  - name: things
paths:
  /api/v0/things:
    get:
      operationId: listThings
      tags: [things]
      security: [{bearer: []}]
      x-problem-codes: [not_found]
      parameters:
        - {name: kind, in: query, schema: {type: string, enum: [a, b]}}
      responses:
        '200':
          description: The things.
          content:
            application/json:
              schema: {$ref: '#/components/schemas/Thing'}
        default:
          $ref: '#/components/responses/Problem'
components:
  securitySchemes:
    bearer: {type: http, scheme: bearer}
  responses:
    Problem:
      description: Error.
      content:
        application/problem+json:
          schema: {$ref: '#/components/schemas/Problem'}
  schemas:
    Problem:
      type: object
      additionalProperties: false
      properties:
        code: {type: string}
    Thing:
      type: object
      additionalProperties: false
      properties:
        name: {type: string}
        note: {type: [string, 'null']}
        labels: {type: array, items: {type: string}}
    Target:
      oneOf:
        - $ref: '#/components/schemas/Thing'
        - {type: 'null'}
    Named:
      type: object
      allOf:
        - $ref: '#/components/schemas/Thing'
        - {required: [name]}
`

// ruleCasesModules are the modules of the cases: things declares the base's
// path, and stuff is another module.
var ruleCasesModules = []string{"stuff", "things"}

// A code prefixed with a module passes: the module's own, or another
// module's, which refused (M3 design 11.7); and forbidden, the platform code
// of the access module.
func TestModuleCodesPass(t *testing.T) {
	doc := parse(t, strings.Replace(ruleCasesBase, "x-problem-codes: [not_found]",
		"x-problem-codes: [things.taken, stuff.not_found, forbidden, validation_failed]", 1))
	if got := authoringViolations(doc, ruleCasesModules); len(got) != 0 {
		t.Errorf("violations = %q, want none", got)
	}
}

// TestAuthoringRulesReportViolations proves each check of
// authoringViolations on a hand-built document, since the real contract
// passes them all.
func TestAuthoringRulesReportViolations(t *testing.T) {
	if got := authoringViolations(parse(t, ruleCasesBase), ruleCasesModules); len(got) != 0 {
		t.Fatalf("the base document breaks rules: %q", got)
	}
	const (
		noProblem = "GET /api/v0/things: has no default response whose application/problem+json schema is the Problem component"
		nullable  = ": uses nullable, the OpenAPI 3.0 keyword; write type: [T, 'null']"
		constant  = ": uses const, which oapi-codegen turns into interface{}; write a single-value enum"
		nullEnum  = `: has null in enum, which adds a "<nil>" Go constant; write oneOf: [{$ref: …}, {type: 'null'}]`
		open      = ": object schema does not set additionalProperties: false"
		thing     = "    Thing:\n      type: object\n      additionalProperties: false\n"
	)
	tests := []struct {
		name, old, new, want string
	}{
		{"path outside /api/v0/", "  /api/v0/things:", "  /things:", "/things: does not start with /api/v0/"},
		{"operationId not lower camelCase", "operationId: listThings", "operationId: ListThings",
			`GET /api/v0/things: operationId "ListThings" is not lower camelCase`},
		{"no operationId", "      operationId: listThings\n", "", `GET /api/v0/things: operationId "" is not lower camelCase`},
		{"no tag", "      tags: [things]\n", "", "GET /api/v0/things: has no tag"},
		{"undeclared tag", "tags: [things]", "tags: [stuff]", `GET /api/v0/things: tag "stuff" is not declared in the top-level tags`},
		{"no default response", "        default:\n          $ref: '#/components/responses/Problem'\n", "", noProblem},
		{"default with another schema", "schema: {$ref: '#/components/schemas/Problem'}", "schema: {$ref: '#/components/schemas/Thing'}", noProblem},
		{"default as application/json", "        application/problem+json:\n", "        application/json:\n", noProblem},
		{"nullable", "note: {type: [string, 'null']}", "note: {type: string, nullable: true}", "components/schemas/Thing/properties/note" + nullable},
		{"nullable: false", "note: {type: [string, 'null']}", "note: {type: string, nullable: false}", "components/schemas/Thing/properties/note" + nullable},
		{"const", "name: {type: string}", "name: {type: string, const: thing}", "components/schemas/Thing/properties/name" + constant},
		{"const: null", "name: {type: string}", "name: {const: null}", "components/schemas/Thing/properties/name" + constant},
		{"null in enum", "note: {type: [string, 'null']}", "note: {type: [string, 'null'], enum: [a, null]}", "components/schemas/Thing/properties/note" + nullEnum},
		{"in items", "items: {type: string}", "items: {type: string, nullable: true}", "components/schemas/Thing/properties/labels/items" + nullable},
		{"in oneOf", "- {type: 'null'}", "- {const: null}", "components/schemas/Target/oneOf/1" + constant},
		{"in allOf", "- {required: [name]}", "- {required: [name], nullable: true}", "components/schemas/Named/allOf/1" + nullable},
		{"in a parameter", "enum: [a, b]", "enum: [a, null]", "GET /api/v0/things parameters/kind" + nullEnum},
		{"in an inline response schema", "schema: {$ref: '#/components/schemas/Thing'}", "schema: {type: string, const: x}",
			"GET /api/v0/things responses/200 application/json" + constant},
		{"open object", thing, "    Thing:\n      type: object\n", "components/schemas/Thing" + open},
		{"additionalProperties: true", thing, "    Thing:\n      type: object\n      additionalProperties: true\n", "components/schemas/Thing" + open},
		{"open inline object", "        labels: {type: array, items: {type: string}}\n",
			"        labels: {type: array, items: {type: string}}\n        nested: {type: object, properties: {a: {type: string}}}\n",
			"components/schemas/Thing/properties/nested" + open},
		{"open object in items", "items: {type: string}", "items: {type: object, properties: {a: {type: string}}}",
			"components/schemas/Thing/properties/labels/items" + open},
		{"composition with properties of its own", "    Named:\n      type: object\n",
			"    Named:\n      type: object\n      properties: {id: {type: string}}\n", "components/schemas/Named" + open},
		{"parameter with content", "- {name: kind, in: query, schema: {type: string, enum: [a, b]}}",
			"- {name: kind, in: query, content: {application/json: {schema: {type: string}}}}",
			"GET /api/v0/things parameters/kind: declares content; write schema"},
		{"component parameter with content", "  schemas:\n    Problem:",
			"  parameters:\n    Kind: {name: kind, in: query, content: {application/json: {schema: {type: string}}}}\n  schemas:\n    Problem:",
			"components/parameters/Kind: declares content; write schema"},
		{"path parameter with content", "  /api/v0/things:\n    get:",
			"  /api/v0/things:\n    parameters:\n      - {name: view, in: query, content: {application/json: {schema: {type: string}}}}\n    get:",
			"/api/v0/things parameters/view: declares content; write schema"},
		{"request body that is not an object", "      parameters:\n",
			"      requestBody:\n        content:\n          application/json:\n            schema: {type: array, items: {type: string}}\n      parameters:\n",
			"GET /api/v0/things requestBody: application/json schema is not an object"},
		{"request body component that is not an object", "  schemas:\n    Problem:",
			"  requestBodies:\n    Tags:\n      content:\n        application/json:\n          schema: {type: array, items: {type: string}}\n  schemas:\n    Problem:",
			"components/requestBodies/Tags: application/json schema is not an object"},
		{"no top-level codes", "x-problem-codes: [bad_request, internal_error]\n", "", "top level: has no x-problem-codes"},
		{"module code at the top level", "[bad_request, internal_error]", "[bad_request, things.taken]",
			`top level: x-problem-codes holds "things.taken", which is not a platform code`},
		{"no security", "      security: [{bearer: []}]\n", "",
			"GET /api/v0/things: declares no security; write [{bearer: []}], or [] for a public operation"},
		{"undeclared scheme", "security: [{bearer: []}]", "security: [{apiKey: []}]",
			`GET /api/v0/things: security scheme "apiKey" is not declared in components.securitySchemes`},
		{"no operation codes", "      x-problem-codes: [not_found]\n", "",
			"GET /api/v0/things: has no x-problem-codes; write [] when it answers only the top-level codes"},
		{"codes not a list", "x-problem-codes: [not_found]", "x-problem-codes: not_found",
			"GET /api/v0/things: x-problem-codes is not a list"},
		{"code misspelled", "x-problem-codes: [not_found]", "x-problem-codes: [Things.Taken]",
			`GET /api/v0/things: problem code "Things.Taken" is not spelled [module.]lower_snake`},
		{"code of no module", "x-problem-codes: [not_found]", "x-problem-codes: [nowhere.taken]",
			`GET /api/v0/things: problem code "nowhere.taken" is prefixed with "nowhere", which is not a module: want one of ["stuff" "things"]`},
		{"unprefixed code that is not the platform's", "x-problem-codes: [not_found]", "x-problem-codes: [taken]",
			`GET /api/v0/things: problem code "taken" has no module prefix and is not a platform code`},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if !strings.Contains(ruleCasesBase, tt.old) {
				t.Fatalf("the base document has no %q", tt.old)
			}
			doc := parse(t, strings.Replace(ruleCasesBase, tt.old, tt.new, 1))
			if got := authoringViolations(doc, ruleCasesModules); !slices.Equal(got, []string{tt.want}) {
				t.Errorf("violations = %q, want %q", got, tt.want)
			}
		})
	}
}

// outboundCasesBase is ruleCasesBase with an item of the webhooks: root, a
// request nerve posts to a receiver, that follows every outbound rule; each
// case of TestOutboundItemsFollowTheirRules changes it once.
const outboundCasesBase = ruleCasesBase + `
webhooks:
  thing.created:
    post:
      tags: [webhook]
      summary: A thing was created
      security: []
      parameters:
        - {name: X-Nerve-Event, in: header, required: true, schema: {type: string}}
        - {name: X-Nerve-Delivery, in: header, required: true, schema: {type: string, format: uuid}}
        - {name: X-Nerve-Signature, in: header, required: true, schema: {type: string}}
      requestBody:
        required: true
        content:
          application/json:
            schema:
              $ref: '#/components/schemas/Thing'
      responses:
        '2XX':
          description: Received.
`

// TestOutboundItemsFollowTheirRules proves each outbound rule of
// authoringViolations (M8 P2c spec §2.6, R3) on a hand-built item; each case
// breaks one rule. security is written as []: under the root's default
// bearer, an item that left it out would ask the receiver for a token (M8
// P3b spec §2.5).
func TestOutboundItemsFollowTheirRules(t *testing.T) {
	if got := authoringViolations(parse(t, outboundCasesBase), ruleCasesModules); len(got) != 0 {
		t.Fatalf("the base document breaks rules: %q", got)
	}
	const (
		item       = "webhooks/thing.created: "
		security   = item + "declares security; a delivery asks for no credential: write []"
		noSecurity = item + "declares no security; a delivery asks for no credential: write []"
		body       = item + "has no required requestBody of application/json alone whose schema is a $ref to its envelope"
	)
	tests := []struct {
		name, old, new, want string
	}{
		{"security left out", "      security: []\n", "", noSecurity},
		{"a scheme", "security: []", "security: [{bearer: []}]", security},
		{"a requirement of no scheme", "security: []", "security: [{}]", security},
		{"a get besides the post", "    post:\n      tags: [webhook]", "    get:\n      responses: {'2XX': {description: Received.}}\n    post:\n      tags: [webhook]",
			item + `has ["GET" "POST"]; want a post alone`},
		{"a put instead of the post", "    post:\n      tags: [webhook]", "    put:\n      tags: [webhook]", item + `has ["PUT"]; want a post alone`},
		{"problem codes", "      security: []\n", "      security: []\n      x-problem-codes: []\n",
			item + "has x-problem-codes, which only nerve's operations answer"},
		{"an operationId", "      security: []\n", "      security: []\n      operationId: thingCreated\n",
			item + `has operationId "thingCreated", which only nerve's operations have`},
		{"another tag", "tags: [webhook]", "tags: [things]", item + `tags = ["things"], want [webhook]`},
		{"no tag", "      tags: [webhook]\n", "", item + "tags = [], want [webhook]"},
		{"a header missing", "        - {name: X-Nerve-Signature, in: header, required: true, schema: {type: string}}\n", "",
			item + "does not require the header X-Nerve-Signature"},
		{"a header not required", "X-Nerve-Event, in: header, required: true", "X-Nerve-Event, in: header, required: false",
			item + "does not require the header X-Nerve-Event"},
		{"a header in the query", "X-Nerve-Delivery, in: header", "X-Nerve-Delivery, in: query", item + "does not require the header X-Nerve-Delivery"},
		{"a header's schema", "X-Nerve-Event, in: header, required: true, schema: {type: string}",
			"X-Nerve-Event, in: header, required: true, schema: {type: string, nullable: true}",
			"webhooks/thing.created parameters/X-Nerve-Event: uses nullable, the OpenAPI 3.0 keyword; write type: [T, 'null']"},
		{"a body not required", "        required: true\n        content:", "        required: false\n        content:", body},
		{"no body", "      requestBody:\n        required: true\n        content:\n          application/json:\n            schema:\n" +
			"              $ref: '#/components/schemas/Thing'\n", "", body},
		{"another media type", "              $ref: '#/components/schemas/Thing'\n",
			"              $ref: '#/components/schemas/Thing'\n          application/xml:\n            schema:\n" +
				"              $ref: '#/components/schemas/Thing'\n", body},
		{"an inline body", "              $ref: '#/components/schemas/Thing'\n",
			"              type: object\n              additionalProperties: false\n", body},
		{"another answer", "        '2XX':\n", "        default:\n          description: Refused.\n        '2XX':\n",
			item + `answers ["2XX" "default"]; want 2XX alone`},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if n := strings.Count(outboundCasesBase, tt.old); n != 1 {
				t.Fatalf("the base document has %q %d times, want once", tt.old, n)
			}
			var want []string
			if tt.want != "" {
				want = []string{tt.want}
			}
			doc := parse(t, strings.Replace(outboundCasesBase, tt.old, tt.new, 1))
			if got := authoringViolations(doc, ruleCasesModules); !slices.Equal(got, want) {
				t.Errorf("violations = %q, want %q", got, want)
			}
		})
	}
}
