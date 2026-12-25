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
// whose values are in one text, a boolean, a path's parameters under its
// operations', and references.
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
// generated binding, fails the generation.
func TestGenerateParamsRejectsWhatItCannotCheck(t *testing.T) {
	tests := []struct{ name, parameter, want string }{
		{"another style", "{name: due, in: query, style: pipeDelimited, explode: false, schema: {type: array, items: {type: string}}}",
			`due: style "pipeDelimited" is not supported`},
		{"an object", "{name: due, in: query, schema: {type: object}}", "due: an object is not supported"},
		{"content", "{name: due, in: query, content: {application/json: {schema: {type: string}}}}", "due: content is not supported"},
		{"no type", "{name: due, in: query, schema: {}}", "due: a query parameter has one type"},
		{"a nullable boolean", "{name: due, in: query, schema: {type: [boolean, 'null']}}", "due: a query parameter has one type"},
		{"a choice of schemas", "{name: due, in: query, schema: {anyOf: [{type: boolean}, {type: string}]}}", "due: a query parameter has one type"},
		{"booleans in one text", "{name: due, in: query, schema: {type: array, items: {type: boolean}}}", "due: an array of booleans is not supported"},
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
