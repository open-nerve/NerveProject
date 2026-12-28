package archtest

import (
	"fmt"
	"go/ast"
	"go/token"
	"go/types"
	"maps"
	"path/filepath"
	"slices"
	"strings"
	"testing"
)

// partialDeps are the dependencies the literal of a file may leave out, as
// <file>: <package>.<type>.<field>, and why. One the literal gives is
// reported, so the list holds no exception that is none.
var partialDeps = map[string]string{
	"internal/bootstrap/app_modules.go: internal/modules/asset/app.AccessDeps.Assets":                 "asset.New gives its own store",
	"internal/modules/workspace/admin.go: internal/modules/workspace/app.CreateWorkspaceDeps.Enabled": "ExecuteForAdmin creates whatever the setting says",
}

// TestDepsLiteralsGiveEveryField holds every literal of a *Deps struct in the
// production code to give all of its fields. Hardly a New checks its
// dependencies (asset's does), so one left out is a nil that shows at its
// first use, to whoever makes that request; a dependency added to a module is
// asked for here at every place that builds it. The parts the composition
// itself is built from need no rule: their literals are unkeyed (bootstrap's
// app_ports.go), which the compiler holds to all of them.
func TestDepsLiteralsGiveEveryField(t *testing.T) {
	pkgs := typedPackages(t)
	root, err := filepath.Abs(moduleRoot)
	if err != nil {
		t.Fatal(err)
	}
	literals, met := 0, map[string]bool{}
	for _, p := range pkgs {
		n, left := partialLiterals(p.Fset, p.Syntax, p.TypesInfo, isDeps)
		literals += n
		for _, l := range left {
			file, err := filepath.Rel(root, l.at.Filename)
			if err != nil {
				t.Fatal(err)
			}
			exception := filepath.ToSlash(file) + ": " + l.field
			if _, ok := partialDeps[exception]; ok {
				met[exception] = true
				continue
			}
			t.Errorf("%s:%d leaves out %s: give it, or say in partialDeps why not", file, l.at.Line, l.field)
		}
	}
	// A loader that finds no literal must not pass as "all are complete".
	if literals < 100 {
		t.Errorf("met %d literals of a Deps struct: the rule checks nothing", literals)
	}
	for _, exception := range slices.Sorted(maps.Keys(partialDeps)) {
		if !met[exception] {
			t.Errorf("partialDeps has %q, which the file's literals give: take it off", exception)
		}
	}
}

// isDeps is whether named is a struct of dependencies, by its name.
func isDeps(named *types.Named) bool { return strings.HasSuffix(named.Obj().Name(), "Deps") }

// partialLiteral is a field a literal leaves out, as <package>.<type>.<field>,
// and where the literal is; whether it gives none at all; and whether the
// declaration the literal is in sets the field of a value of the type
// elsewhere, by assigning it or filling it through its address or a slice.
type partialLiteral struct {
	field      string
	at         token.Position
	empty, set bool
}

// partialLiterals counts the literals in files of the structs that held picks,
// and answers the fields they leave out.
func partialLiterals(fset *token.FileSet, files []*ast.File, info *types.Info, held func(*types.Named) bool) (literals int, left []partialLiteral) {
	for _, f := range files {
		for _, decl := range f.Decls {
			set := fieldsSet(decl, info)
			ast.Inspect(decl, func(n ast.Node) bool {
				literal, ok := n.(*ast.CompositeLit)
				if !ok {
					return true
				}
				named, ok := types.Unalias(info.TypeOf(literal)).(*types.Named)
				if !ok || !held(named) {
					return true
				}
				fields, ok := named.Underlying().(*types.Struct)
				if !ok {
					return true
				}
				literals++
				given := map[string]bool{}
				for _, e := range literal.Elts {
					pair, ok := e.(*ast.KeyValueExpr)
					if !ok {
						return true // without its keys, a literal gives every field or does not compile
					}
					given[pair.Key.(*ast.Ident).Name] = true
				}
				for field := range fields.Fields() {
					if !given[field.Name()] {
						left = append(left, partialLiteral{field: typeName(named) + "." + field.Name(), at: fset.Position(literal.Pos()),
							empty: len(literal.Elts) == 0, set: set[field.Origin()]})
					}
				}
				return true
			})
		}
	}
	return literals, left
}

// typeName is named as <package>.<type>.
func typeName(named *types.Named) string {
	return rel(named.Obj().Pkg().Path()) + "." + named.Obj().Name()
}

// fieldsSet are the fields that decl assigns, or takes the address or a slice of.
func fieldsSet(decl ast.Decl, info *types.Info) map[*types.Var]bool {
	set := map[*types.Var]bool{}
	add := func(e ast.Expr) {
		if s, ok := e.(*ast.SelectorExpr); ok {
			if field, ok := info.Uses[s.Sel].(*types.Var); ok && field.IsField() {
				set[field.Origin()] = true
			}
		}
	}
	ast.Inspect(decl, func(n ast.Node) bool {
		switch n := n.(type) {
		case *ast.AssignStmt:
			for _, e := range n.Lhs {
				add(e)
			}
		case *ast.UnaryExpr:
			if n.Op == token.AND {
				add(n.X)
			}
		case *ast.SliceExpr:
			add(n.X)
		}
		return true
	})
	return set
}

// Each way a literal gives its struct's fields, and each way it leaves one
// out: among keys, with no elements at all, within another literal, behind a
// pointer or an alias, and for the lines after it to set. Another struct may
// leave out what it likes.
func TestPartialLiterals(t *testing.T) {
	const source = `package p

type Deps struct { Tx, Clock any }
type FlowDeps struct { Inner Deps; Rows any }
type KeyedDeps[T any] struct { Key [2]byte; Of T }
type config struct { Size, Rate int }
type alias = Deps

var (
	whole   = Deps{Tx: 1, Clock: 2}
	unkeyed = Deps{1, 2}
	other   = config{Size: 1}
	part    = Deps{Tx: 1}
	empty   = &Deps{}
	inner   = FlowDeps{Inner: Deps{Clock: 1}, Rows: 2}
	aliased = alias{Clock: 1}
	listed  = []Deps{{Tx: 1}}
)

func later() (Deps, FlowDeps, KeyedDeps[int]) {
	d := Deps{Tx: 1}
	d.Clock = 2
	f := &FlowDeps{Rows: 1}
	fill(&f.Inner)
	k := KeyedDeps[int]{}
	copy(k.Key[:], "k")
	return d, *f, k
}
func fill(d *Deps) { d.Tx = 1 }
`
	fset, file, info := typedSource(t, source)
	literals, left := partialLiterals(fset, []*ast.File{file}, info, isDeps)
	var got []string
	for _, l := range left {
		line := fmt.Sprintf("%d %s", l.at.Line, l.field)
		if l.empty {
			line += " empty"
		}
		if l.set {
			line += " set"
		}
		got = append(got, line)
	}
	want := []string{"13 p.Deps.Clock", "14 p.Deps.Tx empty", "14 p.Deps.Clock empty", "15 p.Deps.Tx", "16 p.Deps.Tx",
		"17 p.Deps.Clock", "21 p.Deps.Clock set", "23 p.FlowDeps.Inner set", "25 p.KeyedDeps.Key empty set", "25 p.KeyedDeps.Of empty"}
	if literals != 11 || !slices.Equal(got, want) {
		t.Errorf("%d literals, leaving out %q; want 11, leaving out %q", literals, got, want)
	}
}
