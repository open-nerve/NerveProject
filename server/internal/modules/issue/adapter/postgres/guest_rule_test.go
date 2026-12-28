package postgresadapter_test

import (
	"context"
	"fmt"
	"maps"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
)

// guestRule is the guest rule (domain.HiddenFrom) as every statement that
// chooses a caller's work items itself, or his notifications of them, spells
// it, white space aside: OWN is whether his grant on the work item's project
// shows him only his own, ROW the work item or the notification, CREATOR its
// column of the work item's creator (guestRuled). TestTheGuestRuleInSQLIsTheDomains
// holds it to the domain's, and TestEveryReadOfWorkItemsAsksTheGuestRule each
// statement to it: change the rule there, and here, and the statements left
// behind are red.
const guestRule = "(NOT OWN OR ROW.CREATOR = sqlc.arg(actor_id)::uuid)"

// ruled are the statements of a table whose rows the guest rule hides: the
// work items, and the notifications, each of which is of a work item, whose
// creator it holds.
type ruled struct {
	table, creator, queries string
	// writes: the statements that write or lock rows of the table are held to
	// the rule too. A write of work items answers no one and names those it is
	// of, which its use case decided on; mark-all-read chooses its rows itself.
	writes    bool
	elsewhere map[string]elsewhere
}

var guestRuled = []ruled{
	{"issues", "created_by_id", "queries", false, guestRuleElsewhere},
	{"notifications", "issue_created_by_id", "../../../notification/adapter/postgres/queries", true, notificationsElsewhere},
}

// owns are how a statement knows OWN: from the caller's projects' rows; for
// the one project it reads; from the projects where it holds; or it asks as
// if it held, and leaves the choice to the use case.
var owns = []string{`\w+\.own_only`, `sqlc\.arg\(own_only\)::boolean`,
	`\w+\.project_id\s*=\s*ANY\s*\(sqlc\.arg\(own_only_project_ids\)::uuid\[\]\)`, `true`}

// byTheUseCase is why a read that answers its work item's creator does not ask
// the rule itself. Who calls it, and where he asks, is guestRuleCallers.
const byTheUseCase = "the use case asks domain.HiddenFrom of the creator it reads"

// elsewhere is how many of a statement's reads do not ask the guest rule in
// it, and why.
type elsewhere struct {
	reads int
	why   string
}

// notificationsElsewhere are the reads of notifications that do not ask the
// guest rule in their statement.
var notificationsElsewhere = map[string]elsewhere{
	"GetNotification":            {1, byTheUseCase},
	"LockNotification":           {1, "the notification GetNotification read, decided on before the lock"},
	"DeleteIssueNotifications":   {1, "a deletion's"},
	"DeleteProjectNotifications": {1, "a job's"},
	"PurgeNotifications":         {1, "a job's"},
}

// guestRuleElsewhere are the reads of issues that do not ask the guest rule
// in their statement.
var guestRuleElsewhere = map[string]elsewhere{
	"GetIssue":                 {1, byTheUseCase},
	"GetIssues":                {1, byTheUseCase},
	"UnfilteredIssueSummaries": {1, byTheUseCase},
	"IssueRefRows":             {1, byTheUseCase},
	"NavigationIssueRows":      {1, byTheUseCase},
	"NotificationIssue":        {1, byTheUseCase},
	"ShareIssue":               {1, byTheUseCase},
	"WebhookIssueRow":          {1, byTheUseCase},
	"WebhookCommentRow":        {1, byTheUseCase},

	"IssueByNumber":         {1, "an id, whose work item GetIssue then reads"},
	"NavigationIssuePlaces": {1, "where to decide, before the work item is read for its answer"},

	"ListIssues":       {1, "the page's rows, chosen under the rule above"},
	"ListIntakeIssues": {1, "the page's rows, chosen under the rule above"},
	"SearchIssues":     {4, "the picker's source, its ancestors and its descendants, which are no answer; and the page's rows, chosen under the rule above"},

	"Ancestry":              {2, "whether a parent makes a loop, whoever asks"},
	"AssetIssueFacts":       {1, "a job's"},
	"GreatestSortOrder":     {1, "a new work item's place"},
	"IssueSubtree":          {2, "what a deletion takes with it"},
	"ProjectIssuesRemain":   {1, "a job's"},
	"PurgeIssuesCandidates": {1, "a job's"},
	"StateInUse":            {1, "whether a state may be deleted"},
}

