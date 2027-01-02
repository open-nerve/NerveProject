package sharedtest

import (
	"go/ast"
	"go/parser"
	"go/token"
	"path/filepath"
	"slices"
	"strings"
	"testing"
)

// writes are the names, as reads has them, of the port methods that change
// something: rows, files, a job queue, what an event's subscribers write, or
// what another server is told; and the clock's, which WantWrites wants named
// as they are. The assertions do not read this list: a call they do not know
// is a write.
var writes = []string{"Accept*", "Activate*", "Apply*", "Auto*", "Beat", "Bind*", "Change*", "Clear*", "Create*", "Deactivate*", "Decline*",
	"AdmitStep", "SpendCreation", "ConsumeChoice",
	"RetireClientBinding", "CommitPersonal", "ReserveFile", "RunHandoff",
	"ProtectOperation", "Review", "Claim", "Receipt", "Renew",
	"SupersedeConsents", "ShortenGrant", "RegisterOAuthClient", "RegisterBrowser", "ConsumeCredential", "ConsumeInteraction", "ConsumeProof", "ProtectMemberships", "ProtectChanges", "ProtectConsentTarget",
	"PatchIssue", "PostComment", "ProtectQualification", "ProtectReceipt",
	"Delete*", "Demote*", "Detach*", "Disable*", "Drop*", "End*", "Enqueue*", "Ensure*", "Finish", "Forget*", "Freeze*", "Insert*", "Mark*",
	"Merge*", "Move*", "Next", "Now", "Post", "Reactivate*", "Reclaim*", "Record*", "Regenerate*", "Remove*", "Reschedule", "Reset*", "Restore*",
	"Revoke*", "Rotate*", "Save*", "Seal", "Set*", "Start*", "Sweep*", "Take", "Touch*", "Transfer*", "Triage*", "Trim*", "Update*", "Upsert*", "Wake*"}

// Every method of every port of the modules' use cases is known to be a read,
// or to be a write: a new one whose name says neither fails here until it is
// put in reads or in writes, and so does an entry no port has a method for any
// more. A name written whole stands over its first word.
func TestEachPortMethodIsAReadOrAWrite(t *testing.T) {
	methods := portMethods(t)
	if len(methods) < 300 {
		t.Fatalf("%d methods of ports found; the scan is broken", len(methods))
	}
	used := map[string]bool{}
	for _, own := range []string{"Authorize", "Begin", "Commit", "End", "Leave", "Rollback"} { // the fakes' own names
		used[own] = true
	}
	entry := func(list []string, name string) (string, bool) {
		for _, e := range []string{name, firstWord(name) + "*"} {
			if slices.Contains(list, e) {
				return e, true
			}
		}
		return "", false
	}
	for name, where := range methods {
		read, isRead := entry(reads, name)
		write, isWrite := entry(writes, name)
		used[read], used[write] = used[read] || isRead, used[write] || isWrite
		switch whole := !strings.HasSuffix(read, "*"); {
		case !isRead && !isWrite:
			t.Errorf("%s of %s is neither among the reads nor among the writes: put its name in reads when it changes nothing, else its first word, or its name, in writes", name, where)
		case isRead && isWrite && !whole:
			t.Errorf("%s of %s is a read by %q and a write by %q: the reads' entry is to name its reads whole", name, where, read, write)
		}
	}
	for _, e := range slices.Concat(reads, writes) {
		if !used[e] {
			t.Errorf("no port has a method for %q", e)
		}
	}
}

// portMethods are the exported methods of the interfaces the packages app of
// the modules declare, each with one interface that has it.
func portMethods(t *testing.T) map[string]string {
	t.Helper()
	files, err := filepath.Glob("../../modules/*/app/*.go")
	if err != nil {
		t.Fatal(err)
	}
	methods := map[string]string{}
	for _, file := range files {
		if strings.HasSuffix(file, "_test.go") {
			continue
		}
		parsed, err := parser.ParseFile(token.NewFileSet(), file, nil, parser.SkipObjectResolution)
		if err != nil {
			t.Fatal(err)
		}
		module, _, _ := strings.Cut(strings.TrimPrefix(filepath.ToSlash(file), "../../modules/"), "/")
		ast.Inspect(parsed, func(n ast.Node) bool {
			declared, ok := n.(*ast.TypeSpec)
			if !ok {
				return true
			}
			port, ok := declared.Type.(*ast.InterfaceType)
			if !ok {
				return true
			}
			for _, m := range port.Methods.List {
				for _, name := range m.Names {
					if name.IsExported() {
						methods[name.Name] = module + "'s " + declared.Name.Name
					}
				}
			}
			return true
		})
	}
	return methods
}

func TestFirstWord(t *testing.T) {
	for name, want := range map[string]string{"GetIssue": "Get", "Now": "Now", "APITokenByID": "API", "ASCII": "ASCII", "IssueByNumber": "Issue", "A": "A"} {
		if got := firstWord(name); got != want {
			t.Errorf("firstWord(%s) = %s, want %s", name, got, want)
		}
	}
}
