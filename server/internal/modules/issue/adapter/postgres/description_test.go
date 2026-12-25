package postgresadapter_test

import (
	"context"
	"reflect"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
)

// The description an update writes, its HTML and its text, comes with every
// read of the work item: on its own, among others and as a sub-item.
func TestReadsCarryTheDescription(t *testing.T) {
	s, pool := newStore(t)
	ctx := context.Background()
	alice := newAccount(t, pool, "alice@corp.com")
	p := newProject(t, pool, newWorkspace(t, pool, "acme"), "WEB")
	parent, id := uuid.NewV7(), uuid.NewV7()
	newIssue(t, pool, p, parent, 1, alice)
	newIssue(t, pool, p, id, 2, alice)
	html, text := "<p>新的描述</p>", "新的描述"
	if err := s.UpdateIssue(ctx, app.IssueFields{ID: id, Name: "Described", StateID: p.state, Priority: domain.PriorityNone, ParentID: &parent,
		DescriptionHTML: html, DescriptionStripped: &text, By: alice, At: now}); err != nil {
		t.Fatal(err)
	}
	one, found, err := s.GetIssue(ctx, id)
	if err != nil || !found || one.DescriptionHTML != html || !reflect.DeepEqual(one.DescriptionStripped, &text) {
		t.Fatalf("GetIssue() = %+v, %v, %v; want its description", one, found, err)
	}
	if many, err := s.GetIssues(ctx, []uuid.UUID{id}); err != nil || !reflect.DeepEqual(many, []domain.Issue{one}) {
		t.Errorf("GetIssues() = %+v, %v; want %+v", many, err, one)
	}
	if subs, err := s.SubIssues(ctx, parent, nil); err != nil || !reflect.DeepEqual(subs, []domain.Issue{one}) {
		t.Errorf("SubIssues() = %+v, %v; want %+v", subs, err, one)
	}
}
