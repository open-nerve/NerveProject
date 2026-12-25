package domain

import (
	"errors"
	"strings"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

func TestDescriptionInput(t *testing.T) {
	n, err := CheckNewIssue(NewIssue{Name: "work"})
	if err != nil || n.DescriptionHTML == nil || *n.DescriptionHTML != "<p></p>" {
		t.Fatalf("default description = %v, %v", n.DescriptionHTML, err)
	}
	for _, text := range []string{"", strings.Repeat("界", 500000), strings.Repeat("界", 500001)} {
		_, createErr := CheckNewIssue(NewIssue{Name: "work", DescriptionHTML: &text})
		_, patchErr := CheckIssuePatch(IssuePatch{DescriptionHTML: &text})
		for _, err := range []error{createErr, patchErr} {
			if len([]rune(text)) <= 500000 {
				if err != nil {
					t.Fatalf("accepted length rejected: %v", err)
				}
				continue
			}
			var p *shared.Error
			if !errors.As(err, &p) || p.ProblemStatus() != 422 || len(p.Fields) != 1 || p.Fields[0].Field != "description_html" || p.Fields[0].Code != shared.FieldTooLong {
				t.Fatalf("length error: %v", err)
			}
		}
	}
	_, err = CheckIssuePatch(IssuePatch{Name: ptr(""), DescriptionHTML: ptr(strings.Repeat("x", 500001))})
	var p *shared.Error
	if !errors.As(err, &p) || len(p.Fields) != 2 {
		t.Fatalf("must aggregate name and description: %v", err)
	}
}
