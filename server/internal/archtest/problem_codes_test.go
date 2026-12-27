package archtest

import (
	"bytes"
	"encoding/json"
	"flag"
	"go/ast"
	"go/constant"
	"go/parser"
	"go/token"
	"go/types"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"testing"

	"golang.org/x/tools/go/packages"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

var updateProblemCodes = flag.Bool("update-problem-codes", false, "rewrite api/problem-codes.json")

// problemCodesPath is api/problem-codes.json, relative to this package.
const problemCodesPath = "../../../api/problem-codes.json"

// problemCodesNote says on the file itself where it comes from.
const problemCodesNote = "每个错误码的 HTTP 状态，与模块的码在 detail 里说的话：由 make gen-go 从 server/ 的源码导出，不手改。" +
	"对外的接口文档从这里取状态与说明（tools/public-api.mjs）。"

// problemCode is what the source says of a problem code: its one HTTP
// status, and the sentences the problems of a module's code give as their
// detail. A platform code has none here: it says something else each time.
type problemCode struct {
	Status  int      `json:"status"`
	Details []string `json:"details,omitempty"`
}

// api/problem-codes.json is what the source says of every problem code. The
// public API description takes each code's status and sentence from it, so it
// is written from here and never by hand: make gen-go rewrites it.
func TestProblemCodesFileIsTheSources(t *testing.T) {
	var source bytes.Buffer
	enc := json.NewEncoder(&source)
	enc.SetEscapeHTML(false)
	enc.SetIndent("", "  ")
	if err := enc.Encode(struct {
		Description string                 `json:"description"`
		Codes       map[string]problemCode `json:"codes"`
	}{problemCodesNote, sourceProblemCodes(t)}); err != nil {
		t.Fatal(err)
	}
	if *updateProblemCodes && !t.Failed() {
		if err := os.WriteFile(problemCodesPath, source.Bytes(), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	file, err := os.ReadFile(problemCodesPath)
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(file, source.Bytes()) {
		t.Errorf("%s is not what the source says of the problem codes: run make gen. The source says:\n%s", problemCodesPath, source.Bytes())
	}
}

// TestANotFoundSaysOneThing holds a 404's code to one sentence. Modules do
// not import each other, so each that answers another's 404, as
// workspace.not_found, says its code and its sentence itself: a change of the
// sentence in one of them is a change in all. Another code may say on purpose
// what stands in the way each time, as planning.archived does.
func TestANotFoundSaysOneThing(t *testing.T) {
	checked := 0
	for code, c := range sourceProblemCodes(t) {
		if c.Status != http.StatusNotFound || len(c.Details) == 0 {
			continue
		}
		checked++
		if len(c.Details) > 1 {
			t.Errorf("%s says %q: one sentence for one code", code, c.Details)
		}
	}
	if checked < 15 {
		t.Errorf("met %d not-found codes with a sentence: the rule checks nothing", checked)
	}
}

// sourceProblemCodes reads every problem code out of the module's production
// code: wherever a call or a composite literal names a code and, beside it,
// a shared.Kind or a net/http status, as shared.NewError, a shared.Error, an
// httpserver.Problem and the local files' transferProblem do. The constants
// are the type checker's, so a named code, a named status and a sentence
// joined of two literals read as they compile. A code with two statuses
// fails t: callers branch on the code alone.
//
// This holds only while a module's error is given its code and its status
// where it is made. One written into a method of the error's type
// (constantProblem) would be answered and missing here, so it fails t.
func sourceProblemCodes(t *testing.T) map[string]problemCode {
	t.Helper()
	registerSources(t)
	pkgs, err := packages.Load(&packages.Config{
		Mode: packages.NeedName | packages.NeedFiles | packages.NeedCompiledGoFiles | packages.NeedImports |
			packages.NeedTypes | packages.NeedSyntax | packages.NeedTypesInfo,
		Dir: moduleRoot,
	}, "./internal/shared", "./internal/platform/httpserver/...", "./internal/modules/...")
	if err != nil {
		t.Fatalf("load packages: %v", err)
	}
	platform, isModules := platformCodes(t, pkgs), moduleCodes(t)
	codes, at := map[string]problemCode{}, map[string]token.Position{}
	for _, pkg := range pkgs {
		// make gen-go also runs before the code that a changed contract asks
		// for is written: a package that does not compile fails the check
		// alone, not the rewriting.
		for _, err := range pkg.Errors {
			if !*updateProblemCodes {
				t.Errorf("load %s: %v", pkg.PkgPath, err)
			}
		}
		for _, file := range pkg.Syntax {
			ast.Inspect(file, func(n ast.Node) bool {
				if _, _, inModule := moduleOf(pkg.PkgPath); inModule && constantProblem(pkg.TypesInfo, n) {
					t.Errorf("%s: a method says an error's code or status, where the export does not see it: give both to the error where it is made, as shared.NewError does",
						pkg.Fset.Position(n.Pos()))
				}
				code, found, ok := problemOf(pkg.TypesInfo, elementsOf(n), func(s string) bool {
					return slices.Contains(platform, s) || isModules(s)
				})
				if !ok {
					return true
				}
				position := pkg.Fset.Position(n.Pos())
				known, seen := codes[code]
				if seen && known.Status != found.Status {
					t.Errorf("%s: %s is %d here and %d at %s: a code has one status", position, code, found.Status, known.Status, at[code])
				}
				if slices.Contains(platform, code) {
					found.Details = nil
				}
				found.Details = slices.Compact(slices.Sorted(slices.Values(append(known.Details, found.Details...))))
				codes[code], at[code] = found, position
				return true
			})
		}
	}
	return codes
}

// elementsOf are the arguments of a call and the values of a composite
// literal; none for another node.
func elementsOf(n ast.Node) []ast.Expr {
	switch n := n.(type) {
	case *ast.CallExpr:
		return n.Args
	case *ast.CompositeLit:
		var values []ast.Expr
		for _, e := range n.Elts {
			if kv, ok := e.(*ast.KeyValueExpr); ok {
				e = kv.Value
			}
			values = append(values, e)
		}
		return values
	}
	return nil
}

// problemOf reads a problem code and its status out of elements, with every
// other constant string there as a sentence; false when they do not name
// both.
func problemOf(info *types.Info, elements []ast.Expr, isCode func(string) bool) (string, problemCode, bool) {
	var code string
	var found problemCode
	for _, e := range elements {
		value := info.Types[e]
		if value.Value == nil {
			continue
		}
		switch value.Value.Kind() {
		case constant.String:
			s := constant.StringVal(value.Value)
			if isCode(s) {
				code = s
			} else {
				found.Details = append(found.Details, s)
			}
		case constant.Int:
			n, _ := constant.Int64Val(value.Value)
			if types.TypeString(value.Type, nil) == m("internal/shared.Kind") {
				found.Status = shared.NewError(shared.Kind(n), "", "").ProblemStatus()
			} else if httpStatus(info, e) {
				found.Status = int(n)
			}
		}
	}
	return code, found, code != "" && found.Status != 0
}

// constantProblem reports whether n is a method by which an error says its
// problem's code or status, with a constant of its own in it.
func constantProblem(info *types.Info, n ast.Node) bool {
	method, ok := n.(*ast.FuncDecl)
	if !ok || method.Recv == nil || method.Name.Name != "ProblemCode" && method.Name.Name != "ProblemStatus" {
		return false
	}
	found := false
	ast.Inspect(method, func(n ast.Node) bool {
		e, ok := n.(ast.Expr)
		found = found || ok && info.Types[e].Value != nil
		return !found
	})
	return found
}

// An error's code and status may come from its fields, not from a constant
// in the method that says them, spelled out or by name.
func TestConstantProblem(t *testing.T) {
	const source = `package domain
const code = "things.taken"
type field struct{ code string; status int }
func (e field) ProblemCode() string { return e.code }
func (e field) ProblemStatus() int { return e.status }
type literal struct{}
func (literal) ProblemCode() string { return "things.taken" }
func (literal) ProblemStatus() int { return 409 }
type named struct{ full bool; status int }
func (named) ProblemCode() string { return code }
func (e named) ProblemStatus() int { if e.full { return 409 }; return e.status }
func (named) Error() string { return "is taken" }
func ProblemCode() string { return "no method" }
`
	fset := token.NewFileSet()
	file, err := parser.ParseFile(fset, "domain.go", source, 0)
	if err != nil {
		t.Fatal(err)
	}
	info := &types.Info{Types: map[ast.Expr]types.TypeAndValue{}}
	if _, err := new(types.Config).Check("domain", fset, []*ast.File{file}, info); err != nil {
		t.Fatal(err)
	}
	var got []int
	ast.Inspect(file, func(n ast.Node) bool {
		if constantProblem(info, n) {
			got = append(got, fset.Position(n.Pos()).Line)
		}
		return true
	})
	if want := []int{7, 8, 10, 11}; !slices.Equal(got, want) {
		t.Errorf("constantProblem() reports the methods at lines %v, want %v", got, want)
	}
}

// moduleCodes tells the spelling of a module's code, "identity.email_taken":
// a directory of internal/modules, a dot, lower snake.
func moduleCodes(t *testing.T) func(string) bool {
	t.Helper()
	dirs, err := os.ReadDir(filepath.Join(moduleRoot, "internal", "modules"))
	if err != nil {
		t.Fatal(err)
	}
	names := make([]string, 0, len(dirs))
	for _, dir := range dirs {
		names = append(names, dir.Name())
	}
	return regexp.MustCompile(`^(?:` + strings.Join(names, "|") + `)\.[a-z]+(?:_[a-z]+)*$`).MatchString
}

// httpStatus reports whether e is one of net/http's Status constants.
func httpStatus(info *types.Info, e ast.Expr) bool {
	sel, ok := e.(*ast.SelectorExpr)
	if !ok {
		return false
	}
	c, ok := info.Uses[sel.Sel].(*types.Const)
	return ok && c.Pkg() != nil && c.Pkg().Path() == "net/http" && strings.HasPrefix(c.Name(), "Status")
}

// platformCodes are the codes without a module: the values of the Code
// constants of shared and of the HTTP platform.
func platformCodes(t *testing.T, pkgs []*packages.Package) []string {
	t.Helper()
	var values []string
	for _, pkg := range pkgs {
		if pkg.PkgPath != m("internal/shared") && pkg.PkgPath != m("internal/platform/httpserver") {
			continue
		}
		scope := pkg.Types.Scope()
		for _, name := range scope.Names() {
			if c, ok := scope.Lookup(name).(*types.Const); ok && strings.HasPrefix(name, "Code") {
				values = append(values, constant.StringVal(c.Val()))
			}
		}
	}
	if len(values) == 0 {
		t.Fatal("no Code constant in shared or the HTTP platform: the platform's codes were not read")
	}
	return values
}
