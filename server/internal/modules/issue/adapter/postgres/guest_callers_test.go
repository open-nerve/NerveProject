package postgresadapter_test

import (
	"cmp"
	"go/ast"
	"go/parser"
	"go/token"
	"go/types"
	"io/fs"
	"maps"
	"path"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"testing"
)

// call is a function's one use of a read that does not ask the guest rule:
// where the function is, its directory under internal and its name, a
// method's after its receiver; and the read, by the same name.
type call struct{ in, read string }

// handsOn is why a function that does not ask the rule of what it reads
// answers it: its own callers are held to say where they ask, as a read's.
const handsOn = "its callers ask"

// guestRuleCallers are the uses of the reads that leave the guest rule to the
// use case (byTheUseCase), and of the functions that hand such a read on:
// each with asks, the function it asks the rule with, which it names in its
// body; or with why, when it does not ask. A function that shows someone a
// work item it read so, and never asked of him, shows a guest another's.
var guestRuleCallers = map[call]struct{ asks, why string }{
	{"modules/issue/app Locks.seeChoosing", "GetIssue"}:                 {asks: "decide"},
	{"modules/issue/app Locks.reach", "GetIssue"}:                       {asks: "decide"},
	{"modules/issue/app Locks.share", "ShareIssue"}:                     {asks: "decide"},
	{"modules/issue/app issueWrite.decideUnder", "GetIssue"}:            {asks: "decide"},
	{"modules/issue/app eitherWrite.both", "GetIssue"}:                  {why: handsOn},
	{"modules/issue/app eitherWrite.precheck", "eitherWrite.both"}:      {asks: "decide"},
	{"modules/issue/app eitherWrite.lockAndDecide", "eitherWrite.both"}: {asks: "decide"},

	{"modules/issue/app parentOf", "GetIssue"}:                                     {asks: "inReach"},
	{"modules/issue/app AddSubIssues.check", "GetIssues"}:                          {asks: "inReach"},
	{"modules/issue/app TriageIntakeIssue.duplicable", "GetIssue"}:                 {asks: "HiddenFrom"},
	{"modules/issue/app SearchIssues.Execute", "GetIssue"}:                         {asks: "HiddenFrom"},
	{"modules/issue/app ListIssueRelations.Execute", "UnfilteredIssueSummaries"}:   {asks: "HiddenFrom"},
	{"modules/issue/app hideParents", "IssueRefRows"}:                              {asks: "hiddenFrom"},
	{"modules/issue/app Answers.intakeSeen", "IssueRefRows"}:                       {asks: "hiddenFrom"},
	{"modules/issue/app IssueRefs.IssueRefs", "IssueRefRows"}:                      {asks: "seenByGrants"},
	{"modules/issue/app NavigationIssues.NavigationIssues", "NavigationIssueRows"}: {asks: "seenByGrants"},
	{"modules/issue/app WebhookRender.Issue", "WebhookIssueRow"}:                   {asks: "judge"},
	{"modules/issue/app WebhookRender.Issue", "GetIssue"}:                          {asks: "judge"},
	{"modules/issue/app WebhookRender.Comment", "WebhookCommentRow"}:               {asks: "judge"},
	{"modules/notification/app Fanout.Execute", "ShareIssue"}:                      {asks: "HiddenFrom"},
	{"modules/notification/app Fanout.Execute", "NotificationIssue"}:               {asks: "HiddenFrom"},
	{"modules/notification/app UpdateNotification.reach", "GetNotification"}:       {asks: "HiddenFrom"},

	{"modules/issue/app parentsOf", "IssueRefRows"}:  {why: handsOn},
	{"modules/issue/app asAnswered", "parentsOf"}:    {asks: "hiddenFrom"},
	{"modules/issue/app parentsBefore", "parentsOf"}: {why: "a parent's name for the work item's activity, which Activities asks the rule of as it is read"},

	{"modules/issue/app readBack", "GetIssue"}:                                    {why: handsOn},
	{"modules/issue/app IssueCreation.writePreparedAt", "readBack"}:               {why: "the work item the caller just created"},
	{"modules/issue/app SubmitIntakeIssue.Execute", "readBack"}:                   {why: "the work item the caller just created"},
	{"modules/issue/app IssueUpdate.updateLocked", "readBack"}:                    {why: "the write's own work item, decided on under its lock"},
	{"modules/issue/app TriageIntakeIssue.Execute", "readBack"}:                   {why: "the write's own work item, decided on under its lock"},
	{"modules/issue/app ArchiveIssueDeps.archive", "readBack"}:                    {why: "the write's own work item, decided on under its lock"},
	{"modules/issue/app AddSubIssues.Execute", "UnfilteredIssueSummaries"}:        {why: "the ones check let through (inReach), under the lock"},
	{"modules/issue/app CreateIssueRelations.answer", "UnfilteredIssueSummaries"}: {why: "the other ends the write reached under its locks (Locks.reach)"},

	{"modules/issue/adapter/postgres Store.AttachmentIssue", "GetIssue"}: {why: handsOn},
	{"modules/issue/app NewAttachmentChanges", "Store.AttachmentIssue"}:  {why: "an attachment's own activity, which answers no one"},
}

// source is a function's body, or a declaration outside any: its place, as
// call.in names it, its directory and its own name, a method's without its
// receiver; and the names its file knows its imports by.
type source struct {
	in, dir, name string
	at            string
	body          ast.Node
	imports       map[string]bool
}

