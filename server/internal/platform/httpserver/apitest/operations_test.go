package apitest

import (
	"slices"
	"testing"
)

const bodiesContract = `
openapi: 3.1.0
info: {title: bodies, version: v0}
x-problem-codes: [bad_request]
paths:
  /api/v0/things:
    post:
      operationId: createThing
      security: [{bearer: []}]
      x-problem-codes: []
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              additionalProperties: false
              required: [name, owner_id]
              properties:
                name: {type: string}
                owner_id: {type: string, format: uuid}
                note: {type: [string, 'null']}
                count: {type: integer}
                kind: {type: string, enum: [a, b]}
                settings:
                  type: object
                  additionalProperties: false
                  properties:
                    notify: {type: boolean}
      responses:
        '204': {description: created}
    get:
      operationId: listThings
      security: []
      x-problem-codes: []
      responses:
        '204': {description: none}
        default:
          description: problem
          headers:
            WWW-Authenticate: {schema: {type: string}}
            Retry-After: {schema: {type: integer}}
  /api/v0/things/{thing_id}:
    parameters:
      - {name: thing_id, in: path, required: true, schema: {type: string, format: uuid}}
    get:
      operationId: getThing
      tags: [things]
      security: [{bearer: []}]
      x-problem-codes: [things.not_found, server_busy]
      parameters:
        - {name: limit, in: query, required: true, schema: {type: integer}}
        - {name: view, in: query, required: true, schema: {type: string, enum: [full, short]}}
        - {name: q, in: query, schema: {type: string}}
      responses:
        '204': {description: none}
components:
  securitySchemes:
    bearer: {type: http, scheme: bearer}
`

func TestOperations(t *testing.T) {
	ops := contractFrom(t, bodiesContract).Operations()

	if len(ops) != 3 || ops[0].Pattern() != "GET /api/v0/things" || !ops[0].Public || ops[0].HasJSONBody() ||
		ops[1].Pattern() != "GET /api/v0/things/{thing_id}" || ops[1].Public || ops[1].HasJSONBody() ||
		ops[2].Pattern() != "POST /api/v0/things" || ops[2].Public || !ops[2].HasJSONBody() {
		t.Errorf("Operations() = %+v", ops)
	}
	if ops[1].ID != "getThing" || !slices.Equal(ops[1].Tags, []string{"things"}) || ops[0].ID != "listThings" || ops[0].Tags != nil {
		t.Errorf("IDs and tags = %q %q, %q %q; want each operation's", ops[0].ID, ops[0].Tags, ops[1].ID, ops[1].Tags)
	}
	if len(ops[0].Problems) != 0 || !slices.Equal(ops[1].Problems, []string{"things.not_found", "server_busy"}) {
		t.Errorf("Problems = %q, %q; want each operation's own, in its order", ops[0].Problems, ops[1].Problems)
	}
	if !slices.Equal(ops[0].ProblemHeaders, []string{"Retry-After", "WWW-Authenticate"}) || ops[1].ProblemHeaders != nil {
		t.Errorf("ProblemHeaders = %q, %q; want the default response's, sorted, and none without one", ops[0].ProblemHeaders, ops[1].ProblemHeaders)
	}
}

func TestTarget(t *testing.T) {
	ops := contractFrom(t, bodiesContract).Operations()

	if got := ops[0].Target(); got != "/api/v0/things" {
		t.Errorf("Target() without parameters = %q", got)
	}
	// The path-level parameter is filled; only the required query parameters
	// are set.
	if got, want := ops[1].Target(), "/api/v0/things/00000000-0000-0000-0000-000000000000?limit=1&view=full"; got != want {
		t.Errorf("Target() = %q, want %q", got, want)
	}
}

