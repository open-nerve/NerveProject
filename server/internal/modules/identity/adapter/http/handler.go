// Package httpadapter serves the identity module's API: it implements the
// strict server that oapi-codegen generates from api/modules/identity.yaml
// into the gen package, translates between the generated types and the use
// cases, and applies the module's own rate limits and the refresh deadline.
package httpadapter

import (
	"context"
	"log/slog"
	"net/netip"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity/adapter/http/gen"
	"github.com/open-nerve/NerveProject/server/internal/modules/identity/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/identity/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver"
)

// RegisterUseCase is app.Register.
type RegisterUseCase interface {
	Execute(ctx context.Context, in app.RegisterInput) (app.Tokens, error)
}

// LoginUseCase is app.Login.
type LoginUseCase interface {
	Execute(ctx context.Context, in app.LoginInput) (app.Tokens, error)
}

// RefreshUseCase is app.Refresh.
type RefreshUseCase interface {
	Execute(ctx context.Context, token string, ip netip.Addr) (app.Tokens, error)
}

// LogoutUseCase is app.Logout.
type LogoutUseCase interface {
	Execute(ctx context.Context, token string) error
}

// GetMeUseCase is app.GetMe.
type GetMeUseCase interface {
	Execute(ctx context.Context) (domain.User, error)
}

// UpdateMeUseCase is app.UpdateMe.
type UpdateMeUseCase interface {
	Execute(ctx context.Context, p domain.UserPatch) (domain.User, error)
}

// ChangePasswordUseCase is app.ChangePassword.
type ChangePasswordUseCase interface {
	Execute(ctx context.Context, in app.ChangePasswordInput) error
}

// DeactivateUseCase is app.Deactivate.
type DeactivateUseCase interface {
	Execute(ctx context.Context) error
}

// GetProfileUseCase is app.GetProfile.
type GetProfileUseCase interface {
	Execute(ctx context.Context) (domain.Profile, error)
}

// UpdateProfileUseCase is app.UpdateProfile.
type UpdateProfileUseCase interface {
	Execute(ctx context.Context, p domain.ProfilePatch) (domain.Profile, error)
}

// ListAPITokensUseCase is app.ListAPITokens.
type ListAPITokensUseCase interface {
	Execute(ctx context.Context, limit *int, cursor *string) (app.APITokenPage, error)
}

// CreateAPITokenUseCase is app.CreateAPIToken.
type CreateAPITokenUseCase interface {
	Execute(ctx context.Context, spec domain.APITokenSpec) (app.CreatedAPIToken, error)
}

// RevokeAPITokenUseCase is app.RevokeAPIToken.
type RevokeAPITokenUseCase interface {
	Execute(ctx context.Context, id uuid.UUID) error
}

// UseCases are the use cases behind the module's operations.
type UseCases struct {
	Register       RegisterUseCase
	Login          LoginUseCase
	Refresh        RefreshUseCase
	Logout         LogoutUseCase
	GetMe          GetMeUseCase
	UpdateMe       UpdateMeUseCase
	ChangePassword ChangePasswordUseCase
	Deactivate     DeactivateUseCase
	GetProfile     GetProfileUseCase
	UpdateProfile  UpdateProfileUseCase
	ListAPITokens  ListAPITokensUseCase
	CreateAPIToken CreateAPITokenUseCase
	RevokeAPIToken RevokeAPITokenUseCase
}

// Settings are what the handler applies around the use cases.
type Settings struct {
	Connections ConnectionManager
	Issuer      string
	Limits      Limits
	// RefreshDeadline bounds refresh and logout (auth.refresh_deadline): it
	// is part of the rotation protocol, shorter than the web client's
	// timeout (M2 design 3.5).
	RefreshDeadline time.Duration
	Logger          *slog.Logger
}

// PublicOperations are the module's routes that need no token (M2 design
// 3.6), as the generated code registers them.
func PublicOperations() []string {
	return []string{
		"POST /api/v0/auth/register",
		"POST /api/v0/auth/login",
		"POST /api/v0/auth/refresh",
		"POST /api/v0/auth/logout",
	}
}

// Register mounts the module's routes on router behind api's per-route
// middlewares; api.Errors answers binding, decoding and handler errors.
func Register(router *httpserver.Router, api *httpserver.API, uc UseCases, s Settings) {
	strict := gen.NewStrictHandlerWithOptions(handler{uc: uc, s: s}, nil, gen.StrictHTTPServerOptions{
		RequestErrorHandlerFunc:  api.Errors.BodyError,
		ResponseErrorHandlerFunc: api.Errors.Write,
	})
	var middlewares []gen.MiddlewareFunc
	for _, m := range api.Middlewares(gen.BodyShapes()) {
		middlewares = append(middlewares, m)
	}
	middlewares = append(middlewares, (handler{uc: uc, s: s}).browser)
	gen.HandlerWithOptions(strict, gen.StdHTTPServerOptions{
		BaseRouter:       api.Operations(router, gen.ParamShapes()),
		Middlewares:      middlewares,
		ErrorHandlerFunc: api.Errors.BadRequest,
	})
}

// handler implements gen.StrictServerInterface.
type handler struct {
	uc UseCases
	s  Settings
}
