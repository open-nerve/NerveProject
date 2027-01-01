package mcp

import "github.com/open-nerve/NerveProject/server/internal/modules/mcp/app"

type PlanChange = app.PlanChange
type DisplayPage = app.DisplayPage

func (Contracts) PlanningStamp(v any) string { return app.PlanningStamp(v) }

type ShortcutChange = app.ShortcutChange
