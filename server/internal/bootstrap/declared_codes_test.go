package bootstrap

import (
	"flag"
	"fmt"
	"maps"
	"os"
	"path/filepath"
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
// answered names one of them, any that has it answered every time, before one
// that needs the mark planted.
const answeredCodesFile = "testdata/answered_codes.txt"

// planted ends the line of a test that writes by SQL a row no request leaves:
// one of an older version or another configuration, or one that the use cases
// never write. The app answers the code itself, so the check is there; that a
// client comes to it the line does not say.
const planted = "planted"

// declaredCode is a problem code an operation declares.
type declaredCode struct{ operation, code string }

// unansweredCodes are the declared codes that no test has the app answer,
// each with why. A test that a reason names is one of this package or of
// outbound.
var unansweredCodes = map[declaredCode]string{
	{"createWebhook", "webhook.url_unresolvable"}: resolverIsNotAsked,
	{"updateWebhook", "webhook.url_unresolvable"}: resolverIsNotAsked,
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
		f := strings.Split(strings.TrimSuffix(line, " "+planted), " ")
		if len(f) != 3 || tests[declaredCode{f[0], f[1]}] != "" {
			return nil, fmt.Errorf("%s: %q is not an operation, a code and a test, with or without %s, or is there twice", file, line, planted)
		}
		tests[declaredCode{f[0], f[1]}] = f[2]
	}
	if !slices.IsSorted(lines) {
		return nil, fmt.Errorf("%s is not in order", file)
	}
	return tests, nil
}

var testName = regexp.MustCompile(`\bTest[A-Z]\w*`)

