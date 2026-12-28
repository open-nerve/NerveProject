package apitest

import (
	"maps"
	"net/http"
	"path"
	"slices"
	"strings"
	"testing"
	"unicode"

	"github.com/getkin/kin-openapi/openapi3"
)

// The names of the schemas and the operations are those of the types and
// the methods of every client generated from the contract, so one kind of
// thing has one way to be named: what an operation takes, what it answers, a
// collection, and the operation that lists. They are checked by shape and by
// use, so that a new one cannot bring back another way.

// typeNames checks the name of every schema that an operation takes (a
// PATCH's is operationNames') or answers, and of every collection. A schema
// written in place has no name to check.
func (r *ruleCheck) typeNames(schemas openapi3.Schemas) {
	bodies, answers := map[string][]string{}, map[string][]string{} // operationIds by schema
	use := func(uses map[string][]string, content openapi3.Content, operation string) {
		media := content.Get("application/json")
		if media == nil || media.Schema == nil || media.Schema.Ref == "" {
			return
		}
		if name := path.Base(media.Schema.Ref); !slices.Contains(uses[name], operation) {
			uses[name] = append(uses[name], operation)
			slices.Sort(uses[name])
		}
	}
	for _, item := range r.doc.Paths.Map() {
		for method, op := range item.Operations() {
			if body := op.RequestBody; body != nil && body.Value != nil && method != http.MethodPatch {
				use(bodies, body.Value.Content, op.OperationID)
			}
			for _, res := range op.Responses.Map() {
				if res.Value != nil {
					use(answers, res.Value.Content, op.OperationID)
				}
			}
		}
	}
	raw, err := r.doc.MarshalJSON()
	if err != nil {
		r.report("components/schemas", "%v", err)
		return
	}
	for _, name := range slices.Sorted(maps.Keys(schemas)) {
		if operations := bodies[name]; operations != nil {
			r.bodyName(name, operations)
		}
		if r.collectionName(name, schemas[name].Value, answers[name]) || answers[name] == nil {
			continue
		}
		alone := len(answers[name]) == 1 && strings.Count(string(raw), `"#/components/schemas/`+name+`"`) == 1
		r.answerName(name, answers[name], alone)
	}
}

// operationNoun is what operation acts on: Part of createPart.
func operationNoun(operation string) string {
	return strings.TrimLeftFunc(operation, unicode.IsLower)
}

// bodyName: the body of a creation is …Create, by what the operation creates,
// and any other the operation's own name and Request. One that several
// operations take has what ends the names of all, or its own word before
// Request. An operation create… takes a …Create alone.
func (r *ruleCheck) bodyName(name string, operations []string) {
	creates := slices.ContainsFunc(operations, func(op string) bool { return strings.HasPrefix(op, "create") })
	where, only := "components/schemas/"+name, operations[0]
	if len(operations) > 1 {
		what, create := strings.CutSuffix(name, "Create")
		if create && !slices.ContainsFunc(operations, func(op string) bool { return !strings.HasSuffix(operationNoun(op), what) }) ||
			!creates && strings.HasSuffix(name, "Request") {
			return
		}
		r.report(where, "is what %s take; name it …Create by what they all create, or …Request when they create nothing", strings.Join(operations, " and "))
		return
	}
	create, request := operationNoun(only)+"Create", strings.ToUpper(only[:min(1, len(only))])+only[min(1, len(only)):]+"Request"
	switch {
	case name == create || !creates && name == request:
	case creates:
		r.report(where, "is what %s takes; name it %s", only, create)
	default:
		r.report(where, "is what %s takes; name it %s, or %s when it creates", only, request, create)
	}
}

