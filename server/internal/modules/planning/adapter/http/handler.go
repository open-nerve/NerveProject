// Package httpadapter serves the planning module's API: it implements the
// strict server that oapi-codegen generates from api/modules/planning.yaml
// into the gen package, and translates between the generated types and the
// use cases.
package httpadapter

import (
	"context"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/planning/adapter/http/gen"
	"github.com/open-nerve/NerveProject/server/internal/modules/planning/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver"
)

// CreateCycleUseCase is app.CreateCycle.
type CreateCycleUseCase interface {
	Execute(ctx context.Context, projectID uuid.UUID, in domain.NewCycle) (domain.ReadCycle, error)
}

// ListCyclesUseCase is app.ListCycles.
type ListCyclesUseCase interface {
	Execute(ctx context.Context, projectID uuid.UUID, archived bool) ([]domain.CycleListItem, error)
}

// GetCycleUseCase is app.GetCycle.
type GetCycleUseCase interface {
	Execute(ctx context.Context, id uuid.UUID) (domain.ReadCycle, error)
}

// UpdateCycleUseCase is app.UpdateCycle.
type UpdateCycleUseCase interface {
	Execute(ctx context.Context, id uuid.UUID, p domain.CyclePatch) (domain.ReadCycle, error)
}

// ArchiveCycleUseCase is app.ArchiveCycle, which archives or unarchives.
type ArchiveCycleUseCase interface {
	Execute(ctx context.Context, id uuid.UUID) (domain.ReadCycle, error)
}

// DeleteCycleUseCase is app.DeleteCycle.
type DeleteCycleUseCase interface {
	Execute(ctx context.Context, id uuid.UUID) error
}

// CreateModuleUseCase is app.CreateModule.
type CreateModuleUseCase interface {
	Execute(ctx context.Context, projectID uuid.UUID, in domain.NewModule) (domain.Module, error)
}

// ListModulesUseCase is app.ListModules.
type ListModulesUseCase interface {
	Execute(ctx context.Context, projectID uuid.UUID, archived bool) ([]domain.ModuleListItem, error)
}

// GetModuleUseCase is app.GetModule.
type GetModuleUseCase interface {
	Execute(ctx context.Context, id uuid.UUID) (domain.Module, error)
}

// UpdateModuleUseCase is app.UpdateModule.
type UpdateModuleUseCase interface {
	Execute(ctx context.Context, id uuid.UUID, p domain.ModulePatch) (domain.Module, error)
}

// ArchiveModuleUseCase is app.ArchiveModule, which archives or unarchives.
type ArchiveModuleUseCase interface {
	Execute(ctx context.Context, id uuid.UUID) (domain.Module, error)
}

// DeleteModuleUseCase is app.DeleteModule.
type DeleteModuleUseCase interface {
	Execute(ctx context.Context, id uuid.UUID) error
}

// CreateModuleLinkUseCase is app.CreateModuleLink.
type CreateModuleLinkUseCase interface {
	Execute(ctx context.Context, moduleID uuid.UUID, in domain.NewModuleLink) (domain.ModuleLink, error)
}

// UpdateModuleLinkUseCase is app.UpdateModuleLink.
type UpdateModuleLinkUseCase interface {
	Execute(ctx context.Context, id uuid.UUID, p domain.ModuleLinkPatch) (domain.ModuleLink, error)
}

// DeleteModuleLinkUseCase is app.DeleteModuleLink.
type DeleteModuleLinkUseCase interface {
	Execute(ctx context.Context, id uuid.UUID) error
}

// ListModuleLinksUseCase is app.ListModuleLinks.
type ListModuleLinksUseCase interface {
	Execute(ctx context.Context, moduleID uuid.UUID) ([]domain.ModuleLink, error)
}

// TransferCycleIssuesUseCase is app.TransferCycleIssues.
type TransferCycleIssuesUseCase interface {
	Execute(ctx context.Context, id, target uuid.UUID) (int, error)
}

