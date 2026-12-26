package main

import (
	"bytes"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

const paramsSpec = "testdata/params.yaml"

// The golden file is the reviewed output: a parameter that repeats, one
// whose values are in one text, one of each type, a string whose format the
// type-mapping leaves a string, a path's parameters under its operations',
// and references.
func TestGenerateParamsMatchesTheGoldenFile(t *testing.T) {
	got, err := generateParams(paramsSpec, thingsConf)
	if err != nil {
		t.Fatal(err)
	}
	golden := filepath.Join("testdata", "params.golden")
	if *update {
		if err := os.WriteFile(golden, got, 0o644); err != nil {
			t.Fatal(err)
		}
	}
	want, err := os.ReadFile(golden)
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(got, want) {
		t.Errorf("generateParams() differs from %s (go test -run Golden -update rewrites it):\n%s", golden, got)
	}
}

// A module whose operations take no query parameter has an empty table.
func TestGenerateParamsOfNone(t *testing.T) {
	got, err := generateParams(bodySpec(t, "{type: string}"), thingsConf)
	if err != nil || !strings.Contains(string(got), "return paramshape.Table{}\n") {
		t.Errorf("generateParams() = %s, %v; want an empty table", got, err)
	}
}

// What the check cannot tell apart, or would read another way than the
// generated binding, fails the generation: the binding would refuse a value
// that the check took, as something else.
func TestGenerateParamsRejectsWhatItCannotCheck(t *testing.T) {
	tests := []struct{ name, parameter, want string }{
		{"another style", "{name: due, in: query, style: pipeDelimited, explode: false, schema: {type: array, items: {type: string}}}",
			`due: style "pipeDelimited" is not supported`},
		{"an object", "{name: due, in: query, schema: {type: object}}", "due: a value of type object is not supported"},
		{"content", "{name: due, in: query, content: {application/json: {schema: {type: string}}}}", "due: content is not supported"},
		{"no type", "{name: due, in: query, schema: {}}", "due: a value of one type is needed"},
		{"a nullable boolean", "{name: due, in: query, schema: {type: [boolean, 'null']}}", "due: a value of one type is needed"},
		{"a choice of schemas", "{name: due, in: query, schema: {anyOf: [{type: boolean}, {type: string}]}}", "due: a value of one type is needed"},
		{"a day", "{name: due, in: query, schema: {type: string, format: date}}", "due: a value generated as shared.Date is not supported"},
		{"a moment", "{name: due, in: query, schema: {type: string, format: date-time}}", "due: a value generated as time.Time is not supported"},
		{"a file", "{name: due, in: query, schema: {type: string, contentMediaType: image/png}}",
			"due: a value generated as openapi_types.File is not supported"},
		{"a number", "{name: due, in: query, schema: {type: number}}", "due: a value generated as float64 is not supported"},
		{"an integer that an int may not hold", "{name: due, in: query, schema: {type: integer, format: int64}}",
			"due: a value generated as int64 is not supported"},
		{"an integer narrower than an int", "{name: due, in: query, schema: {type: integer, format: int32}}",
			"due: a value generated as int32 is not supported"},
		{"a type of its own", "{name: due, in: query, schema: {type: string, x-go-type: civil.Date}}", "due: x-go-type bypasses the type-mapping"},
		{"booleans, one value each", "{name: due, in: query, schema: {type: array, items: {type: boolean}}}", "due: an array of bool is not supported"},
		{"UUIDs in one text", "{name: due, in: query, explode: false, schema: {type: array, items: {type: string, format: uuid}}}",
			"due: an array of uuid.UUID is not supported"},
		{"an array of any", "{name: due, in: query, schema: {type: array}}", "due: a value of one type is needed"},
		{"an array of arrays", "{name: due, in: query, schema: {type: array, items: {type: array, items: {type: string}}}}", "due: a value of type array is not supported"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			spec := filepath.Join(t.TempDir(), "m.yaml")
			src := "openapi: 3.1.0\ninfo: {title: t, version: v0}\npaths:\n  /api/v0/x:\n    get:\n" +
				"      parameters:\n        - " + tt.parameter + "\n      responses: {'204': {description: none}}\n"
			if err := os.WriteFile(spec, []byte(src), 0o644); err != nil {
				t.Fatal(err)
			}

			_, err := generateParams(spec, thingsConf)

			if err == nil || !strings.Contains(err.Error(), "GET /api/v0/x: "+tt.want) {
				t.Errorf("generateParams() = %v, want an error containing %q", err, "GET /api/v0/x: "+tt.want)
			}
		})
	}
}
