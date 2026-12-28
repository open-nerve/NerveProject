package bootstrap

import (
	"flag"
	"os"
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
// neither, and on a parallel one that holds a measured time under a limit,
// gives a request or a wait a second or less, or changes the server's roles
// or settings. It does not look for the rest, which needs alone as much:
//   - a request that by itself takes much of its limit;
//   - a limit of a second or less it does not know as one: of time.After, of
//     a deadline, in a variable;
//   - what the process has once: its environment, the default logger, its
//     count of goroutines, a port of a fixed number;
//   - what the server has once, read whole: pg_stat_activity or pg_locks with
//     no filter by database or backend, the count of connections.
//
// Nor does it see what has failed parallel tests and asks for care, not for
// alone:
//   - A job a request enqueues runs beside the test: one that then holds a
//     row the notifications' fan-out would lock, or reads what it writes,
//     waits for it first (waitForFanouts). What the app runs by itself it
//     does not run unless the test asks for it (idleSchedules).
//   - Dropping a database wakes every backend of the server, and one that
//     waits for a lock then reads as not waiting for a moment: a single
//     reading of a wait asks pg_locks (readRequestLock).
//   - A commit that notifies, as an insert of a job does, may wait for one in
//     another database: a wait for "any lock" may be that one. A probe names
//     the statement that waits (pgtest.WaitForStatementLockWaitBehind).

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
	os.Exit(checkAnsweredCodes(m.Run()))
}

// whyAlone is why a test runs alone.
type whyAlone string

const (
	// It holds how long something took under a limit, or measures it: the load
	// of other tests would count too.
	timesItself whyAlone = "it times what it tests"
	// It gives a request or a wait a second or less, and must see what that
	// bounds before it is over.
	limitsAreShort whyAlone = "it must see what a short limit soon ends"
	// One request of it does so much that a slow machine takes a good part of
	// the request timeout for it; with others beside it, all of it.
	takesMuchOfItsLimit whyAlone = "a request of it takes much of the request timeout"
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
// may have open together: of each, an app's pool (testConfig) and the test's
// own beside it (openPool).
func TestTheServerHasAConnectionForEachParallelTest(t *testing.T) {
	t.Parallel()
	atOnce, err := strconv.Atoi(flag.Lookup("test.parallel").Value.String())
	if err != nil {
		t.Fatal(err)
	}
	own := openPool(t, pgtest.NewDatabase(t))
	var limit int
	if err := own.QueryRow(pgtest.Soon(t), "SELECT current_setting('max_connections')::int").Scan(&limit); err != nil {
		t.Fatal(err)
	}
	if most := atOnce * int(testConfig(t, "", false).Database.MaxConns+own.Config().MaxConns); limit <= most {
		t.Errorf("the server takes %d connections; want more than the %d that %d tests at once may open", limit, most, atOnce)
	}
}
