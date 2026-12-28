package archtest

import (
	"go/types"
	"strings"
	"testing"
)

// TestHandlersReadEveryFieldOfABody holds each field of a request's body to be
// read somewhere in its module's HTTP adapter: one the contract declares and
// no handler reads is taken with a 200 and lost. What a field holds is its
// mapping's (TestMappingsGiveEveryField), or converted whole.
func TestHandlersReadEveryFieldOfABody(t *testing.T) {
	pkgs := typedPackages(t)
	// A field is itself in its own package and another object, of the same
	// place, where it is imported.
	read := map[string]bool{}
	for _, p := range pkgs {
		if generatedCode.MatchString(p.PkgPath) {
			continue
		}
		for _, o := range p.TypesInfo.Uses {
			if v, ok := o.(*types.Var); ok && v.IsField() {
				read[p.Fset.Position(v.Pos()).String()] = true
			}
		}
	}
	fields := 0
	for _, p := range pkgs {
		if !strings.HasSuffix(p.PkgPath, "/adapter/http/gen") {
			continue
		}
		for _, name := range p.Types.Scope().Names() {
			body, ok := p.Types.Scope().Lookup(name).Type().Underlying().(*types.Struct)
			if !ok || !strings.HasSuffix(name, "RequestBody") {
				continue
			}
			for f := range body.Fields() {
				fields++
				if !read[p.Fset.Position(f.Pos()).String()] {
					t.Errorf("%s: no handler reads %s of %s: carry it on, or take it out of the contract", rel(p.PkgPath), f.Name(), strings.TrimSuffix(name, "JSONRequestBody"))
				}
			}
		}
	}
	// A loader that finds no body must not pass as "all are read".
	if fields < 100 {
		t.Errorf("met %d fields of the requests' bodies: the rule checks nothing", fields)
	}
}
