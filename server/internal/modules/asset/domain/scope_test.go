package domain

import (
	"go/ast"
	"go/parser"
	"go/token"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"testing"
)

// A kind of host or a purpose that is added to the constants without a word
// in the table would be refused, or its files kept from their readers, with
// nothing to say so.
func TestEveryScopeHasItsRow(t *testing.T) {
	kinds, purposes := declared(t, "ScopeKind"), declared(t, "Purpose")
	for _, kind := range kinds {
		if _, ok := scopes[ScopeKind(kind)]; !ok {
			t.Errorf("scope kind %q has no row", kind)
		}
	}
	for kind, rule := range scopes {
		if !slices.Contains(kinds, string(kind)) {
			t.Errorf("the row of %q is of no declared scope kind", kind)
		}
		if len(rule.images)+len(rule.attachments) == 0 {
			t.Errorf("the row of %q has no purpose", kind)
		}
		if rule.sharing == 0 {
			t.Errorf("the row of %q does not say who sees its files", kind)
		}
		if (len(rule.parents) == 0) != (kind == ScopeUser) {
			t.Errorf("the row of %q names the parents %v; want none for the applicant alone", kind, rule.parents)
		}
		for _, purpose := range slices.Concat(rule.images, rule.attachments) {
			if !slices.Contains(purposes, string(purpose)) {
				t.Errorf("the row of %q has the undeclared purpose %q", kind, purpose)
			}
		}
	}
	for _, purpose := range purposes {
		image, attachment := 0, 0
		for _, rule := range scopes {
			if slices.Contains(rule.images, Purpose(purpose)) {
				image++
			}
			if slices.Contains(rule.attachments, Purpose(purpose)) {
				attachment++
			}
		}
		if (image == 0) == (attachment == 0) {
			t.Errorf("purpose %q is an image's in %d rows and an attachment's in %d; want one of the two", purpose, image, attachment)
		}
	}
}

// declared are the values of this package's constants of type name.
func declared(t *testing.T, name string) []string {
	t.Helper()
	files, err := filepath.Glob("*.go")
	if err != nil {
		t.Fatal(err)
	}
	var values []string
	for _, path := range files {
		if strings.HasSuffix(path, "_test.go") {
			continue
		}
		file, err := parser.ParseFile(token.NewFileSet(), path, nil, parser.SkipObjectResolution)
		if err != nil {
			t.Fatal(err)
		}
		for _, d := range file.Decls {
			g, ok := d.(*ast.GenDecl)
			if !ok || g.Tok != token.CONST {
				continue
			}
			for _, s := range g.Specs {
				spec := s.(*ast.ValueSpec)
				if of, ok := spec.Type.(*ast.Ident); !ok || of.Name != name {
					continue
				}
				for _, v := range spec.Values {
					value, err := strconv.Unquote(v.(*ast.BasicLit).Value)
					if err != nil {
						t.Fatal(err)
					}
					values = append(values, value)
				}
			}
		}
	}
	if len(values) == 0 {
		t.Fatalf("no constant of type %s is declared: nothing is checked", name)
	}
	return values
}
