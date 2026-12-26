package archtest

import (
	"fmt"
	"go/ast"
	"go/constant"
	"go/token"
	"go/types"
	"maps"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"testing"
	"time"

	"golang.org/x/tools/go/packages"
	"golang.org/x/tools/go/types/typeutil"
)

// roomyBounds are the parallel tests of bootstrap that hold a time under a
// limit all the same, and why no load beside them brings them near it.
var roomyBounds = map[string]string{
	"TestRawStorageDefaultSlowUpload": "32s of upload at a set pace against 55s; run alone it would add those 32s to its shard",
}

// Each test of bootstrap says in its first statement how it runs,
// t.Parallel() or alone(t, why), as parallel_test.go there has it; and a
// parallel one reaches nothing that the load beside it, or another test's
// statement, would decide (decidedBeside).
func TestBootstrapTestsSayHowTheyRun(t *testing.T) {
	registerSources(t)
	tests, violations := testRuns(testPackage(t, moduleRoot, "./internal/bootstrap"), roomyBounds)
	if tests < 500 {
		t.Errorf("%d tests found in bootstrap: the rule does not see them all", tests)
	}
	for _, v := range violations {
		t.Error(v)
	}
}

// testPackage loads the package at pattern, of the module at root, with its
// test files.
func testPackage(t *testing.T, root, pattern string) *packages.Package {
	t.Helper()
	pkgs, err := packages.Load(&packages.Config{
		Mode:  packages.NeedName | packages.NeedFiles | packages.NeedImports | packages.NeedTypes | packages.NeedSyntax | packages.NeedTypesInfo,
		Dir:   root,
		Tests: true,
	}, pattern)
	if err != nil {
		t.Fatalf("load packages: %v", err)
	}
	// Of its variants, the one compiled with the test files.
	i := slices.IndexFunc(pkgs, func(p *packages.Package) bool { return p.ID == p.PkgPath+" ["+p.PkgPath+".test]" })
	if i < 0 {
		t.Fatalf("%s is not loaded with its tests", pattern)
	}
	for _, err := range pkgs[i].Errors {
		t.Errorf("load %s: %v", pattern, err)
	}
	return pkgs[i]
}

// testRuns counts the tests of p and tells what is wrong with how they say
// they run: a test that says nothing, a parallel one that reaches what is
// decidedBeside it and is not in roomy, and one in roomy that need not be. A
// test reaches what the functions and package variables of the test files
// hold that it names, itself or through others, called or passed on.
func testRuns(p *packages.Package, roomy map[string]string) (tests int, violations []string) {
	type node struct {
		names []types.Object
		found string // the first thing decidedBeside, and where
	}
	nodes := map[types.Object]*node{}
	add := func(name *ast.Ident, holds ast.Node) {
		n := &node{}
		nodes[p.TypesInfo.Defs[name]] = n
		ast.Inspect(holds, func(at ast.Node) bool {
			if id, ok := at.(*ast.Ident); ok {
				if o := p.TypesInfo.Uses[id]; o != nil && o.Pkg() == p.Types {
					n.names = append(n.names, o)
				}
			}
			if what := decidedBeside(p.TypesInfo, at); what != "" && n.found == "" {
				pos := p.Fset.Position(at.Pos())
				n.found = fmt.Sprintf("%s (%s:%d)", what, filepath.Base(pos.Filename), pos.Line)
			}
			return true
		})
	}
	var parallel []types.Object
	for _, f := range p.Syntax {
		if !strings.HasSuffix(p.Fset.Position(f.Package).Filename, "_test.go") {
			continue
		}
		for _, d := range f.Decls {
			switch d := d.(type) {
			case *ast.FuncDecl:
				add(d.Name, d.Body)
				if !isTest(p.TypesInfo, d) {
					continue
				}
				tests++
				switch firstCall(p.TypesInfo, d) {
				case "(*testing.T).Parallel":
					parallel = append(parallel, p.TypesInfo.Defs[d.Name])
				case p.PkgPath + ".alone":
				default:
					violations = append(violations, d.Name.Name+" does not say how it runs: begin it with t.Parallel(), or with alone and why")
				}
			case *ast.GenDecl:
				for _, s := range d.Specs {
					if s, ok := s.(*ast.ValueSpec); ok {
						for _, name := range s.Names {
							add(name, s)
						}
					}
				}
			}
		}
	}
	unneeded := maps.Clone(roomy)
	for _, test := range parallel {
		chains := map[types.Object]string{test: test.Name() + " is parallel"}
		for queue := []types.Object{test}; len(queue) > 0; queue = queue[1:] {
			n := nodes[queue[0]]
			if n == nil {
				continue // none of the test files' functions and package variables
			}
			if n.found != "" {
				if _, exempt := roomy[test.Name()]; !exempt {
					violations = append(violations, fmt.Sprintf("%s but %s: begin it with alone and why", chains[queue[0]], n.found))
				}
				delete(unneeded, test.Name())
				break
			}
			for _, o := range n.names {
				if _, seen := chains[o]; !seen {
					chains[o] = chains[queue[0]] + " → " + o.Name()
					queue = append(queue, o)
				}
			}
		}
	}
	for _, name := range slices.Sorted(maps.Keys(unneeded)) {
		violations = append(violations, name+" need not be exempt: it is not parallel, or reaches nothing decided beside it")
	}
	return tests, violations
}

