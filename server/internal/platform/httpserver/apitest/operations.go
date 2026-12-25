package apitest

import (
	"fmt"
	"maps"
	"net/url"
	"slices"
	"strings"

	"github.com/getkin/kin-openapi/openapi3"
)

// Operation is one operation of the contract, as the whole-program tests of
// bootstrap see it (M2 design 3.6, 3.11).
type Operation struct {
	ID     string // operationId
	Tags   []string
	Method string // upper case
	Path   string
	Public bool // security: []
	// Problems are the codes of its own x-problem-codes.
	Problems []string
	// ProblemHeaders are the headers its default response, the problem,
	// declares, sorted.
	ProblemHeaders []string
	params         openapi3.Parameters
	body           *openapi3.Schema
}

// Pattern is the route pattern the generated code registers, e.g.
// "POST /api/v0/auth/register".
func (o Operation) Pattern() string { return o.Method + " " + o.Path }

// HasJSONBody reports whether the operation takes an application/json body.
func (o Operation) HasJSONBody() bool { return o.body != nil }

// Target is the request target of an example call: the path with each path
// parameter, and each required query parameter, set to a valid value. The
// parameters are checked before the middlewares, so a wrong one would answer
// 400 or 422 before anything else runs (M2 design 3.6).
func (o Operation) Target() string {
	return o.target(nil, nil)
}

// FullTarget is Target with every query parameter the operation declares,
// one that repeats given twice.
func (o Operation) FullTarget() string {
	return o.target(nil, func(query url.Values) {
		for _, p := range o.inQuery() {
			query[p.Name] = []string{example(p)}
			if repeats(p) {
				query.Add(p.Name, example(p))
			}
		}
	})
}

// target is Target with the path parameters of path set to its values, and
// its query edited by edit; nil for either leaves it as Target has it.
func (o Operation) target(path map[string]string, edit func(query url.Values)) string {
	target, query := o.Path, url.Values{}
	for _, ref := range o.params {
		p := ref.Value
		switch p.In {
		case openapi3.ParameterInPath:
			v, ok := path[p.Name]
			if !ok {
				v = example(p)
			}
			target = strings.ReplaceAll(target, "{"+p.Name+"}", url.PathEscape(v))
		case openapi3.ParameterInQuery:
			if p.Required {
				query.Set(p.Name, example(p))
			}
		}
	}
	if edit != nil {
		edit(query)
	}
	if len(query) == 0 {
		return target
	}
	return target + "?" + query.Encode()
}

// inQuery are the operation's query parameters, in the contract's order.
func (o Operation) inQuery() []*openapi3.Parameter {
	var params []*openapi3.Parameter
	for _, ref := range o.params {
		if ref.Value.In == openapi3.ParameterInQuery {
			params = append(params, ref.Value)
		}
	}
	return params
}

// example is a valid value of p; for an array, of one of its items.
func example(p *openapi3.Parameter) string {
	s := p.Schema.Value
	if s.Type.Includes("array") {
		s = s.Items.Value
	}
	return fmt.Sprint(validValue(s))
}

// repeats reports whether p may be given more than once: an array, one
// value each, which is a query parameter's way unless explode is false.
func repeats(p *openapi3.Parameter) bool {
	return p.Schema.Value.Type.Includes("array") && (p.Explode == nil || *p.Explode)
}

// ParamCase is a request target whose parameters break the contract in one
// way, and the problem that must answer it: its code, and the one parameter
// it names with the field code; both empty for a query that does not decode.
type ParamCase struct {
	Name    string
	Target  string
	Problem string // bad_request or validation_failed
	Field   string
	Code    string
}

// ParamCases derives the cases of the parameters' whole-program test (M2
// design 3.11):
//
//   - for each path parameter, a value with a NUL and one that is not UTF-8;
//   - for each path or query parameter whose Go type rejects some strings, a
//     number or a string whose format is generated as a Go type, a wrong
//     value; for a boolean, one that Go reads as true and the contract does
//     not;
//   - for each query parameter that does not repeat, the parameter twice;
//     for each required one, the parameter left out;
//   - a query parameter the operation does not declare, and a query that
//     does not decode.
//
// Other strings, enums too, pass whatever they are: the domain checks them.
func (o Operation) ParamCases() []ParamCase {
	var cases []ParamCase
	add := func(name, target, problem, field, code string) {
		cases = append(cases, ParamCase{Name: name, Target: target, Problem: problem, Field: field, Code: code})
	}
	for _, ref := range o.params {
		p := ref.Value
		if p.In == openapi3.ParameterInPath {
			set := func(value string) string { return o.target(map[string]string{p.Name: value}, nil) }
			add("NUL in "+p.Name, set("a\x00b"), "bad_request", p.Name, "invalid_format")
			add("not UTF-8 in "+p.Name, set("\xff"), "bad_request", p.Name, "invalid_format")
			if wrong := wrongValue(p.Schema.Value); wrong != "" {
				add("wrong "+p.Name, set(wrong), "bad_request", p.Name, "invalid_format")
			}
		}
		if p.In != openapi3.ParameterInQuery {
			continue
		}
		set := func(values ...string) string {
			return o.target(nil, func(query url.Values) { query[p.Name] = values })
		}
		if wrong := wrongValue(p.Schema.Value); wrong != "" {
			add("wrong "+p.Name, set(wrong), "bad_request", p.Name, "invalid_format")
		}
		if p.Schema.Value.Type.Includes("boolean") {
			add("wrong "+p.Name, set("1"), "validation_failed", p.Name, "invalid_format")
		}
		if !repeats(p) {
			add("twice "+p.Name, set(example(p), example(p)), "validation_failed", p.Name, "not_allowed")
		}
		if p.Required {
			add("missing "+p.Name, o.target(nil, func(query url.Values) { query.Del(p.Name) }), "bad_request", p.Name, "required")
		}
	}
	const unknown = "no_such_parameter"
	add("unknown", o.target(nil, func(query url.Values) { query.Set(unknown, "1") }), "validation_failed", unknown, "not_allowed")
	broken, separator := o.Target(), "?"
	if strings.Contains(broken, "?") {
		separator = "&"
	}
	add("broken query", broken+separator+"a=1;b=2", "bad_request", "", "")
	return cases
}

