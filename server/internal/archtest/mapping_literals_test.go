package archtest

import (
	"go/types"
	"maps"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"testing"
)

// partialMapping is what the literals of a type in a file leave out, the
// fields' names, and why.
type partialMapping struct{ fields, why string }

// partialMappings are the fields a mapping leaves out on purpose, by
// <file>: <package>.<type>. One that no literal there leaves out is reported,
// so the list holds no exception that is none.
var partialMappings = map[string]partialMapping{
	"internal/modules/identity/adapter/postgres/users.go: internal/modules/identity/domain.User":                                           {"Avatar CoverImage", "signed for each answer from the files' ids; no column"},
	"internal/modules/issue/adapter/postgres/intake_list.go: internal/modules/issue/domain.IssueSummary":                                   {"AttachmentCount", "counted from asset by the use case"},
	"internal/modules/issue/adapter/postgres/issues.go: internal/modules/issue/domain.Issue":                                               {"Subscribed", "the caller's, asked apart by the use case"},
	"internal/modules/issue/adapter/postgres/issues.go: internal/modules/issue/domain.IssueSummary":                                        {"SubIssuesCount AttachmentCount", "counted apart by the use case"},
	"internal/modules/issue/adapter/postgres/list_parameters.go: internal/modules/issue/adapter/postgres/gen.ListIssuesParams":             {"HasCursor CursorNull CursorNum CursorText CursorID", "cursorParameters sets them"},
	"internal/modules/issue/app/auto_archive.go: internal/modules/issue/app.ActivityRow":                                                   {"ActorID", "none: no account archives it"},
	"internal/modules/issue/app/create_core.go: internal/modules/issue/app.IssueRow":                                                       {"CompletedAt At", "writePreparedAt sets them, after the last lock"},
	"internal/modules/notification/adapter/postgres/mark_read.go: internal/modules/notification/app.MarkedBatch":                           {"Marked", "none marked"},
	"internal/modules/project/adapter/http/preferences.go: internal/modules/project/domain.PreferencesPatch":                               {"Filters DisplayFilters DisplayProperties", "issuePreferencesIn sets them"},
	"internal/modules/project/adapter/http/preferences.go: internal/modules/project/adapter/http/gen.ProjectPreferences":                   {"Filters DisplayFilters DisplayProperties", "issuePreferencesOut sets them"},
	"internal/modules/project/adapter/postgres/projects.go: internal/modules/project/domain.Project":                                       {"CoverImage", "signed for each answer from the file's id; no column"},
	"internal/modules/webhook/adapter/postgres/deliveries.go: internal/modules/webhook/domain.Webhook":                                     {"URL OwnerID DisabledReason ConsecutiveFailures FailingSince SecretKeyID CreatedAt UpdatedAt CreatedByID UpdatedByID", "an event asks which webhooks take it, and reads no more"},
	"internal/modules/workspace/adapter/http/workspaces.go: internal/modules/workspace/adapter/http/gen.CheckWorkspaceSlug200JSONResponse": {"Reason", "none when the slug is available"},
	"internal/modules/workspace/adapter/postgres/invitations.go: internal/modules/workspace/domain.InvitationPreview":                      {"Logo", "signed for each answer from the file's id; no column"},
	"internal/modules/workspace/adapter/postgres/responses.go: internal/modules/workspace/domain.Workspace":                                {"Logo Role", "the use case gives them"},
	"internal/modules/workspace/adapter/postgres/workspaces.go: internal/modules/workspace/domain.Workspace":                               {"Logo Role TotalMembers", "the use case gives them, but where a list reads the role"},
}

// TestMappingsGiveEveryField holds every mapping between a module's layers to
// give each field: in an HTTP or a database adapter, a literal of a generated
// struct (a statement's parameters, an answer) or of one of the module's own
// domain and app (a row read, a request's input), and in app a literal of a
// row to write, by its name. A field may be given by its key or set in the
// same function. So a column, a contract's field or a domain's one that is
// added is asked for here wherever it has to be carried on; forgotten, it is
// a zero value stored or answered, which no compiler tells.
//
// A literal with no fields is the answer beside an error, and is let be.
func TestMappingsGiveEveryField(t *testing.T) {
	root, err := filepath.Abs(moduleRoot)
	if err != nil {
		t.Fatal(err)
	}
	literals, met := 0, map[string][]string{}
	for _, p := range typedPackages(t) {
		held := mappedIn(rel(p.PkgPath))
		if held == nil {
			continue
		}
		n, left := partialLiterals(p.Fset, p.Syntax, p.TypesInfo, held)
		literals += n
		for _, l := range left {
			if l.empty || l.set {
				continue
			}
			file, err := filepath.Rel(root, l.at.Filename)
			if err != nil {
				t.Fatal(err)
			}
			cut := strings.LastIndex(l.field, ".")
			mapping, field := filepath.ToSlash(file)+": "+l.field[:cut], l.field[cut+1:]
			if slices.Contains(strings.Fields(partialMappings[mapping].fields), field) {
				met[mapping] = append(met[mapping], field)
				continue
			}
			t.Errorf("%s:%d leaves out %s: give it, or say in partialMappings why not", file, l.at.Line, l.field)
		}
	}
	// A loader that finds no literal must not pass as "all are complete".
	if literals < 400 {
		t.Errorf("met %d literals of a mapping: the rule checks nothing", literals)
	}
	for _, mapping := range slices.Sorted(maps.Keys(partialMappings)) {
		for _, field := range strings.Fields(partialMappings[mapping].fields) {
			if !slices.Contains(met[mapping], field) {
				t.Errorf("partialMappings has %s of %q, which its literals give: take it off", field, mapping)
			}
		}
	}
}

var (
	mappingAdapter = regexp.MustCompile(`^internal/modules/[^/]+/adapter/(http|postgres)$`)
	mappingApp     = regexp.MustCompile(`^internal/modules/[^/]+/app$`)
	generatedCode  = regexp.MustCompile(`/gen$|/apigen$`)
	layer          = regexp.MustCompile(`^internal/modules/[^/]+/(app|domain)$`)
	rowToWrite     = regexp.MustCompile(`(Row|Rows|Fields)$`)
)

// mappedIn picks the structs whose literals in the package pkg are mappings;
// nil when none of its are.
func mappedIn(pkg string) func(*types.Named) bool {
	of := func(named *types.Named) string {
		if named.Obj().Pkg() == nil {
			return ""
		}
		return rel(named.Obj().Pkg().Path())
	}
	switch {
	case mappingAdapter.MatchString(pkg):
		return func(named *types.Named) bool {
			// StdHTTPServerOptions is the generated router's own, no answer.
			return generatedCode.MatchString(of(named)) && named.Obj().Name() != "StdHTTPServerOptions" ||
				layer.MatchString(of(named)) && !isDeps(named)
		}
	case mappingApp.MatchString(pkg):
		return func(named *types.Named) bool { return of(named) == pkg && rowToWrite.MatchString(named.Obj().Name()) }
	}
	return nil
}