// A path parameter is text, whatever its type. Only a parameter of a type
// that not every string is of gets a wrong value: the uuid path parameter,
// 400, and the integer, 422, not the enum or the free string. A query
// parameter is given once, a required one is not left out, and the
// operation has no others.
func TestParamCases(t *testing.T) {
	ops := contractFrom(t, bodiesContract).Operations()

	got := ops[1].ParamCases()

	const thing = "/api/v0/things/00000000-0000-0000-0000-000000000000"
	want := []ParamCase{
		{"NUL in thing_id", "/api/v0/things/a%00b?limit=1&view=full", "bad_request", "thing_id", "invalid_format"},
		{"not UTF-8 in thing_id", "/api/v0/things/%FF?limit=1&view=full", "bad_request", "thing_id", "invalid_format"},
		{"wrong thing_id", "/api/v0/things/not-a-uuid?limit=1&view=full", "bad_request", "thing_id", "invalid_format"},
		{"wrong limit", thing + "?limit=not-a-number&view=full", "validation_failed", "limit", "invalid_format"},
		{"twice limit", thing + "?limit=1&limit=1&view=full", "validation_failed", "limit", "not_allowed"},
		{"missing limit", thing + "?view=full", "bad_request", "limit", "required"},
		{"twice view", thing + "?limit=1&view=full&view=full", "validation_failed", "view", "not_allowed"},
		{"missing view", thing + "?limit=1", "bad_request", "view", "required"},
		{"twice q", thing + "?limit=1&q=x&q=x&view=full", "validation_failed", "q", "not_allowed"},
		{"unknown", thing + "?limit=1&no_such_parameter=1&view=full", "validation_failed", "no_such_parameter", "not_allowed"},
		{"broken query", thing + "?limit=1&view=full&a=1;b=2", "bad_request", "", ""},
	}
	if !slices.Equal(got, want) {
		t.Errorf("ParamCases() =\n%q\nwant\n%q", got, want)
	}
	want = []ParamCase{
		{"unknown", "/api/v0/things?no_such_parameter=1", "validation_failed", "no_such_parameter", "not_allowed"},
		{"broken query", "/api/v0/things?a=1;b=2", "bad_request", "", ""},
	}
	if got := ops[0].ParamCases(); !slices.Equal(got, want) {
		t.Errorf("ParamCases() without parameters =\n%q\nwant\n%q", got, want)
	}
}

// An optional parameter gets its cases too, set only there: a boolean one
// that Go reads as true, an array one parameter that repeats or, when it
// does not explode, one text. A header parameter gets none: a target cannot
// carry it. FullTarget has them all, the one that repeats twice.
func TestParamCasesOfOptionalParameters(t *testing.T) {
	op := contractFrom(t, `
openapi: 3.1.0
info: {title: params, version: v0}
paths:
  /api/v0/x:
    get:
      parameters:
        - {name: flag, in: query, schema: {type: boolean}}
        - {name: at, in: query, schema: {type: string, format: date-time}}
        - {name: day, in: query, schema: {type: array, items: {type: string, format: date}}}
        - {name: kind, in: query, explode: false, schema: {type: array, items: {type: string, enum: [a, b]}}}
        - {name: X-Page, in: header, schema: {type: integer}}
      responses: {'204': {description: none}}
`).Operations()[0]

	const at = "2026-01-01T00%3A00%3A00Z"
	want := []ParamCase{
		{"wrong flag", "/api/v0/x?flag=1", "validation_failed", "flag", "invalid_format"},
		{"twice flag", "/api/v0/x?flag=false&flag=false", "validation_failed", "flag", "not_allowed"},
		{"wrong at", "/api/v0/x?at=not-a-date-time", "validation_failed", "at", "invalid_format"},
		{"twice at", "/api/v0/x?at=" + at + "&at=" + at, "validation_failed", "at", "not_allowed"},
		{"twice kind", "/api/v0/x?kind=a&kind=a", "validation_failed", "kind", "not_allowed"},
		{"unknown", "/api/v0/x?no_such_parameter=1", "validation_failed", "no_such_parameter", "not_allowed"},
		{"broken query", "/api/v0/x?a=1;b=2", "bad_request", "", ""},
	}
	if got := op.ParamCases(); !slices.Equal(got, want) || op.Target() != "/api/v0/x" {
		t.Errorf("ParamCases() =\n%q\nTarget() = %q; want\n%q\nand no query", got, op.Target(), want)
	}
	if got, want := op.FullTarget(), "/api/v0/x?at="+at+"&day=2026-01-01&day=2026-01-01&flag=false&kind=a"; got != want {
		t.Errorf("FullTarget() = %q, want %q", got, want)
	}
}
