package bootstrap

import (
	"context"
	"encoding/base64"
	"encoding/hex"
	"slices"
	"strings"
	"testing"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	workspacedomain "github.com/open-nerve/NerveProject/server/internal/modules/workspace/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

// tableRows is every table of the database, as the catalog lists them
// (pg_tables, the system's schemas left out), by its schema-qualified name,
// with its rows as row_to_json writes them, one a line, in the order of
// that text. No list is kept here: a table a later phase adds, or one no
// module owns, is in it. skip, when set, leaves out the tables it reports.
func tableRows(t *testing.T, pool *pgxpool.Pool, skip func(table string) bool) map[string]string {
	t.Helper()
	rows, err := pool.Query(pgtest.Soon(t), `SELECT format('%I.%I', schemaname, tablename) FROM pg_tables
		WHERE schemaname NOT IN ('pg_catalog', 'information_schema') ORDER BY 1`)
	if err != nil {
		t.Fatal(err)
	}
	tables, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		t.Fatal(err)
	}
	all := map[string]string{}
	for _, table := range tables {
		if skip != nil && skip(table) {
			continue
		}
		var text string
		if err := pool.QueryRow(pgtest.Soon(t), `SELECT coalesce(string_agg(t, E'\n' ORDER BY t), '')
			FROM (SELECT row_to_json(r)::text AS t FROM `+table+` r) s`).Scan(&text); err != nil {
			t.Fatalf("%s: %v", table, err)
		}
		all[table] = text
	}
	if len(all) == 0 {
		t.Fatal("the catalog lists no table: a check over it would see nothing")
	}
	return all
}

// writtenInTheBackground reports whether table is written on a schedule of
// its own: one of River's (river_job, river_leader, …), which the running
// apps' job clients write, or the call log, which the writer fills about a
// second after a request (M8 P3a spec R11), by its full name, as a prefix
// public.api_ would take api_tokens too. registrationRows separately
// includes the stable identity and payload of declared request jobs
// without this scheduling/progress noise.
func writtenInTheBackground(table string) bool {
	return strings.HasPrefix(table, "public.river_") || table == "public.api_activity_logs"
}

// The two checks over tableRows see a table no list names. In a table the
// test creates, a link's token written in any form expectNoTokenStored
// looks for is found (tokensIn), and a row written changes registrationRows.
// A token in one of River's tables is found too: registrationRows leaves
// them out, the token's check does not. The link is the one of
// TestTheInvitationMACIsTheDesigns, under the tests' key: its tag differs
// in the two base64 alphabets, so the tag in standard base64 is found by
// that form alone, not by the token's own 22 characters.
func TestTheRowChecksSeeEveryTable(t *testing.T) {
	t.Parallel()
	pool := openPool(t, pgtest.NewDatabase(t))
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := pool.Exec(context.Background(), sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	exec("CREATE TABLE scratch (note text, tag bytea)")
	id := uuid.MustParse("0199a2b4-0000-7000-8000-000000000001")
	link := invitationLink{id, invitationToken(t, id)}
	tag, _ := workspacedomain.ParseToken(link.token)
	standard := base64.RawStdEncoding.EncodeToString(tag[:])
	if standard == strings.TrimPrefix(link.token, "nrv_inv_") {
		t.Fatalf("the tag of %s is %s in both base64 alphabets: its standard form's row would find the token's own characters", id, standard)
	}
	before := registrationRows(t, pool)
	if found := tokensIn(t, tableRows(t, pool, nil), []invitationLink{link}); len(found) != 0 {
		t.Fatalf("before the token is written: %q, want nothing", found)
	}
	for _, tt := range []struct {
		name, table, sql string
		arg              any
	}{
		{"the token", "public.scratch", "INSERT INTO scratch (note) VALUES ($1)", link.token},
		{"its 22 characters", "public.scratch", "INSERT INTO scratch (note) VALUES ($1)", strings.TrimPrefix(link.token, "nrv_inv_")},
		{"its tag, a bytea", "public.scratch", "INSERT INTO scratch (tag) VALUES ($1)", tag[:]},
		{"its tag in standard base64", "public.scratch", "INSERT INTO scratch (note) VALUES ($1)", standard},
		{"its tag in hex", "public.scratch", "INSERT INTO scratch (note) VALUES ($1)", hex.EncodeToString(tag[:])},
		{"the token as a queue of River's", "public.river_queue", "INSERT INTO river_queue (name, updated_at) VALUES ($1, now())", link.token},
	} {
		exec("TRUNCATE scratch, river_queue")
		exec(tt.sql, tt.arg)
		found := tokensIn(t, tableRows(t, pool, nil), []invitationLink{link})
		if len(found) == 0 || !strings.HasPrefix(found[0], tt.table+" holds the token of "+id.String()) {
			t.Errorf("%s written into %s: %q, want it found there", tt.name, tt.table, found)
		}
	}
	exec("TRUNCATE river_queue")
	if registrationRows(t, pool) != before {
		t.Fatal("with scratch and River's queue empty again, registrationRows is not as it was")
	}
	exec("INSERT INTO scratch (note) VALUES ('a row')")
	if registrationRows(t, pool) == before {
		t.Error("a row written into scratch leaves registrationRows as it was")
	}
}

// The tables written in the background (M8 P3a spec §2.8, R11): River's, by
// their prefix, and the call log by its full name, which the writer fills
// about a second after the request. api_tokens, which a prefix public.api_
// would leave out too, and every other table are compared.
func TestTheBackgroundTablesAreRiversAndTheCallLog(t *testing.T) {
	t.Parallel()
	pool := openPool(t, pgtest.NewDatabase(t))
	var rivers []string
	if err := pool.QueryRow(pgtest.Soon(t), `SELECT coalesce(array_agg(format('%I.%I', schemaname, tablename) ORDER BY tablename), '{}')
		FROM pg_tables WHERE schemaname = 'public' AND starts_with(tablename, 'river_')`).Scan(&rivers); err != nil {
		t.Fatal(err)
	}
	all := tableRows(t, pool, nil)
	var got []string
	for table := range all {
		if writtenInTheBackground(table) {
			got = append(got, table)
		}
	}
	slices.Sort(got)
	want := slices.Sorted(slices.Values(append(rivers, "public.api_activity_logs")))
	if _, ok := all["public.api_tokens"]; !ok || !slices.Contains(rivers, "public.river_job") || !slices.Equal(got, want) {
		t.Errorf("written in the background: %v; want River's tables and the call log, %v (api_tokens a table: %v)", got, want, ok)
	}
}
