package app_test

import (
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/modules/instance/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/instance/domain"
)

type fixedSource domain.Build

func (s fixedSource) Build() domain.Build { return domain.Build(s) }

// sourceTemplate is config.yaml's instance.source_url (M8 P7c spec §2.7).
const sourceTemplate = "https://github.com/open-nerve/NerveProject/tree/{commit}"

func TestGetInfoDescribesTheBuildAndTheSettings(t *testing.T) {
	settings := domain.Settings{SignupEnabled: true, FileSizeLimit: 5242880}
	commit := "4f2a9c1e0d3b5a6f7e8d9c0b1a2f3e4d5c6b7a89"
	uc := app.NewGetInfo(fixedSource{Version: "1.2.3", Commit: commit}, settings, sourceTemplate)

	got := uc.Execute()

	want := domain.Info{Product: "Nerve", Version: "1.2.3", Commit: commit,
		SourceURL: "https://github.com/open-nerve/NerveProject/tree/" + commit, APIVersion: "v0", Settings: settings}
	if got != want {
		t.Errorf("Execute() = %+v, want %+v", got, want)
	}
}

// A build whose commit is unknown links the repository's home: the template
// cut back to its first two path segments (M8 P7c spec R2).
func TestGetInfoLinksTheRepositoryWhenTheCommitIsUnknown(t *testing.T) {
	uc := app.NewGetInfo(fixedSource{Version: "unknown", Commit: "unknown"}, domain.Settings{}, sourceTemplate)

	if got := uc.Execute().SourceURL; got != "https://github.com/open-nerve/NerveProject" {
		t.Errorf("Execute().SourceURL = %q, want the repository's home", got)
	}
}
