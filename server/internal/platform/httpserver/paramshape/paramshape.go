// Package paramshape holds a request's path and query to the API
// description, before the generated code binds them: a path parameter is
// text, a query has only the operation's own parameters, each once unless
// it is declared to repeat, and each value is of its parameter's type. The
// generated binding does little of this: it ignores a parameter it does not
// know, takes the first of two, reads 1 and T as true, and never sees the
// part of a query that does not decode. A misspelled filter would answer
// everything instead of an error. What passes here binds, but for a path
// parameter that is not of its type and a required query parameter left out:
// those the binding refuses.
//
// The table of the parameters is generated per module from the API
// description by server/tools/bodyshapegen, next to the module's
// server.gen.go. What a value means, a range and the words of an enum too,
// is the domain's. The package uses only the standard library.
package paramshape

import (
	"maps"
	"net/http"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"unicode/utf8"
	"uuid"
)

// Type is what the value of a query parameter is read as.
type Type uint8

// The types of a parameter. Integer and UUID take exactly what the generated
// binding reads into an int and a uuid.UUID; Boolean takes less, two words.
const (
	Text    Type = iota // any text
	Boolean             // true or false
	Integer             // a decimal integer that an int holds
	UUID                // a UUID in any form that uuid.UUID reads, as in a request body
)

// Param is how a query parameter is given.
type Param struct {
	Type    Type
	Repeats bool // more than once if the client likes: an array, one text each
}

// Table is the query parameters of one module's operations: by route
// pattern, e.g. "GET /api/v0/me/api-calls", then by name. An operation that
// takes none has no entry.
type Table map[string]map[string]Param

// The field codes this check answers, of the closed set of api/common.yaml.
const (
	codeInvalidFormat = "invalid_format"
	codeNotAllowed    = "not_allowed"
)

// FieldError is what is wrong with one parameter. It satisfies the field
// interface of httpserver.ProblemError by structure.
type FieldError struct {
	Field   string // the parameter's name, as shown writes it
	Code    string
	Message string
}

func (f FieldError) Error() string { return f.Message }

// ProblemField returns the parameter's name.
func (f FieldError) ProblemField() string { return f.Field }

// ProblemCode returns the field code.
func (f FieldError) ProblemCode() string { return f.Code }

// Error is why a request was refused. It satisfies httpserver.ProblemError
// by structure.
type Error struct {
	Status int // 400, a path or a query that is not text; 422, a query whose parameters are not as declared
	Detail string
	Fields []FieldError
}

func (e *Error) Error() string { return e.Detail }

// ProblemStatus returns the status.
func (e *Error) ProblemStatus() int { return e.Status }

// ProblemCode is the platform code of the status.
func (e *Error) ProblemCode() string {
	if e.Status == http.StatusBadRequest {
		return "bad_request"
	}
	return "validation_failed"
}

// ProblemFields returns the parameters' problems.
func (e *Error) ProblemFields() []error {
	errs := make([]error, len(e.Fields))
	for i, f := range e.Fields {
		errs[i] = f
	}
	return errs
}

// Check checks the path and the query of r, whose Pattern and path values
// the router has set, and returns the query decoded. The error is an *Error:
// 400 for the path parameters that are not text; else 400 for a query that
// does not decode; else 422 with every parameter that the operation does not
// take that way, by name, at most maxProblems of them.
func (t Table) Check(r *http.Request) (url.Values, error) {
	if fields := brokenPath(r); len(fields) > 0 {
		return nil, &Error{Status: http.StatusBadRequest, Detail: "The request parameters do not match the API description.", Fields: fields}
	}
	query, err := url.ParseQuery(r.URL.RawQuery)
	if err != nil {
		return nil, &Error{Status: http.StatusBadRequest, Detail: "The request query could not be decoded."}
	}
	if fields := refused(t[r.Pattern], query); len(fields) > 0 {
		return nil, &Error{Status: http.StatusUnprocessableEntity, Detail: "The request has invalid values.", Fields: fields}
	}
	return query, nil
}

// brokenPath is the path parameters of r that are not text, in the path's
// order: PostgreSQL takes no text with a NUL or with bytes that are not
// UTF-8, so the first query would fail.
func brokenPath(r *http.Request) []FieldError {
	var fields []FieldError
	for _, segment := range strings.Split(r.Pattern, "/") {
		name, ok := strings.CutPrefix(segment, "{")
		if !ok {
			continue
		}
		name = strings.TrimSuffix(name, "}")
		if value := r.PathValue(name); !utf8.ValidString(value) || strings.Contains(value, "\x00") {
			fields = append(fields, FieldError{Field: name, Code: codeInvalidFormat, Message: "has the wrong type or format"})
		}
	}
	return fields
}

// refused is the problems of query for an operation that takes params, in
// name order, each once.
func refused(params map[string]Param, query url.Values) []FieldError {
	var fields []FieldError
	for _, name := range slices.Sorted(maps.Keys(query)) {
		values := query[name]
		param, known := params[name]
		var code, message string
		switch {
		case !known:
			code, message = codeNotAllowed, "is not a parameter of this operation"
		case !param.Repeats && len(values) > 1:
			code, message = codeNotAllowed, "must be given once"
		default:
			if message = param.Type.refuse(values[0]); message == "" {
				continue
			}
			code = codeInvalidFormat
		}
		if f := (FieldError{Field: shown(name), Code: code, Message: message}); !slices.Contains(fields, f) {
			fields = append(fields, f)
		}
		if len(fields) == maxProblems {
			break
		}
	}
	return fields
}

// refuse says why value is not of type t, or returns "" when it is.
func (t Type) refuse(value string) string {
	switch t {
	case Boolean:
		if value != "true" && value != "false" {
			return "must be true or false"
		}
	case Integer:
		if _, err := strconv.Atoi(value); err != nil {
			return "must be an integer"
		}
	case UUID:
		// There is one reading of a UUID: the binding, the decoder of a request
		// body and bodyshape's check all end in the same method of uuid.UUID.
		if _, err := uuid.Parse(value); err != nil {
			return "must be a UUID"
		}
	}
	return ""
}

// maxProblems bounds the problems of one answer, and maxName a name in it,
// in bytes: the names are the client's, as many and as long as a request
// line takes. The bounds are bodyshape's.
const (
	maxProblems = 16
	maxName     = 256
	ellipsis    = "…"
)

// shown is name as an answer repeats it: its bytes that are not UTF-8
// replaced, and cut at a character, an ellipsis at the end, when it is
// longer than maxName.
func shown(name string) string {
	name = strings.ToValidUTF8(name, "\uFFFD")
	if len(name) <= maxName {
		return name
	}
	cut := maxName - len(ellipsis)
	for !utf8.RuneStart(name[cut]) {
		cut--
	}
	return name[:cut] + ellipsis
}
