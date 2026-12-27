package bootstrap

import (
	"flag"
	"fmt"
	"maps"
	"os"
	"regexp"
	"slices"
	"strings"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
)

// answeredCodesFile says, for each problem code that an operation declares
// (x-problem-codes), a test of this package in which the app itself answers
// it: a line of the operation, the code and the test for each, in order. The
// handlers' tests answer every declared code too, and cannot tell one that
// the app never comes to: the use cases behind them are fakes.
//
// The test's name is what lets a run of some of the tests, as each shard is,
// check its own lines (checkAnsweredCodes). A code that several tests have
// answered names one of them, any that has it answered every time.
const answeredCodesFile = "testdata/answered_codes.txt"

// declaredCode is a problem code an operation declares.
type declaredCode struct{ operation, code string }

// unansweredCodes are the declared codes that no test has the app answer,
// each with why.
var unansweredCodes = map[declaredCode]string{
	{"createWebhook", "webhook.url_unresolvable"}: resolverIsNotAsked,
	{"updateWebhook", "webhook.url_unresolvable"}: resolverIsNotAsked,
	{"listDraftAssetPreparations", "asset.scope_changed"}: "the list reads the draft and its files in one snapshot, and answers it " +
		"only of a draft whose host is not the draft, which its owner never answers",
	{"createProject", "asset.scope_changed"}: "a new project has no cover before, and its cover is locked from the check to the binding",
}

const resolverIsNotAsked = "the tests ask no resolver of names, for the answer would be the network's: that a failed lookup is refused is " +
	"outbound's TestAdmitUnresolvable's, and that the refusal is this code TestWebhookAddressesNameTheModulesRefusals'"

// answeredCodes reads answeredCodesFile: the test of each declared code.
func answeredCodes(file string) (map[declaredCode]string, error) {
	data, err := os.ReadFile(file)
	if err != nil {
		return nil, err
	}
	tests, lines := map[declaredCode]string{}, strings.Split(strings.TrimSuffix(string(data), "\n"), "\n")
	for _, line := range lines {
		f := strings.Split(line, " ")
		if len(f) != 3 || tests[declaredCode{f[0], f[1]}] != "" {
			return nil, fmt.Errorf("%s: %q is not an operation, a code and a test, or is there twice", file, line)
		}
		tests[declaredCode{f[0], f[1]}] = f[2]
	}
	if !slices.IsSorted(lines) {
		return nil, fmt.Errorf("%s is not in order", file)
	}
	return tests, nil
}

// declaredCodeViolations are the declared codes with neither a test nor a
// reason, and the lines and reasons for what is not declared, not a test, or
// has both.
func declaredCodeViolations(ops []apitest.Operation, answered, unanswered map[declaredCode]string, tests map[string]bool) []string {
	var found []string
	declared := map[declaredCode]bool{}
	for _, op := range ops {
		for _, code := range op.Problems {
			d := declaredCode{op.ID, code}
			declared[d] = true
			if answered[d] == "" && unanswered[d] == "" {
				found = append(found, fmt.Sprintf("%s declares %s, which no test has the app answer: add one, and its line to %s; "+
					"or, if the app never comes to it, take it out of x-problem-codes", d.operation, d.code, answeredCodesFile))
			}
		}
	}
	for d, test := range answered {
		switch {
		case !declared[d]:
			found = append(found, fmt.Sprintf("%s has %s for %s, which does not declare it", answeredCodesFile, d.code, d.operation))
		case !tests[test]:
			found = append(found, fmt.Sprintf("%s has %s for %s of %s, which no test of the package is", answeredCodesFile, d.code, d.operation, test))
		}
	}
	for d := range unanswered {
		if !declared[d] || answered[d] != "" {
			found = append(found, fmt.Sprintf("unansweredCodes has %s for %s, which does not declare it, or has a test", d.code, d.operation))
		}
	}
	slices.Sort(found)
	return found
}

func TestEveryDeclaredCodeIsAnsweredByTheApp(t *testing.T) {
	t.Parallel()
	answered, err := answeredCodes(answeredCodesFile)
	if err != nil {
		t.Fatal(err)
	}
	for _, v := range declaredCodeViolations(apitest.Load(t).Operations(), answered, unansweredCodes, packageTests(t, ".")) {
		t.Error(v)
	}
}

