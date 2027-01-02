package mcp

import "github.com/open-nerve/NerveProject/server/internal/modules/mcp/app"

// The composition root connects these ports without importing app.
type (
	IssuePort   = app.IssuePort
	WorkScope   = app.WorkScope
	WorkSummary = app.WorkSummary
	WorkPatch   = app.WorkPatch
	WorkResult  = app.WorkResult
	NoteResult  = app.NoteResult
)

type Authorization = app.Authorization

func (Contracts) IssueKey(origin, slug, raw string) string { return app.IssueKey(origin, slug, raw) }
