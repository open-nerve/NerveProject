package bootstrap

import (
	"encoding/json"
	"go/ast"
	"go/parser"
	"go/token"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
)

type storageContract struct {
	Routes []string `json:"routes"`
	Codes  []string `json:"x-problem-codes"`
}

func assertStorageDriverRoutes(t *testing.T, a *app, driver string) {
	t.Helper()
	var storage []string
	switch driver {
	case "local":
		storage = rawStorageContract(t).Routes
	case "s3":
		storage = []string{"/static", "/static/"}
	default:
		t.Fatalf("unknown storage contract driver %q", driver)
	}
	want := append([]string{"GET /healthz", "GET /readyz", "/api/", "/"}, storage...)
	want = append(want, "/api/mcp", "/api/mcp/", "/api/oauth", "/api/oauth/", "/.well-known", "/.well-known/")
	for _, op := range apitest.Load(t).Operations() {
		want = append(want, op.Pattern())
	}
	slices.Sort(want)
	got := a.router.Patterns()
	slices.Sort(got)
	if !slices.Equal(got, want) {
		t.Fatalf("%s whole router differs from exact API + platform + storage catalog:\ngot %q\nwant %q", driver, got, want)
	}
}

func rawStorageContract(t *testing.T) storageContract {
	t.Helper()
	data, err := os.ReadFile("../../../api/storage-local.json")
	if err != nil {
		t.Fatal(err)
	}
	var contract storageContract
	if err := json.Unmarshal(data, &contract); err != nil {
		t.Fatal(err)
	}
	if len(contract.Routes) == 0 || len(contract.Codes) == 0 {
		t.Fatal("raw storage contract is empty")
	}
	return contract
}

// The non-JSON routes have their own exact contract. Keep its owned codes equal
// to production literals so the frontend's bilingual catalog cannot drift.
func TestRawStorageErrorCatalog(t *testing.T) {
	t.Parallel()
	files, err := filepath.Glob("../modules/asset/adapter/http/*.go")
	if err != nil {
		t.Fatal(err)
	}
	codes := map[string]bool{}
	for _, file := range files {
		if strings.HasSuffix(file, "_test.go") {
			continue
		}
		parsed, err := parser.ParseFile(token.NewFileSet(), file, nil, 0)
		if err != nil {
			t.Fatal(err)
		}
		ast.Inspect(parsed, func(node ast.Node) bool {
			literal, ok := node.(*ast.BasicLit)
			if ok && literal.Kind == token.STRING {
				value, err := strconv.Unquote(literal.Value)
				if err == nil && strings.HasPrefix(value, "asset.") {
					codes[value] = true
				}
			}
			return true
		})
	}
	want := rawStorageContract(t).Codes
	slices.Sort(want)
	got := make([]string, 0, len(codes))
	for code := range codes {
		got = append(got, code)
	}
	slices.Sort(got)
	if !slices.Equal(got, want) {
		t.Fatalf("raw error codes %q differ from contract %q", got, want)
	}
}
