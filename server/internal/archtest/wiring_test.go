package archtest

import (
	"fmt"
	"go/ast"
	"go/token"
	"go/types"
	"path/filepath"
	"slices"
	"testing"

	"golang.org/x/tools/go/packages"
)

// testReads are the module functions that no production code calls: they
// name what bootstrap's tests hold the module to.
var testReads = []string{"Actions", "ExternalTypes", "ReservedSlugs", "RuleKeys"}

// TestBootstrapTakesWhatEachModuleOffers holds the composition to every
// module: each function a module's root package exports, each method of its
// Module and each port of its Provided is used outside the module. So a new
// module's subscribers, event types, jobs with the kinds it enqueues, purger,
// logs and routes are not left behind: nothing else says that they are,
// neither when it starts nor when its first job waits for a worker.
func TestBootstrapTakesWhatEachModuleOffers(t *testing.T) {
	pkgs := typedPackages(t)
	used := map[string]bool{}
	for _, p := range pkgs {
		for _, o := range p.TypesInfo.Uses {
			if f, ok := o.(*types.Func); ok && f.Pkg() != nil && f.Pkg().Path() != p.PkgPath {
				used[f.FullName()] = true
			}
		}
		for _, s := range p.TypesInfo.Selections {
			if s.Obj().Pkg() != nil && s.Obj().Pkg().Path() != p.PkgPath {
				used[types.TypeString(s.Recv(), nil)+"."+s.Obj().Name()] = true
			}
		}
	}
	offers := 0
	check := func(name, what string) {
		offers++
		if !used[name] {
			t.Errorf("%s is used nowhere outside its module: wire it, or take it away", what)
		}
	}
	for _, p := range pkgs {
		module, layer, ok := moduleOf(p.PkgPath)
		if !ok || layer != "" {
			continue
		}
		for _, name := range p.Types.Scope().Names() {
			o := p.Types.Scope().Lookup(name)
			if f, ok := o.(*types.Func); ok && f.Exported() && !slices.Contains(testReads, name) {
				check(f.FullName(), module+"."+name)
			}
		}
		if m, ok := p.Types.Scope().Lookup("Module").(*types.TypeName); ok {
			for f := range m.Type().(*types.Named).Methods() {
				if f.Exported() {
					check(f.FullName(), module+".Module."+f.Name())
				}
			}
		}
		if provided, ok := p.Types.Scope().Lookup("Provided").(*types.TypeName); ok {
			for f := range provided.Type().Underlying().(*types.Struct).Fields() {
				if f.Exported() {
					check(provided.Type().String()+"."+f.Name(), module+".Provided."+f.Name())
				}
			}
		}
	}
	// A loader that finds no module must not pass as "all is wired".
	if offers < 50 {
		t.Errorf("met %d offers of the modules: the rule checks nothing", offers)
	}
}

// TestWiringIsReadOnceItIsFilled holds the composition's steps to their
// order: a field of bootstrap's wiring is read only after the statement that
// gives it its value, through every step from newAppWithFactories on. Read
// before, it is its zero, a port without its store, which compiles, starts,
// and fails the first request that needs it.
func TestWiringIsReadOnceItIsFilled(t *testing.T) {
	pkgs := typedPackages(t)
	at := slices.IndexFunc(pkgs, func(p *packages.Package) bool { return p.PkgPath == m("internal/bootstrap") })
	if at < 0 {
		t.Fatal("internal/bootstrap is not loaded")
	}
	p := pkgs[at]
	reads, early := earlyReads(p.Fset, p.Syntax, p.TypesInfo, "newAppWithFactories", "wiring")
	for _, e := range early {
		t.Error(e)
	}
	// A walk that does not enter the steps must not pass as "in order".
	if reads < 100 {
		t.Errorf("followed %d reads of the wiring from newAppWithFactories: the rule checks nothing", reads)
	}
}

