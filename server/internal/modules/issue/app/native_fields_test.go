package app

import (
	"strings"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

func TestNativePatchPreservesStoredRichText(t *testing.T) {
	old := domain.Issue{DescriptionHTML: "<figure><img src=\"/existing\"></figure>"}
	date, err := shared.ParseDate("2028-02-28")
	if err != nil {
		t.Fatal(err)
	}
	old.TargetDate = &date
	step := NativeStep{Append: new("next\n<a>"), DueShiftDays: new(2)}
	p, err := step.patch(old)
	if err != nil || p.DescriptionHTML == nil || !strings.HasPrefix(*p.DescriptionHTML, old.DescriptionHTML) || strings.Contains(*p.DescriptionHTML, "<a>") || p.TargetDate.String() != "2028-03-01" {
		t.Fatal("lost existing markup, literal text or calendar date")
	}
	id := uuid.NewV7()
	for _, bad := range []NativeStep{
		{AssigneesAdd: []uuid.UUID{id}, AssigneesRemove: []uuid.UUID{id}},
		{LabelsAdd: []uuid.UUID{id}, Labels: []uuid.UUID{id}},
		{Due: "2029-02-29"},
		{Clear: []string{"due"}, Due: "2029-02-21"},
		{Clear: []string{"title"}},
		{DueShiftDays: new(2), Due: "2028-02-20"},
		{Append: new("extra"), Replace: new("overwritten")},
		{Replace: new("without revision")},
		{Labels: []uuid.UUID{}},
	} {
		if _, err := bad.patch(old); err == nil {
			t.Fatal("accepted inconsistent or blind changes")
		}
	}
}
