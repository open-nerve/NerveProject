package bootstrap

import (
	"fmt"
	"go/ast"
	"go/parser"
	"go/token"
	"io/fs"
	"maps"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/modules/access"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue"
	"github.com/open-nerve/NerveProject/server/internal/modules/navigation"
	"github.com/open-nerve/NerveProject/server/internal/modules/notification"
	"github.com/open-nerve/NerveProject/server/internal/modules/planning"
	"github.com/open-nerve/NerveProject/server/internal/modules/project"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook"
	"github.com/open-nerve/NerveProject/server/internal/modules/workspace"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// moduleActions are the actions each module declares (M3 design 3.4). A
// module with actions adds its line here; every module under
// internal/modules has one, or is on actionlessModules.
func moduleActions() map[string][]shared.Action {
	return map[string][]shared.Action{
		"workspace":    workspace.Actions(),
		"project":      project.Actions(),
		"issue":        issue.Actions(),
		"planning":     planning.Actions(),
		"notification": notification.Actions(),
		"navigation":   navigation.Actions(),
		"webhook":      webhook.Actions(),
	}
}

// actionlessModules are the modules that declare no action, each for its
// reason.
var actionlessModules = []string{
	// Delegated operations only narrow the native actions of the module
	// executing them. The catalog's references are checked against RuleKeys.
	"mcp",
	// Account-level (M2): a caller acts on his own account only, and no rule
	// decides it.
	"identity",
	// Public: it describes this instance to anyone.
	"instance",
	// It decides the other modules' actions, and has none of its own.
	"access",
	// Asset owns no role action: private preparations delegate current host
	// authorization to workspace/project/issue facades, and lock the caller's
	// credential before signing a capability. Raw transfers use their signatures.
	"asset",
	// Account-level (M8 P3a spec §2.4, re-109 I1): a caller reads his own call
	// log only, and no rule decides it, as identity.
	"audit",
}

// moduleViolations reports where the module directories and the two lists
// part: a module neither in moduleActions nor on actionlessModules, whose
// actions would escape TestEveryActionHasARuleAndEveryRuleAnAction; a name
// on either list with no directory, which a misspelling would be.
func moduleViolations(dirs, listed, actionless []string) []string {
	var found []string
	for _, dir := range dirs {
		if !slices.Contains(listed, dir) && !slices.Contains(actionless, dir) {
			found = append(found, fmt.Sprintf("module %s is neither in moduleActions nor on actionlessModules", dir))
		}
	}
	for _, name := range listed {
		if !slices.Contains(dirs, name) {
			found = append(found, fmt.Sprintf("moduleActions lists %s, which is no module", name))
		}
	}
	for _, name := range actionless {
		if !slices.Contains(dirs, name) {
			found = append(found, fmt.Sprintf("actionlessModules lists %s, which is no module", name))
		}
	}
	return found
}

// Every directory of internal/modules, read now, declares its actions in
// moduleActions or is on actionlessModules, and each name on either list is
// a module: a module added without its line fails here.
func TestEveryModuleDeclaresItsActionsOrHasNone(t *testing.T) {
	t.Parallel()
	entries, err := os.ReadDir(filepath.Join("..", "modules"))
	if err != nil {
		t.Fatal(err)
	}
	var dirs []string
	for _, e := range entries {
		if e.IsDir() {
			dirs = append(dirs, e.Name())
		}
	}
	if !slices.Contains(dirs, "workspace") {
		t.Fatalf("the module directories %q lack workspace: the wrong directory was read", dirs)
	}
	for _, v := range moduleViolations(dirs, slices.Sorted(maps.Keys(moduleActions())), actionlessModules) {
		t.Error(v)
	}
}

// Each check of moduleViolations fails on its counterexample.
func TestModuleViolationsCatchesEachGap(t *testing.T) {
	t.Parallel()
	dirs, listed, actionless := []string{"access", "identity", "workspace"}, []string{"workspace"}, []string{"access", "identity"}
	if got := moduleViolations(dirs, listed, actionless); len(got) != 0 {
		t.Fatalf("a matching layout: %q, want none", got)
	}
	tests := []struct {
		name                     string
		dirs, listed, actionless []string
		want                     string
	}{
		{"a module on neither list", append(slices.Clone(dirs), "project"), listed, actionless,
			"module project is neither in moduleActions nor on actionlessModules"},
		{"a listed name with no directory", dirs, []string{"workspace", "project"}, actionless,
			"moduleActions lists project, which is no module"},
		{"an actionless name with no directory", dirs, listed, []string{"access", "identity", "instanse"},
			"actionlessModules lists instanse, which is no module"},
	}
	for _, tt := range tests {
		if got := moduleViolations(tt.dirs, tt.listed, tt.actionless); !slices.Equal(got, []string{tt.want}) {
			t.Errorf("%s: %q, want %q", tt.name, got, tt.want)
		}
	}
}

// actionViolations reports where the modules' actions and the rule table's
// keys part (M3 design 3.4): an action without a row, which the Authorizer
// would refuse at run time; a row without an action, which nothing asks
// for; an action declared twice, in one module or in two.
func actionViolations(modules map[string][]shared.Action, rules []shared.Action) []string {
	var found []string
	declared := map[shared.Action]string{}
	for _, module := range slices.Sorted(maps.Keys(modules)) {
		for _, action := range modules[module] {
			if other, ok := declared[action]; ok {
				found = append(found, fmt.Sprintf("action %q is declared by %s and by %s", action, other, module))
				continue
			}
			declared[action] = module
			if !slices.Contains(rules, action) {
				found = append(found, fmt.Sprintf("action %q of %s has no row in the rule table", action, module))
			}
		}
	}
	for _, rule := range rules {
		if _, ok := declared[rule]; !ok {
			found = append(found, fmt.Sprintf("the rule table's row %q is no module's action", rule))
		}
	}
	return found
}

// The union of the modules' Actions() is exactly the rule table's keys, and
// no action is declared twice (M3 design 3.4, 9.1).
func TestEveryActionHasARuleAndEveryRuleAnAction(t *testing.T) {
	t.Parallel()
	if len(access.RuleKeys()) == 0 {
		t.Fatal("the rule table has no row")
	}
	for _, v := range actionViolations(moduleActions(), access.RuleKeys()) {
		t.Error(v)
	}
}

// namedActions are the actions the source names by a literal, each with where:
// a constant or a variable of type shared.Action, and a conversion to it.
func namedActions(file *ast.File) map[shared.Action]token.Pos {
	named := map[shared.Action]token.Pos{}
	isAction := func(e ast.Expr) bool {
		s, ok := e.(*ast.SelectorExpr)
		if !ok {
			return false
		}
		pkg, ok := s.X.(*ast.Ident)
		return ok && pkg.Name == "shared" && s.Sel.Name == "Action"
	}
	literals := func(values []ast.Expr) {
		for _, v := range values {
			if lit, ok := v.(*ast.BasicLit); ok && lit.Kind == token.STRING {
				if action, err := strconv.Unquote(lit.Value); err == nil {
					named[shared.Action(action)] = lit.Pos()
				}
			}
		}
	}
	ast.Inspect(file, func(n ast.Node) bool {
		switch n := n.(type) {
		case *ast.ValueSpec:
			if n.Type != nil && isAction(n.Type) {
				literals(n.Values)
			}
		case *ast.CallExpr:
			if isAction(n.Fun) {
				literals(n.Args)
			}
		}
		return true
	})
	return named
}

// Every action a module's source names has a row in the rule table, its own
// or another module's: Actions() lists a module's own alone, so one that asks
// by another's name would otherwise learn of its renaming at run time.
func TestEveryActionNamedHasARule(t *testing.T) {
	t.Parallel()
	fset, named := token.NewFileSet(), 0
	err := filepath.WalkDir(filepath.Join("..", "modules"), func(path string, e fs.DirEntry, err error) error {
		if err != nil || e.IsDir() || !strings.HasSuffix(path, ".go") || strings.HasSuffix(path, "_test.go") {
			return err
		}
		file, err := parser.ParseFile(fset, path, nil, parser.SkipObjectResolution)
		if err != nil {
			return err
		}
		for action, at := range namedActions(file) {
			named++
			if !slices.Contains(access.RuleKeys(), action) {
				t.Errorf("%s: action %q has no row in the rule table", fset.Position(at), action)
			}
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	if named < len(access.RuleKeys()) {
		t.Errorf("read %d named actions, fewer than the %d rules: the wrong files were read", named, len(access.RuleKeys()))
	}
}

// Each check of actionViolations fails on its counterexample.
func TestActionViolationsCatchesEachMismatch(t *testing.T) {
	t.Parallel()
	const read, update, create = shared.Action("workspace.read"), shared.Action("workspace.update"), shared.Action("project.create")
	if got := actionViolations(map[string][]shared.Action{"workspace": {read}, "project": {create}}, []shared.Action{create, read}); len(got) != 0 {
		t.Fatalf("a matching layout: %q, want none", got)
	}
	tests := []struct {
		name    string
		modules map[string][]shared.Action
		rules   []shared.Action
		want    string
	}{
		{"an action without a row", map[string][]shared.Action{"workspace": {read, update}}, []shared.Action{read},
			`action "workspace.update" of workspace has no row in the rule table`},
		{"a row without an action", map[string][]shared.Action{"workspace": {read}}, []shared.Action{read, update},
			`the rule table's row "workspace.update" is no module's action`},
		{"an action of two modules", map[string][]shared.Action{"workspace": {read}, "project": {read}}, []shared.Action{read},
			`action "workspace.read" is declared by project and by workspace`},
		{"an action twice in one module", map[string][]shared.Action{"workspace": {read, read}}, []shared.Action{read},
			`action "workspace.read" is declared by workspace and by workspace`},
	}
	for _, tt := range tests {
		if got := actionViolations(tt.modules, tt.rules); !slices.Equal(got, []string{tt.want}) {
			t.Errorf("%s: %q, want %q", tt.name, got, tt.want)
		}
	}
}
