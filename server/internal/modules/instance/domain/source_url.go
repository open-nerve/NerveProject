package domain

import "strings"

// commitPlaceholder stands for the running commit in the source address's
// template, instance.source_url, whose validation in platform/config knows
// the same text (M8 P7c spec §2.7).
const commitPlaceholder = "{commit}"

// SourceURL is the address of the source of the running build, for AGPL-3.0
// section 13 (M8 P7c spec §2.7, R2): template, instance.source_url, with
// commit in place of {commit} when commit is a full revision, 40 lowercase
// hex digits; with any other commit ("unknown", say), the template cut back
// to its first two path segments, the repository's home. A template without
// {commit} is the address as it is.
func SourceURL(template, commit string) string {
	if !strings.Contains(template, commitPlaceholder) {
		return template
	}
	if isRevision(commit) {
		return strings.Replace(template, commitPlaceholder, commit, 1)
	}
	return repositoryHome(template)
}

// isRevision reports whether commit is a full git revision: 40 lowercase hex
// digits, as buildinfo reports an injected or stamped commit.
func isRevision(commit string) bool {
	if len(commit) != 40 {
		return false
	}
	for _, c := range commit {
		if (c < '0' || c > '9') && (c < 'a' || c > 'f') {
			return false
		}
	}
	return true
}

// repositoryHome cuts template back to its scheme, host and first two path
// segments, as written. The configuration's validation makes sure a template
// with {commit} is an http(s) address whose path has two segments before it.
func repositoryHome(template string) string {
	parts := strings.SplitN(template, "/", 6) // "https:", "", the host, the first and second segments, the rest
	return strings.Join(parts[:min(len(parts), 5)], "/")
}
