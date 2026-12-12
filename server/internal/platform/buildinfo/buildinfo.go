// Package buildinfo reports which build of nerve is running.
package buildinfo

import "runtime/debug"

// version and commit are what the build was given; make build sets both (M8 P7a spec §2.3):
//
//	-ldflags "-X github.com/open-nerve/NerveProject/server/internal/platform/buildinfo.version=<version>
//	          -X github.com/open-nerve/NerveProject/server/internal/platform/buildinfo.commit=<commit>"
//
// Neither has a default here: the Makefile's VERSION is the only one. A go build given neither reports the version
// as unknown and the commit from the VCS stamp; go run and test binaries carry no stamp either, so both are unknown.
var version, commit string

const unknown = "unknown"

// Info describes the running binary.
type Info struct {
	Version    string // product version, e.g. "0.1.0"
	Commit     string // git revision the binary was built from
	CommitTime string // time of that revision, RFC 3339
	Modified   bool   // built from a working tree with uncommitted changes
}

// Get returns the build metadata of the running binary. The version is the
// injected one; the commit is the injected one, else the VCS stamp the Go
// toolchain embeds when building inside a git checkout. The commit time and
// whether the tree was modified come from that stamp only. Whatever is
// missing is "unknown" (test binaries and `go run` carry neither).
func Get() Info {
	var settings []debug.BuildSetting
	if bi, ok := debug.ReadBuildInfo(); ok {
		settings = bi.Settings
	}
	return fromSettings(version, commit, settings)
}

// fromSettings combines the values given with -X and the build's settings: the injected commit wins over the VCS
// stamp, which is the fallback (M8 P7a spec R7).
func fromSettings(givenVersion, givenCommit string, settings []debug.BuildSetting) Info {
	info := Info{Version: firstKnown(givenVersion), CommitTime: unknown}
	var stamped string
	for _, s := range settings {
		switch s.Key {
		case "vcs.revision":
			stamped = s.Value
		case "vcs.time":
			info.CommitTime = s.Value
		case "vcs.modified":
			info.Modified = s.Value == "true"
		}
	}
	info.Commit = firstKnown(givenCommit, stamped)
	return info
}

// firstKnown returns the first non-empty value, or "unknown" when there is none.
func firstKnown(values ...string) string {
	for _, v := range values {
		if v != "" {
			return v
		}
	}
	return unknown
}
