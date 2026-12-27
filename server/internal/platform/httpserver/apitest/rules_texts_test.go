package apitest

import (
	"maps"
	"regexp"
	"slices"
	"strings"
	"testing"
)

// The descriptions and the summaries are for those who write programs
// against the API, on the page /api-docs and in the comments of the clients
// generated from the contract. They have the contract, not nerve's source
// nor its documents, so a name in a text is one they find in the contract.

var (
	// designName is a chapter of a design or a spec.
	designName = regexp.MustCompile(`§|\bM\d+\b|\b(?:design|spec)\b`)
	// goName is a package of the server, or a name in one.
	goName = regexp.MustCompile(`\binternal/\w+|\b[a-z]+\.[A-Z]\w+`)
	// mixedName is a word with a capital inside, as a schema, an operation
	// and a Go type have it.
	mixedName = regexp.MustCompile(`\b[A-Za-z]*[a-z][A-Z][A-Za-z]*\b`)
	// properNames are such words that are no names of the contract: those that
	// anyone who reads an OpenAPI document knows, and those of the HTML that
	// the general description shows.
	properNames = []string{"KiB", "MiB", "NerveProject", "OpenAPI", "additionalProperties", "operationId", "taskItem", "taskList"}
)

// kept are the words a text does without, and why: a caller may be a program,
// and what nerve locks to decide a request is its own; a text says what the
// caller is answered.
var kept = []struct {
	word *regexp.Regexp
	why  string
}{
	{regexp.MustCompile(`(?i)\b(?:he|him|his|himself)\b`), "write they"},
	{regexp.MustCompile(`(?i)\block(?:s|ed|ing)?\b`), "say what is answered, not how it is decided"},
}

// texts checks every description and summary by namesOutside and kept.
func (r *ruleCheck) texts() {
	texts, err := textsOf(r.doc)
	if err != nil {
		r.report("texts", "%v", err)
		return
	}
	own := slices.Clone(properNames)
	if r.doc.Components != nil {
		own = slices.AppendSeq(own, maps.Keys(r.doc.Components.Schemas))
	}
	for _, item := range r.doc.Paths.Map() {
		for _, op := range item.Operations() {
			own = append(own, op.OperationID)
		}
	}
	for _, where := range slices.Sorted(maps.Keys(texts)) {
		for _, name := range namesOutside(texts[where], own) {
			r.report(strings.TrimPrefix(where, "/"), "names %q, which its reader does not find in the contract", name)
		}
		for _, k := range kept {
			if word := k.word.FindString(texts[where]); word != "" {
				r.report(strings.TrimPrefix(where, "/"), "says %q: %s", word, k.why)
			}
		}
	}
}

// namesOutside are the names in text of a design, of the server's source or
// of neither a schema nor an operation of the contract, whose names own has.
func namesOutside(text string, own []string) []string {
	names := slices.Concat(designName.FindAllString(text, -1), goName.FindAllString(text, -1))
	for _, name := range mixedName.FindAllString(text, -1) {
		if !slices.Contains(own, name) {
			names = append(names, name)
		}
	}
	return names
}

func TestTextRulesReportViolations(t *testing.T) {
	const text = "description: The things."
	where := "paths//api/v0/things/get/responses/200/description: "
	for _, tt := range []struct{ name, text, want string }{
		{"a chapter", "The things (§3.5).", `"§"`},
		{"a milestone", "The things (M8).", `"M8"`},
		{"a spec", "The things, as the spec has them.", `"spec"`},
		{"a Go name", "The things; matches store.Thing.", `"store.Thing"`},
		{"a Go package", "The things of internal/things.", `"internal/things"`},
		{"a type of neither", "The things a ThingReader reads.", `"ThingReader"`},
		{"an operation that is not there", "The things getThing reads.", `"getThing"`},
	} {
		t.Run(tt.name, func(t *testing.T) {
			doc := parse(t, strings.Replace(ruleCasesBase, text, "description: '"+tt.text+"'", 1))
			want := []string{where + "names " + tt.want + ", which its reader does not find in the contract"}
			if got := authoringViolations(doc, ruleCasesModules); !slices.Equal(got, want) {
				t.Errorf("violations = %q, want %q", got, want)
			}
		})
	}
	for _, tt := range []struct{ name, text, want string }{
		{"a caller who is a he", "The things he sees.", `"he": write they`},
		{"a caller's own", "His things.", `"His": write they`},
		{"a lock", "The things, read with the project locked.", `"locked": say what is answered, not how it is decided`},
	} {
		t.Run(tt.name, func(t *testing.T) {
			doc := parse(t, strings.Replace(ruleCasesBase, text, "description: '"+tt.text+"'", 1))
			want := []string{where + "says " + tt.want}
			if got := authoringViolations(doc, ruleCasesModules); !slices.Equal(got, want) {
				t.Errorf("violations = %q, want %q", got, want)
			}
		})
	}
	// The contract's own names, its codes and its properties are found there.
	own := strings.Replace(ruleCasesBase, text, "description: 'What listThings lists, a page of 1 MiB at most: not_found, Thing.name.'", 1)
	if got := authoringViolations(parse(t, own), ruleCasesModules); len(got) != 0 {
		t.Errorf("violations of a text of the contract's own names = %q, want none", got)
	}
	// A property named description is no text.
	property := strings.Replace(ruleCasesBase, "        note: {type: [string, 'null']}\n", "        description: {type: string, enum: [M8]}\n", 1)
	if got := authoringViolations(parse(t, property), ruleCasesModules); len(got) != 0 {
		t.Errorf("violations of a property named description = %q, want none", got)
	}
}

// texts are found wherever they stand: the document's own, a tag's, a
// parameter's, a schema's and an outbound request's.
func TestTextsOf(t *testing.T) {
	doc := parse(t, `
openapi: 3.1.0
info: {title: texts, version: v0, description: The document.}
tags:
  - {name: things, description: The tag.}
paths:
  /api/v0/things:
    get:
      summary: The summary.
      parameters:
        - {name: kind, in: query, description: The parameter., schema: {type: string}}
      responses:
        default: {description: The answer.}
webhooks:
  thing.made:
    post:
      description: The request sent.
      responses:
        default: {description: The answer taken.}
components:
  schemas:
    Thing:
      description: The schema.
      type: object
      properties:
        name: {type: string, description: The property.}
`)
	texts, err := textsOf(doc)
	if err != nil {
		t.Fatal(err)
	}
	want := []string{"The answer taken.", "The answer.", "The document.", "The parameter.", "The property.", "The request sent.", "The schema.",
		"The summary.", "The tag."}
	if got := slices.Sorted(maps.Values(texts)); !slices.Equal(got, want) {
		t.Errorf("texts = %q, want %q", got, want)
	}
}