// declaredCodeViolations are the declared codes with neither a test nor a
// reason, the lines and reasons for what is not declared, not a test, or has
// both, and the reasons that name a test neither of tests, this package's,
// nor of elsewhere.
func declaredCodeViolations(ops []apitest.Operation, answered, unanswered map[declaredCode]string, tests, elsewhere map[string]bool) []string {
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
	for d, why := range unanswered {
		if !declared[d] || answered[d] != "" {
			found = append(found, fmt.Sprintf("unansweredCodes has %s for %s, which does not declare it, or has a test", d.code, d.operation))
		}
		for _, test := range testName.FindAllString(why, -1) {
			if !tests[test] && !elsewhere[test] {
				found = append(found, fmt.Sprintf("unansweredCodes' reason of %s for %s names %s, a test neither of this package nor of outbound", d.code, d.operation, test))
			}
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
	for _, v := range declaredCodeViolations(apitest.Load(t).Operations(), answered, unansweredCodes, packageTests(t, "."), packageTests(t, "../platform/outbound")) {
		t.Error(v)
	}
}

// answersMissed are the lines of answered whose test ran and had the app
// answer something else, each with the tests that had it answer the code in
// this run, which could take the line, and the reasons that the answers
// disprove.
func answersMissed(answered, unanswered map[declaredCode]string, ran func(test string) bool, answers map[apitest.Answer]bool) []string {
	var found []string
	for d, test := range answered {
		if ran(test) && !answers[apitest.Answer{Operation: d.operation, Code: d.code, Test: test}] {
			others := "nor did another test"
			if answering := answeredBy(d, answers); len(answering) > 0 {
				others = strings.Join(answering, ", ") + " did"
			}
			found = append(found, fmt.Sprintf("%s says that %s has %s answer %s, and in this run it did not; %s", answeredCodesFile, test, d.operation, d.code, others))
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

// answeredBy are the tests that had the app answer d, in order.
func answeredBy(d declaredCode, answers map[apitest.Answer]bool) []string {
	var tests []string
	for a := range answers {
		if a.Operation == d.operation && a.Code == d.code {
			tests = append(tests, a.Test)
		}
	}
	slices.Sort(tests)
	return tests
}

// checkAnsweredCodes is the exit code of the run whose own is code: 1 when a
// test that passed did not have the app answer what answeredCodesFile says it
// does. TestMain asks it once every test is done, parallel ones too. A run
// that failed says so already; one of parts of tests (a pattern with a slash,
// -skip, -short) or of none (-list) shows nothing. What it finds starts as a
// failed test does, which is what one looks for in a shard's output.
func checkAnsweredCodes(code int) int {
	run := flag.Lookup("test.run").Value.String()
	if code != 0 || testing.Short() || strings.Contains(run, "/") || flag.Lookup("test.skip").Value.String() != "" ||
		flag.Lookup("test.list").Value.String() != "" {
		return code
	}
	var found []string
	if answered, err := answeredCodes(answeredCodesFile); err != nil {
		found = []string{err.Error()}
	} else {
		found = answersMissed(answered, unansweredCodes, regexp.MustCompile(run).MatchString, apitest.Answers())
	}
	if len(found) == 0 {
		return 0
	}
	fmt.Fprintf(os.Stderr, "--- FAIL: checkAnsweredCodes, once every test was done\n    %s\n", strings.Join(found, "\n    "))
	return 1
}

// Each check fails on its counterexample.
func TestTheChecksOfTheAnsweredCodesCatchEachGap(t *testing.T) {
	t.Parallel()
	ops := []apitest.Operation{{ID: "getThing", Problems: []string{"thing.not_found"}}}
	get := declaredCode{"getThing", "thing.not_found"}
	line, none, tests, elsewhere := map[declaredCode]string{get: "TestGet"}, map[declaredCode]string{}, map[string]bool{"TestGet": true}, map[string]bool{"TestAdmit": true}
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
		{"both", line, map[declaredCode]string{get: "why"}, "unansweredCodes has thing.not_found for getThing"},
		{"a reason naming tests here and in another package", none, map[declaredCode]string{get: "TestGet's, and outbound's TestAdmit's"}, ""},
		{"a reason naming a test that is not there", none, map[declaredCode]string{get: "TestGet's, and outbound's TestGone's"}, "names TestGone, a test neither of this package nor of outbound"},
	} {
		t.Run("registry: "+tt.name, func(t *testing.T) {
			got := declaredCodeViolations(ops, tt.answered, tt.unanswered, tests, elsewhere)
			if tt.want == "" && len(got) != 0 || tt.want != "" && (len(got) != 1 || !strings.Contains(got[0], tt.want)) {
				t.Errorf("found %q, want one of %q", got, tt.want)
			}
		})
	}
	for _, tt := range []struct{ name, lines, want string }{ // want is what the error says, "" for none
		{"plain and marked lines", "getThing thing.gone TestGet planted\ngetThing thing.not_found TestGet\n", ""},
		{"another word in the mark's place", "getThing thing.not_found TestGet seeded\n", "is not an operation, a code and a test"},
		{"the mark in the test's place", "getThing thing.not_found planted\n", "is not an operation, a code and a test"},
		{"a code twice, marked once", "getThing thing.not_found TestGet\ngetThing thing.not_found TestGet planted\n", "is there twice"},
		{"out of order", "getThing thing.not_found TestGet\ngetThing thing.gone TestGet\n", "is not in order"},
	} {
		t.Run("file: "+tt.name, func(t *testing.T) {
			file := filepath.Join(t.TempDir(), "codes.txt")
			if err := os.WriteFile(file, []byte(tt.lines), 0o600); err != nil {
				t.Fatal(err)
			}
			got, err := answeredCodes(file)
			if tt.want == "" && (err != nil || len(got) != 2 || got[get] != "TestGet") || tt.want != "" && (err == nil || !strings.Contains(err.Error(), tt.want)) {
				t.Errorf("read %v, %v; want the error %q", got, err, tt.want)
			}
		})
	}
	all, no := func(string) bool { return true }, func(string) bool { return false }
	answer := map[apitest.Answer]bool{{Operation: "getThing", Code: "thing.not_found", Test: "TestGet"}: true}
	others := map[apitest.Answer]bool{{Operation: "getThing", Code: "thing.not_found", Test: "TestOther"}: true,
		{Operation: "getThing", Code: "thing.not_found", Test: "TestAnother"}: true, {Operation: "getThing", Code: "thing.gone", Test: "TestGone"}: true,
		{Operation: "putThing", Code: "thing.not_found", Test: "TestPut"}: true}
	for _, tt := range []struct {
		name                 string
		answered, unanswered map[declaredCode]string
		ran                  func(string) bool
		answers              map[apitest.Answer]bool
		want                 string // how the one line found ends, "" for none
	}{
		{"answered", line, none, all, answer, ""},
		{"not answered", line, none, all, nil, "in this run it did not; nor did another test"},
		{"answered in other tests", line, none, all, others, "in this run it did not; TestAnother, TestOther did"},
		{"not run", line, none, no, nil, ""},
		{"answered against a reason", none, line, all, answer, "which unansweredCodes says no test does: give it a line of " + answeredCodesFile},
	} {
		t.Run("run: "+tt.name, func(t *testing.T) {
			got := answersMissed(tt.answered, tt.unanswered, tt.ran, tt.answers)
			if tt.want == "" && len(got) != 0 || tt.want != "" && (len(got) != 1 || !strings.HasSuffix(got[0], tt.want)) {
				t.Errorf("found %q, want one ending in %q", got, tt.want)
			}
		})
	}
}