var (
	texts          = regexp.MustCompile(`'(?:[^']|'')*'`)
	writesOrLocks  = regexp.MustCompile(`(?i)\b(?:INSERT\s+INTO|UPDATE|DELETE\s+FROM)\b`)
	statementNames = regexp.MustCompile(`(?m)^-- name: (\w+).*$`)
	comments       = regexp.MustCompile(`(?m)--.*$`)
)

// readsOf are the reads of table in sql, a statement without its comments,
// each by the row's alias; and how many more times sql names the table, in a
// way no read here is written, a column named so and the table a statement
// writes aside.
func readsOf(table, sql string) (aliases []string, strange int) {
	sql = texts.ReplaceAllString(sql, "''")
	sql = regexp.MustCompile(`(?i)\b(?:INSERT\s+INTO|UPDATE|DELETE\s+FROM)\s+`+table+`\b`).ReplaceAllString(sql, "")
	for _, m := range regexp.MustCompile(`(?i)(?:\b(?:FROM|JOIN)\s+|,\s*)`+table+`\b(?:\s+AS\b)?(?:\s+(\w+))?`).FindAllStringSubmatch(sql, -1) {
		aliases = append(aliases, m[1])
	}
	for _, m := range regexp.MustCompile(`(?i)(\bAS\s+)?\b`+table+`\b`).FindAllStringSubmatch(sql, -1) {
		if m[1] == "" {
			strange++
		}
	}
	return aliases, strange - len(aliases)
}

// asked are the places in sql where the guest rule is asked of a row whose
// work item's creator is its column creator, each the row's alias.
func asked(creator, sql string) []string {
	spelled := regexp.QuoteMeta(guestRule)
	spelled = strings.Replace(spelled, "OWN", "(?:"+strings.Join(owns, "|")+")", 1)
	spelled = strings.Replace(strings.Replace(spelled, "ROW", `(\w+)`, 1), "CREATOR", creator, 1)
	spelled = strings.ReplaceAll(spelled, " = ", `\s*=\s*`)
	spelled = strings.ReplaceAll(spelled, " ", `\s+`)
	var aliases []string
	for _, m := range regexp.MustCompile(spelled).FindAllStringSubmatch(sql, -1) {
		aliases = append(aliases, m[1])
	}
	return aliases
}

// Every read of work items in the module's statements, and of the
// notifications of them in the notification module's, asks the guest rule of
// them (M4 design 3.4: one rule, used everywhere), in its one spelling, or is
// registered with why it does not: a new statement, or a predicate lost from
// one, shows a guest what is not his, and only this says so.
func TestEveryReadOfWorkItemsAsksTheGuestRule(t *testing.T) {
	for _, r := range guestRuled {
		t.Run(r.table, r.askTheGuestRule)
	}
}

