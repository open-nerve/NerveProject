package sharedtest

import (
	"go/ast"
	"go/parser"
	"go/token"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"testing"
)

// logs reports whether a fake of the package under test, whose directory is
// the working one, logs a call as name: a method called name, which the
// package's code calls, has a string in it that begins with name. A fake that
// stands in for one owner of a port among several puts the owner before it
// ("Answers.Now"), and that of the transaction logs WithinTx as "Begin".
func logs(t testing.TB, name string) bool {
	t.Helper()
	dir, err := os.Getwd()
	if err != nil {
		t.Fatal(err)
	}
	read.Lock()
	defer read.Unlock()
	if read.names[dir] == nil {
		if read.names[dir], err = loggedIn(dir); err != nil {
			t.Fatal(err)
		}
	}
	return read.names[dir][name]
}

// read keeps what loggedIn answers, by directory, so that a package's files
// are read once.
var read = struct {
	sync.Mutex
	names map[string]map[string]bool
}{names: map[string]map[string]bool{}}

// loggedIn are the names under which the fakes in dir's tests log the methods
// that dir's code calls.
func loggedIn(dir string) (map[string]bool, error) {
	files, err := filepath.Glob(filepath.Join(dir, "*.go"))
	if err != nil {
		return nil, err
	}
	called, logged := map[string]bool{}, map[string]string{} // a name logged, by its method
	for _, file := range files {
		parsed, err := parser.ParseFile(token.NewFileSet(), file, nil, parser.SkipObjectResolution)
		if err != nil {
			return nil, err
		}
		if !strings.HasSuffix(file, "_test.go") {
			ast.Inspect(parsed, func(n ast.Node) bool {
				if s, ok := n.(*ast.SelectorExpr); ok {
					called[s.Sel.Name] = true
				}
				return true
			})
			continue
		}
		for _, d := range parsed.Decls {
			fake, ok := d.(*ast.FuncDecl)
			if !ok || fake.Recv == nil || fake.Body == nil {
				continue
			}
			ast.Inspect(fake.Body, func(n ast.Node) bool {
				if text, ok := n.(*ast.BasicLit); ok && text.Kind == token.STRING {
					if name, ok := loggedAs(text.Value, fake.Name.Name); ok {
						logged[name] = fake.Name.Name
					}
				}
				return true
			})
		}
	}
	names := map[string]bool{}
	for name, method := range logged {
		names[name] = called[method]
	}
	return names, nil
}

// loggedAs is the name that literal, a string in a fake's method, logs the
// method under, if it does.
func loggedAs(literal, method string) (string, bool) {
	text, err := strconv.Unquote(literal)
	if err != nil {
		return "", false
	}
	name, _, _ := strings.Cut(text, " ")
	return name, name == method || strings.HasSuffix(name, "."+method) || name == "Begin" && method == "WithinTx"
}
