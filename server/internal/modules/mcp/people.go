package mcp

import (
	"context"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/app"
)

type (
	ProjectSettings = app.ProjectSettings
	ProjectTerm     = app.ProjectTerm
	PersonMember    = app.PersonMember
	PersonProfile   = app.PersonProfile
	PeoplePort      = app.PeoplePort
)

func (Contracts) People(ctx context.Context, q Query, p PeoplePort) (Answer, error) {
	return app.People(ctx, q, p)
}