// isTest reports whether go test runs f: a function Test… of a *testing.T.
func isTest(info *types.Info, f *ast.FuncDecl) bool {
	signature := info.Defs[f.Name].Type().(*types.Signature)
	return f.Recv == nil && strings.HasPrefix(f.Name.Name, "Test") && signature.Params().Len() == 1 &&
		signature.Params().At(0).Type().String() == "*testing.T"
}

// firstCall is the full name of the function that f's first statement calls;
// "" when it is not a call.
func firstCall(info *types.Info, f *ast.FuncDecl) string {
	if len(f.Body.List) == 0 {
		return ""
	}
	statement, ok := f.Body.List[0].(*ast.ExprStmt)
	if !ok {
		return ""
	}
	call, ok := statement.X.(*ast.CallExpr)
	if !ok {
		return ""
	}
	if called := typeutil.StaticCallee(info, call); called != nil {
		return called.FullName()
	}
	return ""
}

// clusterStatement is SQL that changes what every database of the one
// PostgreSQL of a test binary shares.
var clusterStatement = regexp.MustCompile(`\b(CREATE|ALTER|DROP) (ROLE|USER)\b|\bALTER SYSTEM\b`)

// A busy machine may use up a limit of shortLimit on a request, a wait for a
// lock or a context before the test has seen what the limit ends; none makes
// anything take roomyLimit.
const (
	shortLimit = time.Second
	roomyLimit = time.Minute
)

// decidedBeside says what n does whose outcome is up to what runs beside the
// test: it holds a measured time under a limit below roomyLimit; sets a
// request, a wait for a lock or a context a limit of shortLimit or less; or
// changes the roles or the settings of the whole PostgreSQL. "" for any other
// node.
func decidedBeside(info *types.Info, n ast.Node) string {
	known := func(e ast.Expr) (time.Duration, bool) {
		v := info.Types[e]
		if v.Value == nil || v.Type.String() != "time.Duration" {
			return 0, false
		}
		d, exact := constant.Int64Val(v.Value)
		return time.Duration(d), exact
	}
	brief := func(limit ast.Expr) bool {
		d, fixed := known(limit)
		return fixed && d <= shortLimit
	}
	limits := func(field, value ast.Expr) bool {
		if s, ok := field.(*ast.SelectorExpr); ok {
			field = s.Sel
		}
		id, ok := field.(*ast.Ident)
		return ok && (id.Name == "LockTimeout" || id.Name == "RequestTimeout") && brief(value)
	}
	const short = "gives a request, a wait for a lock or a context a second or less"
	switch n := n.(type) {
	case *ast.BinaryExpr:
		took, limit := n.X, n.Y
		switch n.Op {
		case token.GTR, token.GEQ:
		case token.LSS, token.LEQ:
			// limit < took; took < limit holds a time over a limit.
			took, limit = n.Y, n.X
			if _, fixed := known(limit); !fixed {
				return ""
			}
		default:
			return ""
		}
		if _, fixed := known(took); fixed || info.Types[took].Type.String() != "time.Duration" {
			return ""
		}
		if d, fixed := known(limit); !fixed || d < roomyLimit {
			return "holds a time under a limit"
		}
	case *ast.CallExpr:
		if f := typeutil.StaticCallee(info, n); f != nil && f.FullName() == "context.WithTimeout" && brief(n.Args[1]) {
			return short
		}
	case *ast.KeyValueExpr:
		if limits(n.Key, n.Value) {
			return short
		}
	case *ast.AssignStmt:
		for i := range n.Lhs {
			if len(n.Lhs) == len(n.Rhs) && limits(n.Lhs[i], n.Rhs[i]) {
				return short
			}
		}
	case *ast.BasicLit:
		if n.Kind == token.STRING && clusterStatement.MatchString(n.Value) {
			return "changes what all databases of the PostgreSQL share"
		}
	}
	return ""
}