// collectionName: a collection is an array data, with at most the cursor of
// what follows it and a total beside it unless an operation answers it. It is
// …Page when it has the cursor, and …List when it is all there is, after what
// it holds, Part or PartListItem, or after the one operation that lists it.
// It reports whether the schema is one.
func (r *ruleCheck) collectionName(name string, s *openapi3.Schema, operations []string) bool {
	data := s.Properties["data"]
	if data == nil || !data.Value.Type.Is(openapi3.TypeArray) {
		return false
	}
	for property := range s.Properties {
		if operations == nil && !slices.Contains([]string{"data", "next_cursor", "total"}, property) {
			return false
		}
	}
	suffix := "List"
	if s.Properties["next_cursor"] != nil {
		suffix = "Page"
	}
	want := "…" + suffix
	named := strings.HasSuffix(name, suffix)
	if items := data.Value.Items; items != nil && items.Ref != "" {
		want = strings.TrimSuffix(path.Base(items.Ref), "ListItem") + suffix
		named = name == want || len(operations) == 1 && name == strings.TrimSuffix(operationNoun(operations[0]), "s")+suffix
	}
	if !named {
		r.report("components/schemas/"+name, "is a collection; name it %s", want)
	}
	return true
}

// answerName: an answer that is no collection is named for what it holds,
// not as a body or a collection is, and not …Response, which it is anyway.
// One that is a single operation's alone says whose it is as the operation
// does: AssetContent, not Content, is what resolveAssetContent answers.
func (r *ruleCheck) answerName(name string, operations []string, alone bool) {
	where := "components/schemas/" + name
	for _, suffix := range []string{"Create", "Update", "Request", "Response", "List", "Page"} {
		if strings.HasSuffix(name, suffix) {
			r.report(where, "is an answer and no collection; name it for what it holds, not …%s", suffix)
		}
	}
	if noun := operationNoun(operations[0]); alone && noun != name && strings.HasSuffix(noun, name) {
		r.report(where, "is what only %s answers; name it %s", operations[0], noun)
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

// namedOperation is an operation of nameCasesBase, which takes and answers the
// schemas of these names, "" for none.
func namedOperation(method, id, takes, answers string) string {
	json := func(schema string) string {
		if schema == "" {
			return ""
		}
		return ", content: {application/json: {schema: {$ref: '#/components/schemas/" + schema + "'}}}"
	}
	op := "    " + method + ":\n      operationId: " + id + "\n      tags: [things]\n      security: [{bearer: []}]\n      x-problem-codes: []\n"
	if takes != "" {
		op += "      requestBody: {required: true" + json(takes) + "}\n"
	}
	return op + "      responses:\n        '200': {description: Done" + json(answers) + "}\n        default: {$ref: '#/components/responses/Problem'}\n"
}

// nameCasesBase is ruleCasesBase with a page that has groups, a list, a
// creation, one that two operations take, a change that holds a moment, an
// action's body, one that two take, an answer that one operation alone has,
// and a parameter of a path, each named by the rules.
var nameCasesBase = strings.Replace(ruleCasesBase, "\ncomponents:\n", `
  /api/v0/things/{thing_id}/parts:
    parameters:
      - {name: thing_id, in: path, required: true, schema: {type: string, format: uuid}}
`+namedOperation("get", "listSpareParts", "", "PartPage")+
	namedOperation("post", "createPart", "PartCreate", "Part")+
	namedOperation("patch", "changeParts", "PartUpdate", "PartList")+
	"  /api/v0/things/parts/move:\n"+namedOperation("post", "moveParts", "MovePartsRequest", "")+
	"  /api/v0/things/parts/hold:\n"+namedOperation("post", "holdPart", "PartKeyRequest", "Part")+
	"  /api/v0/things/parts/release:\n"+namedOperation("post", "releasePart", "PartKeyRequest", "")+
	"  /api/v0/things/labels:\n"+namedOperation("post", "addThingLabel", "LabelCreate", "")+
	"  /api/v0/things/parts/labels:\n"+namedOperation("post", "createPartLabel", "LabelCreate", "")+
	"  /api/v0/things/parts/weight:\n"+namedOperation("get", "readPartWeight", "", "PartWeight")+
	"components:\n", 1) + `
    Part: {type: object, additionalProperties: false, properties: {name: {type: string}}}
    PartListItem: {type: object, additionalProperties: false, properties: {name: {type: string}}}
    PartGroup:
      type: object
      additionalProperties: false
      properties:
        key: {type: string}
        data: {type: array, items: {$ref: '#/components/schemas/Part'}}
        next_cursor: {type: [string, 'null']}
    PartPage:
      type: object
      additionalProperties: false
      properties:
        data: {type: array, items: {$ref: '#/components/schemas/Part'}}
        next_cursor: {type: [string, 'null']}
        total: {type: integer}
        groups: {type: array, items: {$ref: '#/components/schemas/PartGroup'}}
    PartList:
      type: object
      additionalProperties: false
      properties:
        data: {type: array, items: {$ref: '#/components/schemas/PartListItem'}}
    WordList:
      type: object
      additionalProperties: false
      properties:
        data: {type: array, items: {type: string}}
    PartCreate: {type: object, additionalProperties: false, properties: {name: {type: string}}}
    LabelCreate: {type: object, additionalProperties: false, properties: {name: {type: string}}}
    MovePartsRequest: {type: object, additionalProperties: false, properties: {to: {type: string}}}
    PartKeyRequest: {type: object, additionalProperties: false, properties: {key: {type: string}}}
    PartWeight: {type: object, additionalProperties: false, properties: {grams: {type: integer}}}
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
		{"a change named otherwise", "PartUpdate", "PartPatch", "PATCH " + parts + ": takes no schema named …Update"},
		{"a page read, not listed", "operationId: listSpareParts", "operationId: getParts", "GET " + parts + ": answers a PartPage; name it list…, not getParts"},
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
}

// A schema of the base by another name, which says too little of what it is
// for, or something else.
func TestATypeIsNamedByWhatItIsFor(t *testing.T) {
	const (
		moves  = "is what moveParts takes; name it MovePartsRequest, or PartsCreate when it creates"
		keys   = "is what holdPart and releasePart take; name it …Create by what they all create, or …Request when they create nothing"
		labels = "is what addThingLabel and createPartLabel take; name it …Create by what they all create, or …Request when they create nothing"
		holds  = "is an answer and no collection; name it for what it holds, not …"
	)
	for _, tt := range []struct {
		name, as string
		want     string // "" when the other name is as good
	}{
		{"PartPage", "PartsList", "is a collection; name it PartPage"},
		{"PartPage", "PartListPage", "is a collection; name it PartPage"},
		{"PartPage", "SparePartPage", ""}, // after listSpareParts, the one that lists it
		{"PartList", "PartCollection", "is a collection; name it PartList"},
		{"PartList", "PartListItemList", "is a collection; name it PartList"},
		{"WordList", "Words", "is a collection; name it …List"},
		{"PartCreate", "NewPart", "is what createPart takes; name it PartCreate"},
		{"PartCreate", "CreatePartRequest", "is what createPart takes; name it PartCreate"},
		{"PartCreate", "ThingCreate", "is what createPart takes; name it PartCreate"},
		{"MovePartsRequest", "PartsMove", moves},
		{"MovePartsRequest", "MovePartsResponse", moves},
		{"MovePartsRequest", "MoveRequest", moves},
		{"MovePartsRequest", "PartsCreate", ""},
		{"PartKeyRequest", "PartKey", keys},
		{"PartKeyRequest", "PartKeyCreate", keys},
		{"LabelCreate", "LabelRequest", labels},
		{"LabelCreate", "PartLabelCreate", labels},
		{"PartWeight", "Weight", "is what only readPartWeight answers; name it PartWeight"},
		{"PartWeight", "PartWeightResponse", holds + "Response"},
		{"PartWeight", "PartWeightRequest", holds + "Request"},
		{"PartWeight", "PartWeightList", holds + "List"},
	} {
		t.Run(tt.name+" as "+tt.as, func(t *testing.T) {
			ref, definition := "/"+tt.name+"'", "\n    "+tt.name+":"
			if !strings.Contains(nameCasesBase, definition) {
				t.Fatalf("the base document has no schema %s", tt.name)
			}
			renamed := strings.NewReplacer(ref, "/"+tt.as+"'", definition, "\n    "+tt.as+":").Replace(nameCasesBase)
			var want []string
			if tt.want != "" {
				want = []string{"components/schemas/" + tt.as + ": " + tt.want}
			}
			if got := authoringViolations(parse(t, renamed), ruleCasesModules); !slices.Equal(got, want) {
				t.Errorf("violations = %q, want %q", got, want)
			}
		})
	}
}
