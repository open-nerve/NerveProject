package bootstrap

import (
	"flag"
	"strconv"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

// How the tests of this package run, and how a new one chooses.
//
// A test runs beside others, parallelTests at once: its first statement is
// t.Parallel(). It has a database, an app, ports and files of its own, so it
// sees nothing of the others; what they share is the machine, on which
// whatever a test waits for may come late, and the PostgreSQL server.
//
// A test that the others could fail although what it tests is right runs
// alone: its first statement is alone, with the reason (whyAlone). go test
// runs the tests that are not parallel first, one after another, and the
// parallel ones once those are done, so nothing of the package runs beside
// it. Its whole time is added to its shard's, so this is the exception.
//
// archtest's TestBootstrapTestsSayHowTheyRun fails on a test that says
// neither, and on a parallel one that reaches what it knows to need alone.
// What it cannot see, and what has failed parallel tests:
//   - The periodic jobs that run once as the app starts do so one to three
//     seconds later, in the middle of a test or after it, as the machine has
//     it: a test whose rows such a run would change or wait for waits for
//     them first (waitForStartupRuns).
//   - Dropping a database wakes every backend of the server, and one that
//     waits for a lock then reads as not waiting for a moment: a single
//     reading of a wait asks pg_locks (readRequestLock).
//   - A commit that notifies, as an insert of a job does, may wait for one in
//     another database: a wait for "any lock" may be that one
//     (awaitLockWait).

// parallelTests is how many of the package's tests, and of the cells of
// TestPermissionMatrix, run at once, unless go test is given -parallel: the
// same on a workstation as on a CI runner, whose CPUs would otherwise set it.
// It is above a runner's four CPUs because a test mostly waits, and holds the
// three shards of make -j3 test to three times as many apps. pgtest's server
// has the connections for it (TestTheServerHasAConnectionForEachParallelTest).
const parallelTests = 8

func TestMain(m *testing.M) {
	flag.Parse()
	given := false
	flag.Visit(func(f *flag.Flag) { given = given || f.Name == "test.parallel" })
	if !given {
		if err := flag.Set("test.parallel", strconv.Itoa(parallelTests)); err != nil {
			panic(err)
		}
	}
	m.Run()
}

// whyAlone is why a test runs alone.
type whyAlone string

const (
	// It holds how long something took under a limit, or measures it: the load
	// of other tests would count too.
	timesItself whyAlone = "it times what it tests"
	// It gives a request, a wait for a lock or a context a second or less, and
	// must see what it bounds before that is over.
	limitsAreShort whyAlone = "it must see what a short limit soon ends"
	// It creates roles, which every database of the server shares.
	changesRoles whyAlone = "it changes the roles of the whole server"
)

// alone says that the test runs with no other beside it, and why, which its
// log has.
func alone(t *testing.T, why whyAlone) {
	t.Helper()
	t.Log("runs alone:", why)
}

// The server that the tests running at once share takes the connections they
// may have open together: of each, an app's pool and the test's own beside
// it, at most 24 (newSignedWorld) and 8 (openPool).
func TestTheServerHasAConnectionForEachParallelTest(t *testing.T) {
	t.Parallel()
	atOnce, err := strconv.Atoi(flag.Lookup("test.parallel").Value.String())
	if err != nil {
		t.Fatal(err)
	}
	var limit int
	if err := openPool(t, pgtest.NewDatabase(t)).QueryRow(pgtest.Soon(t), "SELECT current_setting('max_connections')::int").Scan(&limit); err != nil {
		t.Fatal(err)
	}
	if most := atOnce * (24 + 8); limit <= most {
		t.Errorf("the server takes %d connections; want more than the %d that %d tests at once may open", limit, most, atOnce)
	}
}