// The rule catches each gap, and nothing beside: a module of its own, whose
// tests each have one.
func TestTestRunsCatchesEachGap(t *testing.T) {
	const source = `package p

import (
	"context"
	"testing"
	"time"
)

type limits struct{ LockTimeout, RequestTimeout time.Duration }

var (
	began time.Time
	limit = time.Second
	cases = []func(t *testing.T){within}
)

func alone(*testing.T, string) {}

func within(t *testing.T) {
	if time.Since(began) >= limit {
		t.Error("late")
	}
}

func TestSilent(t *testing.T)       { within(t) }
func TestEmpty(t *testing.T)        {}
func TestSaysItLate(t *testing.T)   { t.Log("first"); t.Parallel() }
func TestAlone(t *testing.T)        { alone(t, "it times itself"); within(t) }
func TestParallel(t *testing.T)     { t.Parallel(); _ = limits{LockTimeout: 2 * time.Second} }
func TestLowerBound(t *testing.T)   { t.Parallel(); _ = time.Since(began) < time.Second || time.Second > limit }
func TestRoomy(t *testing.T)        { t.Parallel(); _ = time.Since(began) > time.Minute || time.Hour <= time.Since(began) }
func TestCalls(t *testing.T)        { t.Parallel(); t.Run("sub", func(t *testing.T) { within(t) }) }
func TestPassesOn(t *testing.T)     { t.Parallel(); t.Run("sub", within) }
func TestTable(t *testing.T)        { t.Parallel(); cases[0](t) }
func TestMirrored(t *testing.T)     { t.Parallel(); _ = time.Second < time.Since(began) }
func TestShortLiteral(t *testing.T) { t.Parallel(); _ = limits{RequestTimeout: time.Second} }
func TestShortSet(t *testing.T)     { t.Parallel(); var l limits; l.RequestTimeout, l.LockTimeout = time.Minute, 300*time.Millisecond }
func TestShortContext(t *testing.T) { t.Parallel(); _, end := context.WithTimeout(t.Context(), time.Second); end() }
func TestLongContext(t *testing.T)  { t.Parallel(); _, end := context.WithTimeout(t.Context(), 2*time.Second); end() }
func TestRoles(t *testing.T)        { t.Parallel(); t.Log("CREATE ROLE owner") }
func TestExempt(t *testing.T)       { t.Parallel(); within(t) }
func TestExemptAlone(t *testing.T)  { alone(t, "it times itself"); within(t) }
func helper(t *testing.T)           { within(t) }
`
	dir := t.TempDir()
	for name, content := range map[string]string{"go.mod": "module p\n\ngo 1.27\n", "p.go": "package p\n", "p_test.go": source} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(content), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	const (
		silent = " does not say how it runs: begin it with t.Parallel(), or with alone and why"
		timed  = " but holds a time under a limit (p_test.go:"
		short  = " but gives a request, a wait for a lock or a context a second or less (p_test.go:"
		run    = "): begin it with alone and why"
	)
	want := []string{
		"TestSilent" + silent, "TestEmpty" + silent, "TestSaysItLate" + silent,
		"TestCalls is parallel → within" + timed + "20" + run,
		"TestPassesOn is parallel → within" + timed + "20" + run,
		"TestTable is parallel → cases → within" + timed + "20" + run,
		"TestMirrored is parallel" + timed + "35" + run,
		"TestShortLiteral is parallel" + short + "36" + run,
		"TestShortSet is parallel" + short + "37" + run,
		"TestShortContext is parallel" + short + "38" + run,
		"TestRoles is parallel but changes what all databases of the PostgreSQL share (p_test.go:40" + run,
		"TestExemptAlone need not be exempt: it is not parallel, or reaches nothing decided beside it",
		"TestRenamed need not be exempt: it is not parallel, or reaches nothing decided beside it",
	}
	tests, got := testRuns(testPackage(t, dir, "."), map[string]string{"TestExempt": "", "TestExemptAlone": "", "TestRenamed": ""})
	if tests != 18 || !slices.Equal(got, want) {
		t.Errorf("%d tests, told:\n%s\nwant 18:\n%s", tests, strings.Join(got, "\n"), strings.Join(want, "\n"))
	}
}
