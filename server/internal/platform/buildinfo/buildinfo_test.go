package buildinfo

import (
	"runtime/debug"
	"testing"
)

func TestFromSettings(t *testing.T) {
	const injected = "0123456789abcdef0123456789abcdef01234567"
	tests := []struct {
		name            string
		version, commit string // what the build was given with -X
		settings        []debug.BuildSetting
		want            Info
	}{
		{
			name:     "no vcs settings keeps unknown defaults",
			version:  "1.2.3",
			settings: nil,
			want:     Info{Version: "1.2.3", Commit: "unknown", CommitTime: "unknown"},
		},
		{
			name:    "vcs settings are applied and other settings ignored",
			version: "1.2.3",
			settings: []debug.BuildSetting{
				{Key: "GOOS", Value: "linux"},
				{Key: "vcs.revision", Value: "abc123"},
				{Key: "vcs.time", Value: "2026-09-22T10:00:00Z"},
				{Key: "vcs.modified", Value: "true"},
			},
			want: Info{Version: "1.2.3", Commit: "abc123", CommitTime: "2026-09-22T10:00:00Z", Modified: true},
		},
		{
			name:     "clean working tree is not modified",
			version:  "1.2.3",
			settings: []debug.BuildSetting{{Key: "vcs.modified", Value: "false"}},
			want:     Info{Version: "1.2.3", Commit: "unknown", CommitTime: "unknown"},
		},
		// M8 P7a spec §2.3, R7: the version only as given, the commit as given with the VCS stamp as the fallback.
		{
			name:     "a build given no version reports it unknown",
			settings: []debug.BuildSetting{{Key: "vcs.revision", Value: "abc123"}},
			want:     Info{Version: "unknown", Commit: "abc123", CommitTime: "unknown"},
		},
		{
			name:    "the injected commit wins over the VCS stamp",
			version: "1.2.3",
			commit:  injected,
			settings: []debug.BuildSetting{
				{Key: "vcs.revision", Value: "abc123"},
				{Key: "vcs.time", Value: "2026-09-22T10:00:00Z"},
			},
			want: Info{Version: "1.2.3", Commit: injected, CommitTime: "2026-09-22T10:00:00Z"},
		},
		{
			name:     "an empty injected commit falls back to the VCS stamp",
			version:  "1.2.3",
			settings: []debug.BuildSetting{{Key: "vcs.revision", Value: "abc123"}},
			want:     Info{Version: "1.2.3", Commit: "abc123", CommitTime: "unknown"},
		},
		{
			name:     "neither an injected commit nor a VCS stamp reports it unknown",
			version:  "1.2.3",
			settings: []debug.BuildSetting{{Key: "GOOS", Value: "linux"}},
			want:     Info{Version: "1.2.3", Commit: "unknown", CommitTime: "unknown"},
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := fromSettings(tt.version, tt.commit, tt.settings); got != tt.want {
				t.Errorf("fromSettings(%q, %q, …) = %+v, want %+v", tt.version, tt.commit, got, tt.want)
			}
		})
	}
}

// A test binary is built without the Makefile's -X flags: buildinfo has no default version of its own (the Makefile's
// VERSION is the only one), so it reports unknown (M8 P7a spec §2.3, R7).
func TestGetReportsUnknownVersionWithoutInjection(t *testing.T) {
	if got := Get().Version; got != "unknown" {
		t.Errorf("Get().Version = %q, want %q", got, "unknown")
	}
}
