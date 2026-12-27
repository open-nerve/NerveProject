package domain

import (
	"fmt"
	"slices"
	"strings"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// DateFilter is a condition on a date: with None, that it is missing; else
// that it is there and not before From nor after To, a nil bound open. No
// date is in a range that ends before it starts, which only everyDateFilter
// makes.
type DateFilter struct {
	None     bool
	From, To *shared.Date
}

// ParseListDateFilter reads one day, closed or open-ended range, or none.
// It is the shared lexical parser for query and display-settings filters;
// callers map errors to their parameter or preference field paths.
func ParseListDateFilter(value string) (DateFilter, error) {
	if value == "none" {
		return DateFilter{None: true}, nil
	}
	from, to, ranged := strings.Cut(value, "..")
	if !ranged {
		day, err := shared.ParseDate(value)
		if err != nil {
			return DateFilter{}, err
		}
		return DateFilter{From: &day, To: &day}, nil
	}
	if from == "" && to == "" {
		return DateFilter{}, fmt.Errorf("a date range must have an endpoint")
	}
	var filter DateFilter
	if from != "" {
		day, err := shared.ParseDate(from)
		if err != nil {
			return DateFilter{}, err
		}
		filter.From = &day
	}
	if to != "" {
		day, err := shared.ParseDate(to)
		if err != nil {
			return DateFilter{}, err
		}
		filter.To = &day
	}
	if filter.From != nil && filter.To != nil && filter.From.Compare(*filter.To) > 0 {
		return DateFilter{}, fmt.Errorf("a date range must not end before it starts")
	}
	return filter, nil
}

// parseDateConditions reads the conditions a query gives on the date field as
// the one they make together, and refuses each wrong one at its place.
func parseDateConditions(field string, values []string) (*DateFilter, []shared.FieldError) {
	// Report the first none even if an earlier condition has bad syntax.
	if len(values) > 1 {
		if index := slices.Index(values, "none"); index >= 0 {
			return nil, []shared.FieldError{{Field: fmt.Sprintf("%s[%d]", field, index), Code: shared.FieldNotAllowed, Message: "must not be combined with another date condition"}}
		}
	}
	conditions := make([]DateFilter, 0, len(values))
	var wrong []shared.FieldError
	for i, value := range values {
		condition, err := ParseListDateFilter(value)
		if err != nil {
			wrong = append(wrong, UnreadableDate(fmt.Sprintf("%s[%d]", field, i)))
		} else {
			conditions = append(conditions, condition)
		}
	}
	return everyDateFilter(conditions), wrong
}

// UnreadableDate refuses the condition on a date at place, which
// ParseListDateFilter cannot read: the same in a list's query, a search's and
// a page's saved filters.
func UnreadableDate(place string) shared.FieldError {
	return shared.FieldError{Field: place, Code: shared.FieldInvalidFormat, Message: "must be a date, date range, or none"}
}

// everyDateFilter is the one condition that holds when each of filters does,
// nil when filters is empty: from the latest start to the earliest end. So a
// read compares each work item once, however many conditions a request
// gives. A filter with None is given alone: the callers have checked it.
func everyDateFilter(filters []DateFilter) *DateFilter {
	if len(filters) == 0 {
		return nil
	}
	every := filters[0]
	for _, f := range filters[1:] {
		if every.From == nil || f.From != nil && f.From.Compare(*every.From) > 0 {
			every.From = f.From
		}
		if every.To == nil || f.To != nil && f.To.Compare(*every.To) < 0 {
			every.To = f.To
		}
	}
	return &every
}
