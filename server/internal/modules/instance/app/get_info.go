package app

import "github.com/open-nerve/NerveProject/server/internal/modules/instance/domain"

// GetInfo tells API clients what this instance runs and how it is set up.
type GetInfo struct {
	source         InfoSource
	settings       domain.Settings
	sourceTemplate string
}

// NewGetInfo returns the use case, reading the build from source;
// sourceTemplate is instance.source_url, the template of the source address
// (M8 P7c spec §2.7).
func NewGetInfo(source InfoSource, settings domain.Settings, sourceTemplate string) *GetInfo {
	return &GetInfo{source: source, settings: settings, sourceTemplate: sourceTemplate}
}

// Execute describes the instance.
func (uc *GetInfo) Execute() domain.Info {
	build := uc.source.Build()
	return domain.Info{
		Product:    domain.Product,
		Version:    build.Version,
		Commit:     build.Commit,
		SourceURL:  domain.SourceURL(uc.sourceTemplate, build.Commit),
		APIVersion: domain.APIVersion,
		Settings:   uc.settings,
	}
}