// GetCycleProgressUseCase is app.GetCycleProgress.
type GetCycleProgressUseCase interface {
	Execute(ctx context.Context, id uuid.UUID) (domain.CycleProgress, error)
}

// GetModuleProgressUseCase is app.GetModuleProgress.
type GetModuleProgressUseCase interface {
	Execute(ctx context.Context, id uuid.UUID) (domain.Progress, error)
}

// GetCyclePreferencesUseCase is app.GetCyclePreferences.
type GetCyclePreferencesUseCase interface {
	Execute(ctx context.Context, cycleID uuid.UUID) (domain.CyclePreferences, error)
}

// UpdateCyclePreferencesUseCase is app.UpdateCyclePreferences.
type UpdateCyclePreferencesUseCase interface {
	Execute(ctx context.Context, cycleID uuid.UUID, p domain.CyclePreferencesPatch) (domain.CyclePreferences, error)
}

// GetModulePreferencesUseCase is app.GetModulePreferences.
type GetModulePreferencesUseCase interface {
	Execute(ctx context.Context, moduleID uuid.UUID) (domain.ModulePreferences, error)
}

// UpdateModulePreferencesUseCase is app.UpdateModulePreferences.
type UpdateModulePreferencesUseCase interface {
	Execute(ctx context.Context, moduleID uuid.UUID, p domain.ModulePreferencesPatch) (domain.ModulePreferences, error)
}

// UseCases are the use cases behind the module's operations.
type UseCases struct {
	ListCycles       ListCyclesUseCase
	CreateCycle      CreateCycleUseCase
	GetCycle         GetCycleUseCase
	UpdateCycle      UpdateCycleUseCase
	ArchiveCycle     ArchiveCycleUseCase
	UnarchiveCycle   ArchiveCycleUseCase
	DeleteCycle      DeleteCycleUseCase
	ListModules      ListModulesUseCase
	CreateModule     CreateModuleUseCase
	GetModule        GetModuleUseCase
	UpdateModule     UpdateModuleUseCase
	ArchiveModule    ArchiveModuleUseCase
	UnarchiveModule  ArchiveModuleUseCase
	DeleteModule     DeleteModuleUseCase
	CreateModuleLink CreateModuleLinkUseCase
	UpdateModuleLink UpdateModuleLinkUseCase
	DeleteModuleLink DeleteModuleLinkUseCase
	ListModuleLinks  ListModuleLinksUseCase
	// The move of a completed cycle's unfinished work items to another.
	TransferCycleIssues TransferCycleIssuesUseCase
	// A cycle's and a module's progress.
	GetCycleProgress  GetCycleProgressUseCase
	GetModuleProgress GetModuleProgressUseCase
	// The caller's own display settings on a cycle's and a module's page.
	GetCyclePreferences     GetCyclePreferencesUseCase
	UpdateCyclePreferences  UpdateCyclePreferencesUseCase
	GetModulePreferences    GetModulePreferencesUseCase
	UpdateModulePreferences UpdateModulePreferencesUseCase
}

// Register mounts the module's routes on router behind api's per-route
// middlewares; api.Errors answers binding, decoding and handler errors.
// Every operation needs a token.
func Register(router *httpserver.Router, api *httpserver.API, uc UseCases) {
	strict := gen.NewStrictHandlerWithOptions(handler{uc: uc}, nil, gen.StrictHTTPServerOptions{
		RequestErrorHandlerFunc:  api.Errors.BodyError,
		ResponseErrorHandlerFunc: api.Errors.Write,
	})
	var middlewares []gen.MiddlewareFunc
	for _, m := range api.Middlewares(gen.BodyShapes()) {
		middlewares = append(middlewares, m)
	}
	gen.HandlerWithOptions(strict, gen.StdHTTPServerOptions{
		BaseRouter:       api.Operations(router, gen.ParamShapes()),
		Middlewares:      middlewares,
		ErrorHandlerFunc: api.Errors.BadRequest,
	})
}

// handler implements gen.StrictServerInterface.
type handler struct {
	uc UseCases
}