func (r ruled) askTheGuestRule(t *testing.T) {
	files, err := filepath.Glob(r.queries + "/*.sql")
	if err != nil || len(files) == 0 {
		t.Fatalf("the statements: %d files, %v", len(files), err)
	}
	missing := maps.Clone(r.elsewhere)
	for _, file := range files {
		content, err := os.ReadFile(file)
		if err != nil {
			t.Fatal(err)
		}
		starts := statementNames.FindAllStringSubmatchIndex(string(content), -1)
		for n, at := range starts {
			end := len(content)
			if n+1 < len(starts) {
				end = starts[n+1][0]
			}
			name, sql := string(content[at[2]:at[3]]), comments.ReplaceAllString(string(content[at[1]:end]), "")
			if !r.writes && writesOrLocks.MatchString(sql) {
				continue
			}
			aliases, strange := readsOf(r.table, sql)
			if strange != 0 {
				t.Errorf("%s: %s names %s in a way this test cannot tell for a read: write it FROM, JOIN or a comma, the table and its alias", file, name, r.table)
			}
			left := map[string]int{}
			for _, alias := range aliases {
				left[alias]++
			}
			for _, alias := range asked(r.creator, sql) {
				if left[alias] > 0 {
					left[alias]--
				}
			}
			unasked := 0
			for _, reads := range left {
				unasked += reads
			}
			elsewhere := r.elsewhere[name]
			delete(missing, name)
			if elsewhere.why == byTheUseCase && !strings.Contains(sql, r.creator) {
				t.Errorf("%s: %s reads no creator for the use case to ask of", file, name)
			}
			if unasked != elsewhere.reads {
				t.Errorf("%s: %s reads %s %d times without asking the guest rule %s, and %d are registered here", file, name, r.table, unasked,
					strings.Replace(guestRule, "CREATOR", r.creator, 1), elsewhere.reads)
			}
		}
	}
	for _, name := range slices.Sorted(maps.Keys(missing)) {
		t.Errorf("%s is registered here, and no statement that reads %s is named so any more: take it off", name, r.table)
	}
}

// Each way to read a table is told, and a way that is not told is said so.
func TestReadsOfATable(t *testing.T) {
	for _, tt := range []struct {
		sql     string
		aliases []string
		strange int
	}{
		{"SELECT 1 FROM issues i JOIN issues AS j ON true", []string{"i", "j"}, 0},
		{"SELECT 1 FROM intake_issues ii, issues i", []string{"i"}, 0},
		{"SELECT 1 FROM intake_issues ii,issues i", []string{"i"}, 0},
		{"SELECT count(*) AS issues, 'issues' FROM issues i", []string{"i"}, 0},
		{"SELECT 1 FROM public.issues i", nil, 1},
		{"SELECT 1 FROM ONLY issues i", nil, 1},
		{"SELECT 1 FROM draft_issues d", nil, 0},
		{"UPDATE issues AS t SET x = 1 FROM issues r WHERE t.id = r.id", []string{"r"}, 0},
	} {
		if aliases, strange := readsOf("issues", tt.sql); !slices.Equal(aliases, tt.aliases) || strange != tt.strange {
			t.Errorf("%s: read %q and %d more, want %q and %d", tt.sql, aliases, strange, tt.aliases, tt.strange)
		}
	}
}

// The guest rule as the statements spell it is the domain's: of a caller who
// sees only his own and of any other, for a work item of his, another's and
// no known creator's.
func TestTheGuestRuleInSQLIsTheDomains(t *testing.T) {
	_, pool := newStore(t)
	actor, other := uuid.NewV7(), uuid.NewV7()
	sql := strings.NewReplacer("OWN", "$1::boolean", "ROW", "i", "CREATOR", "created_by_id", "sqlc.arg(actor_id)", "$2").Replace(guestRule)
	for _, ownOnly := range []bool{false, true} {
		for name, creator := range map[string]*uuid.UUID{"his": &actor, "another's": &other, "no one's known": nil} {
			var shown int
			if err := pool.QueryRow(context.Background(), "SELECT count(*) FROM (SELECT $3::uuid AS created_by_id) i WHERE "+sql,
				ownOnly, actor, creator).Scan(&shown); err != nil {
				t.Fatal(err)
			}
			if hidden := domain.HiddenFrom(creator, actor, ownOnly); hidden != (shown == 0) {
				t.Errorf("%s: SQL shows it: %v; want %v, the domain's", fmt.Sprintf("%s, own only %v", name, ownOnly), shown == 1, !hidden)
			}
		}
	}
}