// wrongValue is a string the Go type of s rejects, or "" when it takes any.
func wrongValue(s *openapi3.Schema) string {
	switch {
	case s.Type.Includes("integer"), s.Type.Includes("number"):
		return "not-a-number"
	case checkedFormat(s):
		return "not-a-" + s.Format
	}
	return ""
}

// Default is a parameter's default as the contract documents it: where
// the parameter goes (query, header, path or cookie), its name, and the
// value its schema declares.
type Default struct {
	In, Name string
	Value    any
}

// Defaults are the defaults the contract documents for the operation's
// parameters, in its order (M8 P3b spec §2.8): a check no longer writes
// them into a request, so each must be the server's own, which the
// whole-program tests hold a cell for.
func (o Operation) Defaults() []Default {
	var defaults []Default
	for _, ref := range o.params {
		p := ref.Value
		if s := p.Schema; s != nil && s.Value != nil && s.Value.Default != nil {
			defaults = append(defaults, Default{In: p.In, Name: p.Name, Value: s.Value.Default})
		}
	}
	return defaults
}

// Operations lists every operation of the contract, sorted by pattern.
func (c *Contract) Operations() []Operation {
	var ops []Operation
	for path, item := range c.doc.Paths.Map() {
		for method, op := range item.Operations() {
			o := Operation{ID: op.OperationID, Tags: op.Tags, Method: strings.ToUpper(method), Path: path, Public: !needsToken(op),
				params: slices.Concat(item.Parameters, op.Parameters)}
			o.Problems, _, _ = problemCodes(op.Extensions) // well formed: TestContractFollowsAuthoringRules
			if rb := op.RequestBody; rb != nil && rb.Value != nil {
				if media := rb.Value.Content.Get("application/json"); media != nil && media.Schema != nil {
					o.body = media.Schema.Value
				}
			}
			if problem := op.Responses.Default(); problem != nil && problem.Value != nil {
				o.ProblemHeaders = slices.Sorted(maps.Keys(problem.Value.Headers))
			}
			ops = append(ops, o)
		}
	}
	slices.SortFunc(ops, func(a, b Operation) int { return strings.Compare(a.Pattern(), b.Pattern()) })
	return ops
}

// validValue is a value that s's structure accepts: every required
// property, the first enum value, a valid string for each checked format,
// one valid item in a list of objects and none in another array.
func validValue(s *openapi3.Schema) any {
	if len(s.AnyOf) > 0 {
		for _, alt := range s.AnyOf {
			if !alt.Value.Type.Is("null") {
				return validValue(alt.Value)
			}
		}
	}
	if len(s.Enum) > 0 {
		return s.Enum[0]
	}
	switch {
	case isObject(s):
		obj := map[string]any{}
		for _, name := range s.Required {
			obj[name] = validValue(s.Properties[name].Value)
		}
		return obj
	case isList(s):
		return []any{validValue(s.Items.Value)}
	case s.Type.Includes("array"):
		return []any{}
	case s.Type.Includes("integer"), s.Type.Includes("number"):
		return 1
	case s.Type.Includes("boolean"):
		return false
	}
	switch s.Format {
	case "date-time":
		return "2026-01-01T00:00:00Z"
	case "date":
		return "2026-01-01"
	case "uuid":
		return "00000000-0000-0000-0000-000000000000"
	case "email":
		return "someone@example.com"
	}
	return "x"
}

func isObject(s *openapi3.Schema) bool {
	return s.Type.Includes("object") && len(s.AnyOf) == 0
}

// isList reports whether s is an array of objects.
func isList(s *openapi3.Schema) bool {
	return s.Type.Includes("array") && s.Items != nil && s.Items.Value != nil && isObject(s.Items.Value)
}

func isNullable(s *openapi3.Schema) bool {
	if s.Type.IncludesNull() {
		return true
	}
	for _, alt := range s.AnyOf {
		if alt.Value.Type.Is("null") {
			return true
		}
	}
	return false
}

// checkedFormat reports a string format that bodyshape checks: those the
// module template generates as Go types (M2 design 3.12; date, M4 design
// 6.1).
func checkedFormat(s *openapi3.Schema) bool {
	return s.Type.Includes("string") && (s.Format == "date-time" || s.Format == "date" || s.Format == "uuid")
}