// sources are the functions and the other declarations of every package under
// internal, tests and generated code aside.
func sources(t *testing.T) []source {
	t.Helper()
	root := filepath.Join("..", "..", "..", "..")
	fset := token.NewFileSet()
	var out []source
	err := filepath.WalkDir(root, func(file string, entry fs.DirEntry, err error) error {
		switch {
		case err != nil:
			return err
		case entry.IsDir() && entry.Name() == "gen":
			return filepath.SkipDir
		case entry.IsDir() || !strings.HasSuffix(file, ".go") || strings.HasSuffix(file, "_test.go"):
			return nil
		}
		parsed, err := parser.ParseFile(fset, file, nil, parser.SkipObjectResolution)
		if err != nil {
			return err
		}
		within, err := filepath.Rel(root, filepath.Dir(file))
		if err != nil {
			return err
		}
		imports := map[string]bool{}
		for _, spec := range parsed.Imports {
			of, err := strconv.Unquote(spec.Path.Value)
			if err != nil {
				return err
			}
			imports[path.Base(of)] = true
			if spec.Name != nil {
				imports[spec.Name.Name] = true
			}
		}
		for _, d := range parsed.Decls {
			at := source{dir: filepath.ToSlash(within), name: "(package)", at: fset.Position(d.Pos()).String(), body: d, imports: imports}
			of := ""
			if f, ok := d.(*ast.FuncDecl); ok {
				if f.Body == nil {
					continue
				}
				at.name, at.body = f.Name.Name, f.Body
				if f.Recv != nil {
					of = strings.TrimPrefix(types.ExprString(f.Recv.List[0].Type), "*") + "."
				}
			}
			at.in = at.dir + " " + of + at.name
			out = append(out, at)
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	return out
}

// reader is what is looked for: the name of a method, or of a function when
// plain; and the directory it is known in, any for "".
type reader struct {
	name  string
	plain bool
	dir   string
}

// uses are how often s calls r or hands it over as a value. A field of a
// method's name, whose own method is then called, and what another package
// declares by that name, a type, are no use of it.
func (s source) uses(r reader) int {
	if s.name == r.name || r.dir != "" && r.dir != s.dir {
		return 0 // its own body, or a method by its name, which hands it on
	}
	n := 0
	fields, called, selected := map[ast.Expr]bool{}, map[ast.Expr]bool{}, map[*ast.Ident]bool{}
	ast.Inspect(s.body, func(node ast.Node) bool {
		switch node := node.(type) {
		case *ast.CallExpr:
			called[node.Fun] = true
		case *ast.SelectorExpr:
			fields[node.X], selected[node.Sel] = true, true
			of, ok := node.X.(*ast.Ident)
			if !r.plain && node.Sel.Name == r.name && !fields[node] && (called[node] || !ok || !s.imports[of.Name]) {
				n++
			}
		case *ast.Ident:
			if r.plain && node.Name == r.name && !selected[node] {
				n++
			}
		}
		return true
	})
	return n
}

// names reports whether s names name: calls it, or hands it over.
func (s source) names(name string) bool {
	found := false
	ast.Inspect(s.body, func(node ast.Node) bool {
		id, ok := node.(*ast.Ident)
		found = found || ok && id.Name == name
		return !found
	})
	return found
}

// Whoever reads work items without the guest rule asks it himself, or is
// registered with why he need not (M4 design 3.4): a use case that answers
// what GetIssue or UnfilteredIssueSummaries reads, or a notification of a work
// item, and asks no one, shows a guest another's work item, and no statement's test says so. A function by
// the read's own name hands it on, and who calls that is looked at the same.
func TestEveryReaderOfWorkItemsAsksTheGuestRule(t *testing.T) {
	watched := map[string]reader{} // by the name guestRuleCallers calls it
	for _, r := range guestRuled {
		for name, statement := range r.elsewhere {
			if statement.why == byTheUseCase {
				watched[name] = reader{name: name}
			}
		}
	}
	for c, how := range guestRuleCallers {
		if how.why == handsOn {
			dir, name, _ := strings.Cut(c.in, " ")
			_, method, isMethod := strings.Cut(name, ".")
			r := reader{name: cmp.Or(method, name), plain: !isMethod, dir: dir}
			if isMethod && ast.IsExported(method) {
				r.dir = "" // a port elsewhere may have it
			}
			watched[name] = r
		}
	}
	missing := maps.Clone(guestRuleCallers)
	for _, s := range sources(t) {
		for name, r := range watched {
			uses := s.uses(r)
			if uses == 0 {
				continue
			}
			how, ok := guestRuleCallers[call{s.in, name}]
			delete(missing, call{s.in, name})
			switch {
			case !ok:
				t.Errorf("%s: %s reads work items with %s, which does not ask the guest rule: ask it there, and register here how", s.at, s.in, name)
			case uses > 1:
				t.Errorf("%s: %s reads work items with %s %d times, and one is registered here", s.at, s.in, name, uses)
			case how.asks != "" && !s.names(how.asks):
				t.Errorf("%s: %s reads work items with %s, and no longer asks the guest rule with %s, as registered here", s.at, s.in, name, how.asks)
			}
		}
	}
	for _, c := range slices.SortedFunc(maps.Keys(missing), func(a, b call) int { return cmp.Or(cmp.Compare(a.in, b.in), cmp.Compare(a.read, b.read)) }) {
		t.Errorf("%s is registered here as reading with %s, and does not any more: take it off", c.in, c.read)
	}
}
