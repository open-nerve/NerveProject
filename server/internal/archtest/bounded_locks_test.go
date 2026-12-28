package archtest

import (
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"testing"
)

// boundedLock is the end of a subquery that locks the first rows it reads.
var boundedLock = regexp.MustCompile(`(?i)\bLIMIT\s+(?:sqlc\.arg\(\w+\)|\d+)\s+FOR\s+(?:NO\s+KEY\s+)?UPDATE\b[^()]*\)`)

// A statement that writes the first rows it locks, a batch, reads them once,
// as a MATERIALIZED CTE: one joined to its table, as IN, runs again for each
// row of the table under some plans, and each time locks the next ones, so
// that the batch writes past its limit (M7-M8-05). The modules' tests run
// their batches under such a plan (pgtest.Rescanning); this finds the one
// that is written without such a test.
func TestABatchReadsTheRowsItLocksOnce(t *testing.T) {
	registerSources(t)
	files, err := filepath.Glob(filepath.Join(moduleRoot, "internal", "modules", "*", "adapter", "postgres", "queries", "*.sql"))
	if err != nil || len(files) == 0 {
		t.Fatalf("the statements: %d files, %v", len(files), err)
	}
	batches := 0
	for _, file := range files {
		content, err := os.ReadFile(file)
		if err != nil {
			t.Fatal(err)
		}
		n, rescanned := boundedLocks(string(content))
		batches += n
		for _, name := range rescanned {
			t.Errorf("%s: %s locks its batch in a subquery a plan may run again: make it a MATERIALIZED CTE", file, name)
		}
	}
	if batches == 0 {
		t.Error("no statement locks a batch: this looks for a form none has any more")
	}
}

// boundedLocks counts the statements of a file that write a batch they lock,
// and names those that do not read it as a MATERIALIZED CTE.
func boundedLocks(sql string) (n int, rescanned []string) {
	for statement := range strings.SplitSeq(sql, "-- name: ") {
		name, body, _ := strings.Cut(statement, " ")
		body = sqlComment.ReplaceAllString(body, "")
		for _, end := range boundedLock.FindAllStringIndex(body, -1) {
			n++
			if !strings.HasSuffix(strings.ToUpper(strings.TrimSpace(beforeParenthesis(body[:end[1]]))), "MATERIALIZED") {
				rescanned = append(rescanned, name)
			}
		}
	}
	return n, rescanned
}

// beforeParenthesis is what comes before the parenthesis that the last one of
// sql closes.
func beforeParenthesis(sql string) string {
	depth := 0
	for at := len(sql) - 1; at >= 0; at-- {
		switch sql[at] {
		case ')':
			depth++
		case '(':
			if depth--; depth == 0 {
				return sql[:at]
			}
		}
	}
	return ""
}

func TestBoundedLocks(t *testing.T) {
	const take = "SELECT r.id FROM t r WHERE r.x > (SELECT 1) ORDER BY r.id LIMIT sqlc.arg(batch) FOR NO KEY UPDATE SKIP LOCKED"
	for i, tt := range []struct {
		sql       string
		n         int
		rescanned []string
	}{
		{"-- name: A :many\nWITH l AS MATERIALIZED (\n  " + take + "\n)\nUPDATE t SET x = 1 FROM l WHERE t.id = l.id;\n", 1, nil},
		{"-- name: A :many\nUPDATE t SET x = 1 WHERE id IN (" + take + ");\n\n-- name: B :exec\nWITH l AS (" + take + ") DELETE FROM t USING l;\n", 2, []string{"A", "B"}},
		{"-- name: A :many\n-- IN (" + take + ")\nSELECT 1;\n", 0, nil},
		{"-- name: A :many\nUPDATE t SET x = 1 WHERE id IN (SELECT id FROM t ORDER BY id FOR UPDATE);\n-- name: B :many\n" + take + ";\n", 0, nil},
	} {
		t.Run(fmt.Sprint(i), func(t *testing.T) {
			if n, rescanned := boundedLocks(tt.sql); n != tt.n || !slices.Equal(rescanned, tt.rescanned) {
				t.Errorf("%d batches, rescanned %v; want %d, %v", n, rescanned, tt.n, tt.rescanned)
			}
		})
	}
}
