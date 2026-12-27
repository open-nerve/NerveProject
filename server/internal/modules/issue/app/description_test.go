package app_test

import (
	"errors"
	"strings"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
)

func TestDescriptionWriteIsAtomic(t *testing.T) {
	create, w := newCreate()
	html := "<p>Saved description</p>"
	got, err := create.Execute(as(alice), web, domain.NewIssue{Name: "Description", DescriptionHTML: &html})
	if err != nil {
		t.Fatal(err)
	}
	if got.DescriptionHTML != html || w.issues.issue.DescriptionHTML != html {
		t.Fatalf("saved description = %q; want %q", got.DescriptionHTML, html)
	}
}

// A description is changed when its cleaned HTML is, by its formatting alone
// too: the change is the caller's, with its activity and its version.
func TestDescriptionFormattingAloneIsAChange(t *testing.T) {
	update, w, id := newUpdate()
	w.issues.issue.DescriptionHTML = "<p>Same</p>"
	html := "<p><strong>Same</strong></p>"
	got, err := update.Execute(as(alice), id, domain.IssuePatch{DescriptionHTML: &html})
	if err != nil {
		t.Fatal(err)
	}
	if got.DescriptionHTML != html || w.issues.changed == nil || w.issues.changed.By != alice || len(w.issues.activities) != 1 || len(w.issues.versions) != 1 {
		t.Fatalf("description %q, fields %+v, %d activities, %d versions; want the change recorded", got.DescriptionHTML, w.issues.changed, len(w.issues.activities), len(w.issues.versions))
	}
}

func TestDescriptionCreateHasDefaultAndWriterVersion(t *testing.T) {
	for _, explicit := range []bool{false, true} {
		create, w := newCreate()
		in := domain.NewIssue{Name: "Default"}
		html := "<p>Saved</p>"
		if explicit {
			in.DescriptionHTML = &html
		} else {
			html = "<p></p>"
		}
		got, err := create.Execute(as(alice), web, in)
		if err != nil {
			t.Fatal(err)
		}
		if len(w.issues.versions) != 1 {
			t.Fatalf("no initial version: len(w.issues.versions) = %d, want 1", len(w.issues.versions))
		}
		v := w.issues.versions[0]
		if v.HTML != html || got.DescriptionHTML != html || v.OwnedByID != alice || v.CreatedByID != alice || v.UpdatedByID != alice || !v.LastSavedAt.Equal(clockNow) {
			t.Fatal(v, got)
		}
	}
}

func TestDescriptionAbsentAndOrdinaryNoopAvoidMentionDirectory(t *testing.T) {
	for _, withDescription := range []bool{false, true} {
		update, w, id := newUpdate()
		w.issues.issue.DescriptionHTML = "<p>Same</p>"
		p := domain.IssuePatch{}
		if withDescription {
			p.DescriptionHTML = name("<p>Same</p>")
		}
		if _, err := update.Execute(as(alice), id, p); err != nil {
			t.Fatal(err)
		}
		for _, call := range w.log.calls {
			if strings.HasPrefix(call, "MentionMembers") || strings.HasPrefix(call, "MentionIDs") || call == "Now" {
				t.Fatal("no-op read description dependencies", w.log.calls)
			}
		}
	}
}

func TestDescriptionVersionErrorPropagates(t *testing.T) {
	create, w := newCreate()
	w.log.fail = "InsertDescriptionVersion"
	if _, err := create.Execute(as(alice), web, domain.NewIssue{Name: "Fail"}); !errors.Is(err, errDisk) {
		t.Fatal(err)
	}
	update, w, id := newUpdate()
	w.log.fail = "InsertDescriptionVersion"
	if _, err := update.Execute(as(alice), id, domain.IssuePatch{DescriptionHTML: name("<p>Changed</p>")}); !errors.Is(err, errDisk) {
		t.Fatal(err)
	}
}
