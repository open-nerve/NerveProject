package domain

import (
	"fmt"
	"math"
	"strings"
	"unicode/utf8"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// The checks of the fields that cycles and modules both have.

// maxName is the length of cycles.name and modules.name, in characters.
const maxName = 255

// CleanName is name without its surrounding white space, or the problem of
// that: empty, longer than a cycle's or a module's name may be, or with NUL,
// which Postgres cannot store (M6 design 3.1, 3.2).
func CleanName(name string) (string, *shared.FieldError) {
	name = strings.TrimSpace(name)
	switch {
	case name == "":
		return "", &shared.FieldError{Field: "name", Code: shared.FieldTooShort, Message: "must not be empty"}
	case utf8.RuneCountInString(name) > maxName:
		return "", &shared.FieldError{Field: "name", Code: shared.FieldTooLong, Message: fmt.Sprintf("must be at most %d characters", maxName)}
	case strings.ContainsRune(name, 0):
		return "", &shared.FieldError{Field: "name", Code: shared.FieldInvalidFormat, Message: "must not contain a NUL character"}
	}
	return name, nil
}

// checkDescription refuses a description with NUL, which Postgres cannot
// store.
func checkDescription(d string) *shared.FieldError {
	if strings.ContainsRune(d, 0) {
		return &shared.FieldError{Field: "description", Code: shared.FieldInvalidFormat, Message: "must not contain a NUL character"}
	}
	return nil
}

// checkSortOrder refuses a sort order given that is no finite number; nil
// for one not given.
func checkSortOrder(s *float64) *shared.FieldError {
	if s != nil && (math.IsNaN(*s) || math.IsInf(*s, 0)) {
		return &shared.FieldError{Field: "sort_order", Code: shared.FieldInvalidFormat, Message: "must be a finite number"}
	}
	return nil
}

// firstSortOrder is the sort order of a project's first cycle, and
// sortOrderStep how far before the lowest a new cycle goes (Plane
// cycle.py:88-95).
const (
	firstSortOrder = 65535
	sortOrderStep  = 10000
)

// NextSortOrder is the sort order of a new cycle: before lowest, the lowest
// of the project's undeleted cycles, archived ones too, or firstSortOrder
// when it has none.
func NextSortOrder(lowest *float64) float64 {
	if lowest == nil {
		return firstSortOrder
	}
	return *lowest - sortOrderStep
}

// invalid is the 422 of the problems found, in order, or nil when there is
// none.
func invalid(found ...*shared.FieldError) error {
	var fields []shared.FieldError
	for _, f := range found {
		if f != nil {
			fields = append(fields, *f)
		}
	}
	if len(fields) > 0 {
		return shared.Invalid(fields...)
	}
	return nil
}
