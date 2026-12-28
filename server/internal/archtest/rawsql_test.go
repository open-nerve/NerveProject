package archtest

import (
	"fmt"
	"go/ast"
	"go/parser"
	"go/token"
	"io/fs"
	"maps"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"testing"
)

// TestModulesRunSQLOnlyThroughSQLC holds all of the server's SQL to M2 design
// 3.14, not only the queries sqlc sees (M3 design 6.5):
// outside the gen packages that sqlc writes, production code neither runs a
// statement of its own nor holds one. TestSQLCSchemaScope sees sqlc's
// queries only, so a statement run through pgx directly could read another
// module's tables, e.g. a member list that joins users instead of asking
// MemberProfiles; and what holds the pool without being a module, the
// composition root and the platform, could join any two of them. Tests are
// left out, and the packages that only they import (testHelpers): they seed
// fixtures with SQL.
func TestModulesRunSQLOnlyThroughSQLC(t *testing.T) {
	registerSources(t)
	files := map[string]string{}
	err := filepath.WalkDir(moduleRoot, func(path string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		rel, _ := filepath.Rel(moduleRoot, path)
		rel = filepath.ToSlash(rel)
		switch {
		case d.IsDir() && slices.Contains(testHelpers, rel):
			return fs.SkipDir
		case d.IsDir() || !strings.HasSuffix(path, ".go"):
			return nil
		}
		data, err := os.ReadFile(path)
		files[rel] = string(data)
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
	// A walk that misses who holds the pool must not pass as "no raw SQL".
	for _, holder := range []string{"internal/modules/issue/adapter/postgres/store.go", "internal/bootstrap/app.go", "internal/platform/postgres/pool.go"} {
		if _, ok := files[holder]; !ok {
			t.Fatalf("read %d files and not %s: the rule does not check it", len(files), holder)
		}
	}
	for _, v := range rawSQLViolations(files) {
		t.Error(v)
	}
	for path, statement := range ownStatements {
		if !strings.Contains(files[path], strconv.Quote(statement)) {
			t.Errorf("%s no longer runs %q: take it out of ownStatements", path, statement)
		}
	}
}

// ownStatements are the statements that production code runs itself, by file:
// each asks PostgreSQL about itself and reads no table of a module.
var ownStatements = map[string]string{
	"internal/platform/postgres/lock_wait.go": "SELECT pid FROM pg_locks WHERE pid = ANY($1) AND NOT granted",
}

// statementPasser is the file whose methods hand the statements they are given
// to the pool, sqlc's queries among them: what postgres.DB answers outside a
// transaction.
const statementPasser = "internal/platform/postgres/pool_wait.go"

// passedOn are the statements that the methods of f hand on as they were given
// them, each to the method of its own name.
func passedOn(f *ast.File) map[ast.Expr]bool {
	passed := map[ast.Expr]bool{}
	for _, d := range f.Decls {
		method, ok := d.(*ast.FuncDecl)
		if !ok || method.Recv == nil || len(method.Type.Params.List) < 2 || len(method.Type.Params.List[1].Names) != 1 {
			continue
		}
		given := method.Type.Params.List[1].Names[0].Name
		ast.Inspect(method.Body, func(n ast.Node) bool {
			if call, ok := n.(*ast.CallExpr); ok && len(call.Args) >= 2 {
				to, isMethod := call.Fun.(*ast.SelectorExpr)
				statement, isName := call.Args[1].(*ast.Ident)
				if isMethod && isName && to.Sel.Name == method.Name.Name && statement.Name == given {
					passed[statement] = true
				}
			}
			return true
		})
	}
	return passed
}

// statementMethods are the pgx methods that run SQL they are given: pgx's
// Conn, Tx and Batch results, pgxpool's Pool and Conn, and
// platform/postgres's Querier have the first six, and pgconn's PgConn,
// which a pgx.Conn's PgConn() returns, the last four. The call rule counts
// only calls with at least two arguments, a context and the SQL (or the
// batch, the table or the statement's name): a method of one of these names
// that takes fewer, such as url.URL.Query, runs no statement.
var statementMethods = []string{
	"Exec", "Query", "QueryRow", "SendBatch", "CopyFrom", "Prepare",
	"ExecParams", "ExecPrepared", "CopyTo", "ExecBatch",
}

// sqlText matches a string literal that holds a statement: upper-case SQL,
// as every query of this repository is written. Lower-case prose, such as a
// message that tells a user to "select a workspace from the list", is not
// matched.
var sqlText = regexp.MustCompile(`\b(?:SELECT\b[\s\S]*\bFROM|INSERT\s+INTO|UPDATE\s+\S+\s+SET|DELETE\s+FROM|TRUNCATE|MERGE\s+INTO)\b`)

// rawSQLViolations checks Go files, by path relative to server/: in a file that is neither a test nor generated (in
// the gen directory right under adapter/<kind>/, where sqlc and oapi-codegen
// write), no call of a statementMethods method with two arguments or more,
// and no string literal that sqlText matches, but for the file's own of
// ownStatements and what statementPasser hands on. A file that does not parse is reported too, so that it
// cannot hide either.
//
// The rule finds raw SQL written by accident, not an evasion. Out of its
// reach are: a statement that sqlText does not match, one without FROM
// (SELECT 1, SELECT pg_advisory_xact_lock($1)), a CTE (WITH ...), DDL or LOCK
// TABLE, when a wrapper of the pgx methods or a method with fewer than two
// arguments runs it; a pgx.Batch's Queue(sql) with a variable argument; a
// method value (run := tx.Query); SQL built from lower-case pieces. A port
// method of an app file named like a statementMethods method and called
// with two arguments or more is reported: name it after what it does
// (MemberByID, not Query).
func rawSQLViolations(files map[string]string) []string {
	var found []string
	for _, path := range slices.Sorted(maps.Keys(files)) {
		if strings.HasSuffix(path, "_test.go") || generated(path) {
			continue
		}
		fset := token.NewFileSet()
		f, err := parser.ParseFile(fset, path, files[path], parser.SkipObjectResolution)
		if err != nil {
			found = append(found, fmt.Sprintf("%s does not parse: %v", path, err))
			continue
		}
		var passed map[ast.Expr]bool
		if path == statementPasser {
			passed = passedOn(f)
		}
		own := func(e ast.Expr) bool {
			literal, ok := e.(*ast.BasicLit)
			return passed[e] || ok && ownStatements[path] != "" && literal.Value == strconv.Quote(ownStatements[path])
		}
		ast.Inspect(f, func(n ast.Node) bool {
			switch n := n.(type) {
			case *ast.CallExpr:
				if sel, ok := n.Fun.(*ast.SelectorExpr); ok && slices.Contains(statementMethods, sel.Sel.Name) && len(n.Args) >= 2 && !own(n.Args[1]) {
					found = append(found, fmt.Sprintf("%s: calls %s, which runs SQL outside sqlc's queries", fset.Position(n.Pos()), sel.Sel.Name))
				}
			case *ast.BasicLit:
				if n.Kind != token.STRING || own(n) {
					return true
				}
				if s, err := strconv.Unquote(n.Value); err == nil && sqlText.MatchString(s) {
					found = append(found, fmt.Sprintf("%s: holds SQL outside sqlc's queries", fset.Position(n.Pos())))
				}
			}
			return true
		})
	}
	return found
}

// generated reports whether path, relative to server/, is in the gen
// directory of a module's adapter (internal/modules/<module>/adapter/<kind>/gen/),
// where sqlc and oapi-codegen write; a gen directory anywhere else is
// checked like any other.
func generated(path string) bool {
	parts := strings.Split(path, "/")
	return len(parts) > 6 && parts[0] == "internal" && parts[1] == "modules" && parts[3] == "adapter" && parts[5] == "gen"
}
