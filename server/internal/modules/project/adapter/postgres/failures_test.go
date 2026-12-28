package postgresadapter_test

import (
	"context"
	"testing"
	"uuid"

	postgresadapter "github.com/open-nerve/NerveProject/server/internal/modules/project/adapter/postgres"
	"github.com/open-nerve/NerveProject/server/internal/modules/project/app"
)

// seedLabel stores a label of project, under parent, made by by at now, and
// returns its id.
func seedLabel(t *testing.T, s *postgresadapter.Store, workspace, project uuid.UUID, parent *uuid.UUID, name string, by uuid.UUID) uuid.UUID {
	t.Helper()
	id := uuid.NewV7()
	if _, err := s.CreateLabel(context.Background(), app.LabelRow{ID: id, WorkspaceID: workspace, ProjectID: project, ParentID: parent,
		Name: name, SortOrder: 1, CreatedBy: by, Now: now}); err != nil {
		t.Fatal(err)
	}
	return id
}

// Only the two unique keys of a name and an identifier are a 409: another
// unique key (a duplicate id) and a CHECK the domain should have kept (a
// lower-case identifier) are each an internal error, never a domain error.
func TestCreateProjectBreakingAnotherConstraintIsInternal(t *testing.T) {
	s, pool := newStore(t)
	alice := newAccount(t, pool, "alice@corp.com")
	acme := newWorkspace(t, pool, "acme")
	web := newProject(t, s, acme, "Web", "WEB", alice)
	for _, tt := range []struct {
		name       string
		id         uuid.UUID
		identifier string
		constraint string
	}{
		{"a duplicate id", web, "OPS", "projects_pkey"},
		{"a lower-case identifier", uuid.NewV7(), "ops", "projects_identifier_check"},
	} {
		t.Run(tt.name, func(t *testing.T) {
			err := s.CreateProject(context.Background(), app.ProjectRow{ID: tt.id, WorkspaceID: acme, Name: "Ops", Identifier: tt.identifier,
				Timezone: "UTC", CreatedBy: alice, Now: now})
			if !internalViolation(err, tt.constraint) {
				t.Errorf("CreateProject() = %v; want the violation of %s, not a domain error", err, tt.constraint)
			}
		})
	}
}
