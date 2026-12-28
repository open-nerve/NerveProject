package shared_test

import (
	"errors"
	"fmt"
	"go/ast"
	"go/parser"
	"go/token"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

func TestKindStatus(t *testing.T) {
	tests := []struct {
		kind shared.Kind
		want int
	}{
		{shared.KindInvalid, 422},
		{shared.KindBadRequest, 400},
		{shared.KindUnauthenticated, 401},
		{shared.KindForbidden, 403},
		{shared.KindNotFound, 404},
		{shared.KindConflict, 409},
		{shared.KindRateLimited, 429},
		{shared.KindUnavailable, 503},
		{shared.Kind(0), 500},
		{shared.Kind(99), 500},
	}
	for _, tt := range tests {
		if got := shared.NewError(tt.kind, "m.code", "d").ProblemStatus(); got != tt.want {
			t.Errorf("Kind %d: ProblemStatus() = %d, want %d", tt.kind, got, tt.want)
		}
	}
}

func TestConstructors(t *testing.T) {
	tests := []struct {
		name   string
		err    *shared.Error
		status int
		code   string
		retry  time.Duration
	}{
		{"Invalid", shared.Invalid(), 422, "validation_failed", 0},
		{"Unauthenticated", shared.Unauthenticated(), 401, "unauthorized", 0},
		{"Forbidden", shared.Forbidden(), 403, "forbidden", 0},
		{"RateLimited", shared.RateLimited(1500 * time.Millisecond), 429, "rate_limited", 1500 * time.Millisecond},
		{"ServerBusy", shared.ServerBusy(time.Second), 503, "server_busy", time.Second},
		{"NewError", shared.NewError(shared.KindConflict, "identity.email_taken", "taken"), 409, "identity.email_taken", 0},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if tt.err.ProblemStatus() != tt.status || tt.err.ProblemCode() != tt.code || tt.err.RetryAfter() != tt.retry || tt.err.Error() == "" {
				t.Errorf("%s = %d %q retry %s detail %q, want %d %q retry %s and a detail",
					tt.name, tt.err.ProblemStatus(), tt.err.ProblemCode(), tt.err.RetryAfter(), tt.err.Error(), tt.status, tt.code, tt.retry)
			}
		})
	}
}

func TestProblemFields(t *testing.T) {
	err := shared.Invalid(
		shared.FieldError{Field: "email", Code: shared.FieldInvalidFormat, Message: "not an email address"},
		shared.FieldError{Field: "password", Code: shared.FieldWeakPassword, Message: "too weak"},
	)

	fields := err.ProblemFields()

	if len(fields) != 2 {
		t.Fatalf("ProblemFields() = %v, want 2 fields", fields)
	}
	type field interface {
		error
		ProblemField() string
		ProblemCode() string
	}
	var f field
	if !errors.As(fields[1], &f) || f.ProblemField() != "password" || f.ProblemCode() != "weak_password" || f.Error() != "too weak" {
		t.Errorf("second field = %v, want password weak_password \"too weak\"", fields[1])
	}
}

func TestIsMatchesKindAndCode(t *testing.T) {
	taken := shared.NewError(shared.KindConflict, "identity.email_taken", "taken")
	wrapped := fmt.Errorf("register: %w", shared.NewError(shared.KindConflict, "identity.email_taken", "another detail"))

	if !errors.Is(wrapped, taken) {
		t.Errorf("errors.Is(wrapped identity.email_taken, identity.email_taken) = false, want true: wrapped = %v, want %+v", wrapped, taken)
	}
	if errors.Is(wrapped, shared.NewError(shared.KindForbidden, "identity.email_taken", "")) {
		t.Errorf("errors.Is matched another kind: wrapped = %v", wrapped)
	}
	if errors.Is(wrapped, shared.NewError(shared.KindConflict, "identity.other", "")) {
		t.Errorf("errors.Is matched another code: wrapped = %v", wrapped)
	}
}

// FieldCodes is the whole closed set: it lists every Field* constant of the
// package's source, so a code declared but left out of it fails here, not
// silently past the contract test in bootstrap.
func TestFieldCodesListEveryFieldConstant(t *testing.T) {
	files, err := filepath.Glob("*.go")
	if err != nil {
		t.Fatal(err)
	}
	var declared []string
	for _, name := range files {
		if strings.HasSuffix(name, "_test.go") {
			continue
		}
		f, err := parser.ParseFile(token.NewFileSet(), name, nil, 0)
		if err != nil {
			t.Fatal(err)
		}
		for _, decl := range f.Decls {
			if gen, ok := decl.(*ast.GenDecl); ok && gen.Tok == token.CONST {
				for _, spec := range gen.Specs {
					declared = append(declared, fieldCodes(spec.(*ast.ValueSpec))...)
				}
			}
		}
	}
	slices.Sort(declared)
	listed := slices.Sorted(slices.Values(shared.FieldCodes()))
	if len(declared) == 0 || !slices.Equal(listed, declared) {
		t.Errorf("FieldCodes() = %q, want the Field* constants %q", listed, declared)
	}
}

// fieldCodes returns the values of the Field* string constants of spec.
func fieldCodes(spec *ast.ValueSpec) []string {
	var codes []string
	for i, name := range spec.Names {
		if !strings.HasPrefix(name.Name, "Field") || i >= len(spec.Values) {
			continue
		}
		if lit, ok := spec.Values[i].(*ast.BasicLit); ok && lit.Kind == token.STRING {
			if code, err := strconv.Unquote(lit.Value); err == nil {
				codes = append(codes, code)
			}
		}
	}
	return codes
}
