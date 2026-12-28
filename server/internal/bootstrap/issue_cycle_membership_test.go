package bootstrap

import (
	"net/http"
	"reflect"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// The app puts work items in Web's cycles through their own field (M6 P3a
// spec 2.3, 2.4, R4, R5): bob creates one in Sprint, its row and its
// activity's, the creation's then the cycle's, his at the creation's
// moment; he moves it to Next, the row of Sprint left and one of Next made
// at the change's moment, the work item last changed by him then, one
// updated row of activity naming both; Next again changes nothing; null
// takes it out of Next, one deleted row; null again changes nothing. Out
// of a cycle that has since ended, or ended and been archived, a work item
// moves and is taken (R3): only the cycle joined is checked.
func TestWorkItemsJoinMoveAndLeaveCycles(t *testing.T) {
	t.Parallel()
	w := newIssueWorld(t)
	w.turnCyclesOn(t, w.web)
	now := time.Now()
	day := func(days int) string { return shanghaiDay(t, now, days) }
	sprint := w.newCycle(t, "alice", datesBody("Sprint", day(-1), day(1)))
	next := w.newCycle(t, "alice", datesBody("Next", day(2), day(5)))
	n := cycleNames{w: w, cycles: map[uuid.UUID]string{sprint: "Sprint", next: "Next"}, moments: map[string]string{}}
	path := "/api/v0/projects/" + w.web.String() + "/issues"
	item := w.joinWrite(t, "bob", http.MethodPost, path, `{"name":"Fix","cycle_id":"`+sprint.String()+`"}`, http.StatusCreated)
	if item.CycleID == nil || *item.CycleID != sprint {
		t.Fatalf("created in %v, want Sprint", item.CycleID)
	}
	n.moment("made", item.CreatedAt)
	wantRows(t, "rows after the creation", n.cycleRows(t, item.ID), []string{"Sprint made by bob at made"})
	created := []string{` created "-"→"-" -→- "created the work item" by bob at made`,
		`cycles created ""→"Sprint" -→Sprint "added cycle " by bob at made`}
	wantRows(t, "activity after the creation", n.cycleActivity(t, item.ID), created)

	itemPath := "/api/v0/issues/" + item.ID.String()
	moved := w.joinWrite(t, "bob", http.MethodPatch, itemPath, `{"cycle_id":"`+next.String()+`"}`, http.StatusOK)
	n.moment("moved", moved.UpdatedAt)
	if moved.CycleID == nil || *moved.CycleID != next || n.audit(t, item.ID) != "by bob at moved" {
		t.Fatalf("moved into %v, last changed %s; want Next, by bob at the move", moved.CycleID, n.audit(t, item.ID))
	}
	rows := []string{"Sprint made by bob at made, left by bob at moved, written at moved", "Next made by bob at moved"}
	wantRows(t, "rows after the move", n.cycleRows(t, item.ID), rows)
	activity := append(created, `cycles updated "Sprint"→"Next" Sprint→Next "updated cycle from " by bob at moved`)
	wantRows(t, "activity after the move", n.cycleActivity(t, item.ID), activity)

	w.joinWrite(t, "bob", http.MethodPatch, itemPath, `{"cycle_id":"`+next.String()+`"}`, http.StatusOK)
	wantRows(t, "rows after Next again", n.cycleRows(t, item.ID), rows)
	wantRows(t, "activity after Next again", n.cycleActivity(t, item.ID), activity)
	left := w.joinWrite(t, "alice", http.MethodPatch, itemPath, `{"cycle_id":null}`, http.StatusOK)
	n.moment("left", left.UpdatedAt)
	if left.CycleID != nil || n.audit(t, item.ID) != "by alice at left" {
		t.Fatalf("left into %v, last changed %s; want none, by alice", left.CycleID, n.audit(t, item.ID))
	}
	rows[1] = "Next made by bob at moved, left by alice at left, written at left"
	wantRows(t, "rows after leaving", n.cycleRows(t, item.ID), rows)
	activity = append(activity, `cycles deleted "Next"→"" Next→- "removed this work item from cycle " by alice at left`)
	wantRows(t, "activity after leaving", n.cycleActivity(t, item.ID), activity)
	w.joinWrite(t, "alice", http.MethodPatch, itemPath, `{"cycle_id":null}`, http.StatusOK)
	wantRows(t, "rows after null again", n.cycleRows(t, item.ID), rows)
	wantRows(t, "activity after null again", n.cycleActivity(t, item.ID), activity)
	if n.audit(t, item.ID) != "by alice at left" {
		t.Errorf("a change of nothing changed the work item: %s", n.audit(t, item.ID))
	}

	// Ended, and ended and archived: joined while open (the business clock
	// three weeks back), then left and moved out of on the clock of today.
	earlyAt := now.AddDate(0, 0, -21).Truncate(time.Microsecond)
	n.moment("early", earlyAt)
	early := newIssueRouteWithClock(t, w.pool, postgres.NewTxManager(w.pool, 2*time.Second), clockAt(earlyAt))
	ended := w.newCycle(t, "alice", datesBody("Ended", day(-25), day(-20)))
	shelved := w.newCycle(t, "alice", datesBody("Shelved", day(-19), day(-15)))
	n.cycles[ended], n.cycles[shelved] = "Ended", "Shelved"
	for _, out := range []struct {
		cycle uuid.UUID
		body  string
		want  *uuid.UUID
	}{{ended, `{"cycle_id":null}`, nil}, {shelved, `{"cycle_id":null}`, nil}, {ended, `{"cycle_id":"` + next.String() + `"}`, &next}} {
		id := w.newWorkItemIn(t, w.web, `{"name":"Old"}`)
		early.answerWithin(t, w.contract, http.MethodPatch, "/api/v0/issues/"+id.String(), w.ids["bob"], `{"cycle_id":"`+out.cycle.String()+`"}`,
			http.StatusOK)
		if out.cycle == shelved {
			w.send(t, "alice", http.MethodPost, "/api/v0/cycles/"+shelved.String()+"/archive", "", http.StatusOK)
		}
		got := w.joinWrite(t, "bob", http.MethodPatch, "/api/v0/issues/"+id.String(), out.body, http.StatusOK)
		n.moment("then", got.UpdatedAt)
		rows := []string{n.of(&out.cycle) + " made by bob at early, left by bob at then, written at then"}
		if out.want != nil {
			rows = append(rows, "Next made by bob at then")
		}
		if !reflect.DeepEqual(got.CycleID, out.want) {
			t.Errorf("out of %s with %s: in %v, want %v", n.of(&out.cycle), out.body, got.CycleID, out.want)
		}
		wantRows(t, "rows out of "+n.of(&out.cycle), n.cycleRows(t, id), rows)
	}
}

// issue.created ends its changes with the cycle the work item is created
// in, as with its labels; issue.updated's are the cycle's activity row,
// moved or left (M6 P3a spec 2.4), through the dispatcher in the write's
// transaction.
func TestIssueEventsCarryTheCycle(t *testing.T) {
	t.Parallel()
	w := newIssueWorld(t)
	w.turnCyclesOn(t, w.web)
	now := time.Now()
	day := func(days int) string { return shanghaiDay(t, now, days) }
	sprint := w.newCycle(t, "alice", datesBody("Sprint", day(-1), day(1)))
	next := w.newCycle(t, "alice", datesBody("Next", day(2), day(5)))
	var received []shared.Event
	var failure error
	route := issueEventRoute(t, w, clockAt(now), &received, &failure)
	var item joinedItem
	decodeAnswer(t, route.answerWithin(t, w.contract, http.MethodPost, "/api/v0/projects/"+w.web.String()+"/issues", w.ids["alice"],
		`{"name":"Fix","cycle_id":"`+sprint.String()+`"}`, http.StatusCreated), &item)
	path := "/api/v0/issues/" + item.ID.String()
	route.answerWithin(t, w.contract, http.MethodPatch, path, w.ids["alice"], `{"cycle_id":"`+next.String()+`"}`, http.StatusOK)
	route.answerWithin(t, w.contract, http.MethodPatch, path, w.ids["alice"], `{"cycle_id":null}`, http.StatusOK)
	if len(received) != 3 {
		t.Fatalf("events %+v, want the creation and two changes", received)
	}
	created := received[0].Changes
	if last := created[len(created)-1]; !reflect.DeepEqual(last, shared.Change{Field: "cycles", New: eventValue("Sprint"), NewID: &sprint}) {
		t.Errorf("issue.created's last change %+v, want Sprint", last)
	}
	for i, want := range []shared.Change{{Field: "cycles", Old: eventValue("Sprint"), New: eventValue("Next"), OldID: &sprint, NewID: &next},
		{Field: "cycles", Old: eventValue("Next"), New: eventValue(""), OldID: &next}} {
		if e := received[i+1]; e.Type != "issue.updated" || !reflect.DeepEqual(e.Changes, []shared.Change{want}) {
			t.Errorf("event %d: %s %+v, want issue.updated %+v", i+1, e.Type, e.Changes, want)
		}
	}
}

// A work item's cycle is its own write's (M6 P3a spec R7): walt, acme's
// admin and Web's guest who sees only his own work items (adminGuest),
// creates one in Sprint and takes it out, as any change of his own work
// item, while planning's writes are forbidden to him; alice's work item is
// hidden from him: issue.not_found, as for any field, not forbidden.
func TestOwnOnlyCallersChangeTheCycleOfTheirOwnWorkItems(t *testing.T) {
	t.Parallel()
	w := newIssueWorld(t)
	w.turnCyclesOn(t, w.web)
	sprint := w.newCycle(t, "alice", `{"name":"Sprint"}`)
	hers := w.newWorkItemIn(t, w.web, `{"name":"Hers"}`)
	w.adminGuest(t)
	his := w.joinWrite(t, "walt", http.MethodPost, "/api/v0/projects/"+w.web.String()+"/issues", `{"name":"His","cycle_id":"`+sprint.String()+`"}`,
		http.StatusCreated)
	if his.CycleID == nil || *his.CycleID != sprint {
		t.Fatalf("his work item in %v, want Sprint", his.CycleID)
	}
	if left := w.joinWrite(t, "walt", http.MethodPatch, "/api/v0/issues/"+his.ID.String(), `{"cycle_id":null}`, http.StatusOK); left.CycleID != nil {
		t.Errorf("his work item left into %v, want none", left.CycleID)
	}
	w.refusedCycle(t, "walt", w.web, `{"name":"His own"}`, http.StatusForbidden, "forbidden")
	answer := w.send(t, "walt", http.MethodPatch, "/api/v0/issues/"+hers.String(), `{"cycle_id":"`+sprint.String()+`"}`, http.StatusNotFound)
	if code := refusalOf(t, []byte(answer), false); code != "issue.not_found" {
		t.Errorf("walt's change of her work item's cycle = %s, want issue.not_found", answer)
	}
}
