package apitest

import (
	"net/http"
	"path"
	"slices"
	"strings"
	"testing"

	"github.com/getkin/kin-openapi/openapi3"
)

// The names of the schemas and the operations are those of the types and
// the methods of every client generated from the contract, so one kind of
// thing has one way to be named: a collection's schema, a change's, and the
// operation that lists. They are checked by shape, so that a new one cannot
// bring back another way.

// collectionName: a schema that is nothing but a collection, an array data
// and at most the cursor of what follows it and a total, is …Page when it
// has the cursor, and …List when it is all there is.
func (r *ruleCheck) collectionName(name string, s *openapi3.Schema) {
	data := s.Properties["data"]
	if data == nil || !data.Value.Type.Is(openapi3.TypeArray) {
		return
	}
	for property := range s.Properties {
		if !slices.Contains([]string{"data", "next_cursor", "total"}, property) {
			return
		}
	}
	suffix := "List"
	if s.Properties["next_cursor"] != nil {
		suffix = "Page"
	}
	if !strings.HasSuffix(name, suffix) {
		r.report("components/schemas/"+name, "is a collection; name it …%s", suffix)
	}
}

// operationNames: a PATCH takes an …Update, and a GET that answers a page
// is list….
func (r *ruleCheck) operationNames(where, method string, op *openapi3.Operation) {
	switch method {
	case http.MethodPatch:
		if op.RequestBody == nil || op.RequestBody.Value == nil {
			return
		}
		media := op.RequestBody.Value.Content.Get("application/json")
		if media == nil || media.Schema == nil || !strings.HasSuffix(media.Schema.Ref, "Update") {
			r.report(where, "takes no schema named …Update")
		}
	case http.MethodGet:
		ok := op.Responses.Status(http.StatusOK)
		if ok == nil || ok.Value == nil {
			return
		}
		media := ok.Value.Content.Get("application/json")
		if media == nil || media.Schema == nil || !strings.HasSuffix(media.Schema.Ref, "Page") {
			return
		}
		if !strings.HasPrefix(op.OperationID, "list") {
			r.report(where, "answers a %s; name it list…, not %s", path.Base(media.Schema.Ref), op.OperationID)
		}
	}
}

// parameterName: a parameter of a path says what it is the id of.
func (r *ruleCheck) parameterName(where string, p *openapi3.Parameter) {
	if p.In == openapi3.ParameterInPath && p.Name == "id" {
		r.report(where, "says not whose id it is; name it <kind>_id")
	}
}

// spanEnds are the moments that are not …_at: the last word of each says
// which end of a span of time it is.
var spanEnds = []string{"failing_since", "snoozed_till"}

// momentName: a property that holds a moment, a date-time, is …_at, so that
// its name tells it from a day, a length of time or a yes and no.
func (r *ruleCheck) momentName(where, name string, s *openapi3.Schema) {
	if s.Format == "date-time" && !strings.HasSuffix(name, "_at") && !slices.Contains(spanEnds, name) {
		r.report(where, "is a moment; name it …_at")
	}
}

// nameCasesBase is ruleCasesBase with a page, a list, a change that holds a
// moment, and a parameter of a path, each named by the rules.
var nameCasesBase = strings.Replace(ruleCasesBase, "\ncomponents:\n", `
  /api/v0/things/{thing_id}/parts:
    parameters:
      - {name: thing_id, in: path, required: true, schema: {type: string, format: uuid}}
    get:
      operationId: listParts
      tags: [things]
      security: [{bearer: []}]
      x-problem-codes: []
      responses:
        '200':
          description: Its parts.
          content:
            application/json:
              schema: {$ref: '#/components/schemas/PartPage'}
        default:
          $ref: '#/components/responses/Problem'
    patch:
      operationId: changeParts
      tags: [things]
      security: [{bearer: []}]
      x-problem-codes: []
      requestBody:
        content:
          application/json:
            schema: {$ref: '#/components/schemas/PartUpdate'}
      responses:
        '200':
          description: Its parts.
          content:
            application/json:
              schema: {$ref: '#/components/schemas/PartList'}
        default:
          $ref: '#/components/responses/Problem'
components:
`, 1) + `
    PartPage:
      type: object
      additionalProperties: false
      properties:
        data: {type: array, items: {type: string}}
        next_cursor: {type: [string, 'null']}
        total: {type: integer}
    PartList:
      type: object
      additionalProperties: false
      properties:
        data: {type: array, items: {type: string}}
    PartUpdate:
      type: object
      additionalProperties: false
      properties:
        name: {type: string}
        moved_at: {type: [string, 'null'], format: date-time}
`

func TestNamingRulesReportViolations(t *testing.T) {
	if got := authoringViolations(parse(t, nameCasesBase), ruleCasesModules); len(got) != 0 {
		t.Fatalf("the base document breaks rules: %q", got)
	}
	const parts = "/api/v0/things/{thing_id}/parts"
	for _, tt := range []struct {
		name, old, new, want string
	}{
		{"a list named otherwise", "PartList", "PartCollection", "components/schemas/PartCollection: is a collection; name it …List"},
		{"a page named as a list", "PartPage", "PartsList", "components/schemas/PartsList: is a collection; name it …Page"},
		{"a change named otherwise", "PartUpdate", "PartPatch", "PATCH " + parts + ": takes no schema named …Update"},
		{"a page read, not listed", "operationId: listParts", "operationId: getParts", "GET " + parts + ": answers a PartPage; name it list…, not getParts"},
		{"an id of no kind", "thing_id", "id", "/api/v0/things/{id}/parts parameters/id: says not whose id it is; name it <kind>_id"},
		{"a moment named otherwise", "moved_at", "moved", "components/schemas/PartUpdate/properties/moved: is a moment; name it …_at"},
	} {
		t.Run(tt.name, func(t *testing.T) {
			if !strings.Contains(nameCasesBase, tt.old) {
				t.Fatalf("the base document has no %q", tt.old)
			}
			doc := parse(t, strings.ReplaceAll(nameCasesBase, tt.old, tt.new))
			if got := authoringViolations(doc, ruleCasesModules); !slices.Equal(got, []string{tt.want}) {
				t.Errorf("violations = %q, want %q", got, tt.want)
			}
		})
	}
	// Data among other properties is no collection's: a group of a list, say.
	other := strings.Replace(nameCasesBase, "        total: {type: integer}\n", "        total: {type: integer}\n        key: {type: string}\n", 1)
	other = strings.ReplaceAll(other, "PartPage", "PartGroup")
	if got := authoringViolations(parse(t, other), ruleCasesModules); len(got) != 0 {
		t.Errorf("violations of a group of parts = %q, want none", got)
	}
}
