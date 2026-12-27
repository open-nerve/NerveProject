package bootstrap

import (
	"context"
	"errors"
	"reflect"
	"slices"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/navigation"
	"github.com/open-nerve/NerveProject/server/internal/modules/project"
)

// askedProjects is project's Projects, every question of it answered by one
// function, which is told which it is: find, lock or share.
type askedProjects func(ctx context.Context, what string, ids []uuid.UUID) (map[uuid.UUID]project.ProjectFacts, error)

func (a askedProjects) one(ctx context.Context, what string, id uuid.UUID) (project.ProjectFacts, bool, error) {
	answered, err := a(ctx, what, []uuid.UUID{id})
	p, found := answered[id]
	return p, found, err
}

func (a askedProjects) FindProject(ctx context.Context, id uuid.UUID) (project.ProjectFacts, bool, error) {
	return a.one(ctx, "find", id)
}

func (a askedProjects) FindProjects(ctx context.Context, ids []uuid.UUID) (map[uuid.UUID]project.ProjectFacts, error) {
	return a(ctx, "find", ids)
}

func (a askedProjects) LockProject(ctx context.Context, id uuid.UUID) (project.ProjectFacts, bool, error) {
	return a.one(ctx, "lock", id)
}

func (a askedProjects) LockProjects(ctx context.Context, ids []uuid.UUID) (map[uuid.UUID]project.ProjectFacts, error) {
	return a(ctx, "lock", ids)
}

func (a askedProjects) ShareProject(ctx context.Context, id uuid.UUID) (project.ProjectFacts, bool, error) {
	return a.one(ctx, "share", id)
}

func (a askedProjects) ShareProjects(ctx context.Context, ids []uuid.UUID) (map[uuid.UUID]project.ProjectFacts, error) {
	return a(ctx, "share", ids)
}

// navigation's Projects are project's: its facts, read and shared, converted;
// found and the error as they came, in the context it asked in.
func TestNavigationProjectsConvertProjectsAnswers(t *testing.T) {
	t.Parallel()
	web, acme := uuid.NewV7(), uuid.NewV7()
	var asked []string
	var failure error
	ctx := context.WithValue(context.Background(), web, "the transaction")
	p := projectsAs[navigation.ProjectFacts]{projects: askedProjects(func(got context.Context, what string, _ []uuid.UUID) (map[uuid.UUID]project.ProjectFacts, error) {
		if got != ctx {
			t.Error("asked in another context")
		}
		asked = append(asked, what)
		return map[uuid.UUID]project.ProjectFacts{web: {ID: web, WorkspaceID: acme, IssueViewsView: true}}, failure
	}), facts: navigationProjectFacts}
	want := navigation.ProjectFacts{WorkspaceID: acme, IssueViewsView: true}
	if f, found, err := p.Facts(ctx, web); err != nil || !found || f != want {
		t.Errorf("Facts() = %+v, %v, %v; want %+v", f, found, err, want)
	}
	if f, found, err := p.Share(ctx, web); err != nil || !found || f != want {
		t.Errorf("Share() = %+v, %v, %v; want %+v", f, found, err, want)
	}
	if _, found, err := p.Facts(ctx, acme); err != nil || found {
		t.Errorf("Facts() of another project: found %v, %v", found, err)
	}
	failure = errors.New("connection reset")
	if _, _, err := p.Share(ctx, web); !errors.Is(err, failure) {
		t.Errorf("Share() = %v, want %v", err, failure)
	}
	if want := []string{"find", "share", "find", "share"}; !slices.Equal(asked, want) {
		t.Errorf("project was asked %q, want %q", asked, want)
	}
}

// Every fact a module asks of a project is given to it: from a project whose
// every fact is set, none of the module's own value is left unset. The values
// are fewer facts than project's, so the compiler, which holds a conversion of
// a whole type to both types' fields, does not see one that is left out here.
func TestEachModuleIsGivenEveryFactItAsksFor(t *testing.T) {
	t.Parallel()
	facts := nonZero(t, reflect.TypeFor[project.ProjectFacts]()).Interface().(project.ProjectFacts)
	asset, _, err := newIssueProjects(project.Provided{Projects: askedProjects(func(_ context.Context, _ string, ids []uuid.UUID) (map[uuid.UUID]project.ProjectFacts, error) {
		return map[uuid.UUID]project.ProjectFacts{ids[0]: facts}, nil
	})}).AssetProject(t.Context(), facts.ID)
	if err != nil {
		t.Fatal(err)
	}
	for _, given := range []any{issueProjectFacts(facts), planningProjectFacts(facts), navigationProjectFacts(facts), asset} {
		v := reflect.ValueOf(given)
		for i := range v.NumField() {
			if v.Field(i).IsZero() {
				t.Errorf("%s.%s is not set from the project's facts", v.Type(), v.Type().Field(i).Name)
			}
		}
	}
}
