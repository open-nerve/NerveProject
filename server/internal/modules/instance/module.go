// Package instance is the pilot module and the template for every module
// (M0 design 3.2): GET /api/v0/instance tells API clients what this nerve
// instance runs and how it is set up, GET /api/v0/timezones lists the time
// zones to choose from (M2 design 5.3), and GET /api/v0/openapi.json answers
// the OpenAPI document of the API (M8 P3b spec §2.7).
package instance

import (
	"errors"

	"github.com/open-nerve/NerveProject/server/internal/modules/instance/adapter/buildinfo"
	httpadapter "github.com/open-nerve/NerveProject/server/internal/modules/instance/adapter/http"
	"github.com/open-nerve/NerveProject/server/internal/modules/instance/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/instance/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver"
)

// Deps are what bootstrap gives the module: the settings the instance
// reports, from the configuration, the clock, and the API's OpenAPI
// document, the bytes platform/apidoc embeds: the module knows only that
// there is such a document, not where it is kept (M8 P3b spec R6).
type Deps struct {
	SignupEnabled            bool   // auth.signup_enabled
	WorkspaceCreationEnabled bool   // workspace.creation_enabled
	FileSizeLimit            int64  // files.size_limit, in bytes
	SourceURL                string // instance.source_url, the template of the source address (M8 P7c spec §2.7)
	Clock                    app.Clock
	APIDocument              []byte
}

// Module is the wired instance module.
type Module struct {
	uc httpadapter.UseCases
}

// New wires the module: GetInfo reads the build of the running binary, and
// the time zones are loaded here, once, so a zone that does not load stops
// startup; so does a build without the API document.
func New(d Deps) (*Module, error) {
	if len(d.APIDocument) == 0 {
		return nil, errors.New("instance: no API document: GET /api/v0/openapi.json would have nothing to answer")
	}
	zones, err := domain.LoadTimezones()
	if err != nil {
		return nil, err
	}
	settings := domain.Settings{
		SignupEnabled:            d.SignupEnabled,
		WorkspaceCreationEnabled: d.WorkspaceCreationEnabled,
		FileSizeLimit:            d.FileSizeLimit,
	}
	return &Module{uc: httpadapter.UseCases{
		GetInfo:        app.NewGetInfo(buildinfo.Source{}, settings, d.SourceURL),
		ListTimezones:  app.NewListTimezones(zones, d.Clock),
		GetAPIDocument: app.NewGetAPIDocument(d.APIDocument),
	}}, nil
}

// PublicOperations are the module's routes that need no token.
func (m *Module) PublicOperations() []string {
	return httpadapter.PublicOperations()
}

// Register mounts the module's API on router, the root router from
// httpserver.NewRouter, behind api's per-route middlewares.
func (m *Module) Register(router *httpserver.Router, api *httpserver.API) {
	httpadapter.Register(router, api, m.uc)
}
