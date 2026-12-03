package archtest

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// hostPortCopy is one copy of the host-port helper of the test containers.
// pgtest (a postgres package) and s3test may not import each other or a
// platform package of their own (platformPackagesAreIndependent), so each
// keeps a copy; they may differ only in pkg, the import imp of their
// container type and that type.
type hostPortCopy struct {
	path, pkg, imp, container string
}

// maxShownLines bounds the differing lines one failure prints.
const maxShownLines = 10

// TestHostPortCopiesAreTheSame fails when the two copies of hostport.go
// differ in more than their package, container type and its import, and
// prints the lines that differ (M8/P1a).
func TestHostPortCopiesAreTheSame(t *testing.T) {
	copies := [2]hostPortCopy{
		{"internal/platform/postgres/pgtest/hostport.go", "pgtest", `tcpostgres "github.com/testcontainers/testcontainers-go/modules/postgres"`, "*tcpostgres.PostgresContainer"},
		{"internal/platform/s3test/hostport.go", "s3test", `"github.com/testcontainers/testcontainers-go"`, "testcontainers.Container"},
	}
	var lines [2][]string
	for i, c := range copies {
		raw, err := os.ReadFile(filepath.Join(moduleRoot, c.path))
		if err != nil {
			t.Fatal(err)
		}
		same := strings.NewReplacer("package "+c.pkg+"\n", "package PACKAGE\n", "\t"+c.imp+"\n", "\tIMPORT\n", c.container, "CONTAINER")
		lines[i] = strings.Split(same.Replace(string(raw)), "\n")
	}
	a, b := lines[0], lines[1]
	if len(a) != len(b) {
		t.Errorf("%s has %d lines, %s %d", copies[0].path, len(a), copies[1].path, len(b))
	}
	shown := 0
	for i := range min(len(a), len(b)) {
		if a[i] == b[i] {
			continue
		}
		if shown == maxShownLines {
			t.Errorf("more lines differ")
			break
		}
		t.Errorf("line %d differs:\n\t%s: %s\n\t%s: %s", i+1, copies[0].path, a[i], copies[1].path, b[i])
		shown++
	}
}
