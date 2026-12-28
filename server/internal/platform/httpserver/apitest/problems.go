package apitest

import (
	"encoding/json"
	"flag"
	"fmt"
	"maps"
	"mime"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"sync"
	"testing"

	"github.com/getkin/kin-openapi/openapi3"
)

// problemCodesKey is the extension that lists the problem codes an
// operation can answer; at the top level, the codes every operation can
// answer (M2 design 3.11).
const problemCodesKey = "x-problem-codes"

// platformCodes are the codes without a module prefix (M2 design 3.11), and
// forbidden, the access module's refusal (M3 design 11.7).
var platformCodes = []string{
	"bad_request", "unauthorized", "forbidden", "not_found", "payload_too_large", "validation_failed",
	"rate_limited", "internal_error", "not_ready", "server_busy", "outcome_unknown",
}

// codePattern is the spelling of a code: a platform code, or a module's
// code prefixed with a module, e.g. identity.email_taken.
var codePattern = regexp.MustCompile(`^([a-z]+\.)?[a-z_]+$`)

// problemCodes reads the x-problem-codes of ext: present reports whether the
// extension is there at all.
func problemCodes(ext map[string]any) (codes []string, present bool, err error) {
	raw, present := ext[problemCodesKey]
	if !present {
		return nil, false, nil
	}
	list, ok := raw.([]any)
	if !ok {
		return nil, true, fmt.Errorf("%s is not a list", problemCodesKey)
	}
	for _, item := range list {
		code, ok := item.(string)
		if !ok {
			return nil, true, fmt.Errorf("%s holds %v, which is not a string", problemCodesKey, item)
		}
		codes = append(codes, code)
	}
	return codes, true, nil
}

// needsToken reports whether op declares a bearer requirement; such an
// operation can also answer unauthorized.
func needsToken(op *openapi3.Operation) bool {
	return op.Security != nil && len(*op.Security) > 0
}

// problemStatuses reads the status of each problem code from the file at
// path, api/problem-codes.json, which is exported from the server's source.
func problemStatuses(path string) (map[string]int, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	var file struct {
		Codes map[string]struct{ Status int }
	}
	if err := json.Unmarshal(data, &file); err != nil {
		return nil, fmt.Errorf("%s: %w", path, err)
	}
	statuses := make(map[string]int, len(file.Codes))
	for code, problem := range file.Codes {
		statuses[code] = problem.Status
	}
	return statuses, nil
}

// checkProblemCode fails a problem whose code op may not answer: the
// top-level codes, op's own, and unauthorized when op needs a token; and one
// answered under another status than its code's. The code is recorded as
// test's answer, for Main and Answers.
func (c *Contract) checkProblemCode(test string, op *openapi3.Operation, status int, header http.Header, body []byte) error {
	if media, _, _ := mime.ParseMediaType(header.Get("Content-Type")); media != "application/problem+json" {
		return nil
	}
	var p struct{ Code string }
	if err := json.Unmarshal(body, &p); err != nil {
		return fmt.Errorf("problem body: %w", err)
	}
	top, _, err := problemCodes(c.doc.Extensions)
	if err != nil {
		return err
	}
	own, _, err := problemCodes(op.Extensions)
	if err != nil {
		return err
	}
	allowed := slices.Concat(top, own)
	if needsToken(op) {
		allowed = append(allowed, "unauthorized")
	}
	if !slices.Contains(allowed, p.Code) {
		return fmt.Errorf("problem code %q is not declared: %s may answer %q", p.Code, op.OperationID, allowed)
	}
	if c.statuses != nil && c.statuses[p.Code] != status {
		return fmt.Errorf("problem code %q is answered as %d, api/problem-codes.json has it as %d", p.Code, status, c.statuses[p.Code])
	}
	answered.record(Answer{op.OperationID, p.Code, test})
	return nil
}

// Answer is a problem code that an operation answered in a test, by the
// name of the top-level one.
type Answer struct{ Operation, Code, Test string }

// answered records, process-wide, the answers that CheckResponse passed.
var answered = &recorder{answers: map[Answer]bool{}}

type recorder struct {
	mu      sync.Mutex
	answers map[Answer]bool
}

func (r *recorder) record(a Answer) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.answers[a] = true
}

func (r *recorder) snapshot() map[Answer]bool {
	r.mu.Lock()
	defer r.mu.Unlock()
	return maps.Clone(r.answers)
}

// Answers returns the problem codes that this run's responses passed
// CheckResponse with, for a package that says which of its tests has an
// operation answer which code.
func Answers() map[Answer]bool { return answered.snapshot() }

// Main runs the tests of a module's HTTP adapter, then fails the run unless
// every code that the module's operations declare in their own
// x-problem-codes was answered by some test through CheckResponse (M2 design
// 3.11): a declared code that nothing answers is a wrong contract. The use
// cases behind these handlers are fakes that answer what a test tells them:
// that the app itself comes to the code, bootstrap's tests show. A run that
// failed already, or was narrowed by -run, -skip or -short, is not checked.
// Every module's adapter/http tests use it:
//
//	func TestMain(m *testing.M) { apitest.Main(m, "identity") }
func Main(m *testing.M, module string) {
	code := m.Run()
	if code == 0 && !narrowed() {
		doc, err := loadModule(module)
		if err != nil {
			fmt.Fprintln(os.Stderr, err)
			os.Exit(1)
		}
		if missing := unanswered(doc, answered.snapshot()); len(missing) > 0 {
			fmt.Fprintf(os.Stderr, "api/modules/%s.yaml declares problem codes that no test answered through CheckResponse:\n", module)
			for _, entry := range missing {
				fmt.Fprintln(os.Stderr, "  "+entry)
			}
			code = 1
		}
	}
	os.Exit(code)
}

// narrowed reports whether this run leaves tests out.
func narrowed() bool {
	for _, name := range []string{"test.run", "test.skip"} {
		if f := flag.Lookup(name); f != nil && f.Value.String() != "" {
			return true
		}
	}
	return testing.Short()
}

// unanswered lists "operationId: code" for each code of doc's operations
// that answered does not hold, sorted.
func unanswered(doc *openapi3.T, answered map[Answer]bool) []string {
	type pair struct{ operation, code string }
	seen := map[pair]bool{}
	for a := range answered {
		seen[pair{a.Operation, a.Code}] = true
	}
	var missing []string
	for _, item := range doc.Paths.Map() {
		for _, op := range item.Operations() {
			codes, _, _ := problemCodes(op.Extensions)
			for _, code := range codes {
				if !seen[pair{op.OperationID, code}] {
					missing = append(missing, op.OperationID+": "+code)
				}
			}
		}
	}
	slices.Sort(missing)
	return missing
}

// loadModule loads api/modules/<module>.yaml.
func loadModule(module string) (*openapi3.T, error) {
	loader := newLoader()
	loader.IsExternalRefsAllowed = true // module files reference ../common.yaml
	path := filepath.Join(apiDir(), "modules", module+".yaml")
	doc, err := loader.LoadFromFile(path)
	if err != nil {
		return nil, fmt.Errorf("load %s: %w", path, err)
	}
	return doc, nil
}

// moduleNames lists the modules that have an api/modules/<m>.yaml.
func moduleNames() ([]string, error) {
	files, err := filepath.Glob(filepath.Join(apiDir(), "modules", "*.yaml"))
	if err != nil {
		return nil, err
	}
	var names []string
	for _, f := range files {
		names = append(names, filepath.Base(f[:len(f)-len(".yaml")]))
	}
	return names, nil
}