// answersMissed are the lines of answered whose test ran and had the app
// answer something else, and the reasons that the answers disprove.
func answersMissed(answered, unanswered map[declaredCode]string, ran func(test string) bool, answers map[apitest.Answer]bool) []string {
	var found []string
	for d, test := range answered {
		if ran(test) && !answers[apitest.Answer{Operation: d.operation, Code: d.code, Test: test}] {
			found = append(found, fmt.Sprintf("%s says that %s has %s answer %s, and in this run it did not", answeredCodesFile, test, d.operation, d.code))
		}
	}
	for a := range answers {
		if unanswered[declaredCode{a.Operation, a.Code}] != "" {
			found = append(found, fmt.Sprintf("%s has %s answer %s, which unansweredCodes says no test does: give it a line of %s",
				a.Test, a.Operation, a.Code, answeredCodesFile))
		}
	}
	slices.Sort(found)
	return found
}

// checkAnsweredCodes is the exit code of the run whose own is code: 1 when a
// test that passed did not have the app answer what answeredCodesFile says it
// does. TestMain asks it once every test is done, parallel ones too. A run
// that failed says so already; one of parts of tests (a pattern with a slash,
// -skip, -short) or of none (-list) shows nothing.
func checkAnsweredCodes(code int) int {
	run := flag.Lookup("test.run").Value.String()
	if code != 0 || testing.Short() || strings.Contains(run, "/") || flag.Lookup("test.skip").Value.String() != "" ||
		flag.Lookup("test.list").Value.String() != "" {
		return code
	}
	answered, err := answeredCodes(answeredCodesFile)
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		return 1
	}
	found := answersMissed(answered, unansweredCodes, regexp.MustCompile(run).MatchString, apitest.Answers())
	for _, v := range found {
		fmt.Fprintln(os.Stderr, v)
	}
	return min(len(found), 1)
}

// Each check fails on its counterexample.
func TestTheChecksOfTheAnsweredCodesCatchEachGap(t *testing.T) {
	t.Parallel()
	ops := []apitest.Operation{{ID: "getThing", Problems: []string{"thing.not_found"}}}
	get := declaredCode{"getThing", "thing.not_found"}
	line, none, tests := map[declaredCode]string{get: "TestGet"}, map[declaredCode]string{}, map[string]bool{"TestGet": true}
	with := func(m map[declaredCode]string, d declaredCode, v string) map[declaredCode]string {
		m = maps.Clone(m)
		m[d] = v
		return m
	}
	for _, tt := range []struct {
		name                 string
		answered, unanswered map[declaredCode]string
		want                 string // what the one violation says, "" for none
	}{
		{"a test", line, none, ""},
		{"a reason", none, line, ""},
		{"neither", none, none, "getThing declares thing.not_found, which no test has the app answer"},
		{"a test that is not there", with(line, get, "TestGone"), none, "of TestGone, which no test of the package is"},
		{"a line for a code not declared", with(line, declaredCode{"getThing", "thing.gone"}, "TestGet"), none, "has thing.gone for getThing, which does not declare it"},
		{"a reason for a code not declared", line, map[declaredCode]string{{"getThing", "thing.gone"}: "why"}, "unansweredCodes has thing.gone for getThing"},
		{"both", line, line, "unansweredCodes has thing.not_found for getThing"},
	} {
		t.Run("registry: "+tt.name, func(t *testing.T) {
			got := declaredCodeViolations(ops, tt.answered, tt.unanswered, tests)
			if tt.want == "" && len(got) != 0 || tt.want != "" && (len(got) != 1 || !strings.Contains(got[0], tt.want)) {
				t.Errorf("found %q, want one of %q", got, tt.want)
			}
		})
	}
	all, no := func(string) bool { return true }, func(string) bool { return false }
	answer := map[apitest.Answer]bool{{Operation: "getThing", Code: "thing.not_found", Test: "TestGet"}: true}
	others := map[apitest.Answer]bool{{Operation: "getThing", Code: "thing.not_found", Test: "TestOther"}: true}
	for _, tt := range []struct {
		name                 string
		answered, unanswered map[declaredCode]string
		ran                  func(string) bool
		answers              map[apitest.Answer]bool
		want                 int
	}{
		{"answered", line, none, all, answer, 0},
		{"not answered", line, none, all, nil, 1},
		{"answered in another test", line, none, all, others, 1},
		{"not run", line, none, no, nil, 0},
		{"answered against a reason", none, line, all, answer, 1},
	} {
		t.Run("run: "+tt.name, func(t *testing.T) {
			if got := answersMissed(tt.answered, tt.unanswered, tt.ran, tt.answers); len(got) != tt.want {
				t.Errorf("found %q, want %d", got, tt.want)
			}
		})
	}
}