// earlyReads follows the function named root through its statements in their
// order, and into each function of files it calls, once; it counts the reads
// of a field of the struct named carrier, and answers those before the field
// has a value, given by an assignment or in the struct's literal. Both
// branches of a condition count as run, and a function literal where it is
// written.
func earlyReads(fset *token.FileSet, files []*ast.File, info *types.Info, root, carrier string) (reads int, early []string) {
	fields, bodies := map[types.Object]bool{}, map[types.Object]*ast.BlockStmt{}
	var start *ast.BlockStmt
	for _, f := range files {
		for _, d := range f.Decls {
			if fn, ok := d.(*ast.FuncDecl); ok && fn.Body != nil {
				bodies[info.Defs[fn.Name]] = fn.Body
				if fn.Name.Name == root {
					start = fn.Body
				}
			}
		}
	}
	for _, o := range info.Defs {
		if name, ok := o.(*types.TypeName); ok && name.Name() == carrier {
			for f := range name.Type().Underlying().(*types.Struct).Fields() {
				fields[f] = true
			}
		}
	}
	filled := map[types.Object]bool{}
	var visit func(ast.Node)
	visit = func(root ast.Node) {
		ast.Inspect(root, func(n ast.Node) bool {
			switch n := n.(type) {
			case *ast.AssignStmt:
				for _, value := range n.Rhs {
					visit(value)
				}
				for _, to := range n.Lhs {
					if sel, ok := to.(*ast.SelectorExpr); ok && fields[info.Uses[sel.Sel]] {
						filled[info.Uses[sel.Sel]] = true
					} else {
						visit(to)
					}
				}
				return false
			case *ast.KeyValueExpr:
				if key, ok := n.Key.(*ast.Ident); ok && fields[info.Uses[key]] {
					visit(n.Value)
					filled[info.Uses[key]] = true
					return false
				}
			case *ast.CallExpr:
				for _, arg := range n.Args {
					visit(arg)
				}
				visit(n.Fun)
				called := info.Uses[calledName(n.Fun)]
				if body := bodies[called]; body != nil {
					delete(bodies, called)
					visit(body)
				}
				return false
			case *ast.SelectorExpr:
				if f := info.Uses[n.Sel]; fields[f] {
					reads++
					if !filled[f] {
						at := fset.Position(n.Pos())
						early = append(early, fmt.Sprintf("%s:%d reads %s.%s before it has its value", filepath.Base(at.Filename), at.Line, carrier, f.Name()))
					}
				}
			}
			return true
		})
	}
	visit(start)
	return reads, early
}

// calledName is the identifier of the function a call names, nil for a call
// of anything else.
func calledName(fun ast.Expr) *ast.Ident {
	switch fun := fun.(type) {
	case *ast.Ident:
		return fun
	case *ast.SelectorExpr:
		return fun.Sel
	}
	return nil
}

// A field given in the literal, by an assignment or by a step called before
// is there; one read by the statement that fills it, by a step called too
// soon, or never given is not.
func TestEarlyReads(t *testing.T) {
	const source = `package p

type wiring struct{ pool, ports, events, files, never int }

func build() {
	w := &wiring{pool: 1}
	w.provide()
	w.events = w.ports + w.pool
	var err error
	if w.files, err = open(w.files); err != nil {
		return
	}
	serve(w)
}

func (w *wiring) provide() {
	w.ports = w.events
	w.ports = w.pool
}

func open(n int) (int, error) { return n, nil }

func serve(w *wiring) { _ = w.files + w.never }
`
	fset, file, info := typedSource(t, source)
	reads, early := earlyReads(fset, []*ast.File{file}, info, "build", "wiring")
	want := []string{"p.go:17 reads wiring.events before it has its value", "p.go:10 reads wiring.files before it has its value",
		"p.go:23 reads wiring.never before it has its value"}
	if reads != 7 || !slices.Equal(early, want) {
		t.Errorf("%d reads, early %q; want 7, early %q", reads, early, want)
	}
}
