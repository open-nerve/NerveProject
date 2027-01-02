package bootstrap

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"testing"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
	"github.com/open-nerve/NerveProject/server/internal/modules/planning"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

func TestMCPTransferEmpty(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	w.turnCyclesOn(t, w.web)
	w.endedCycle(t)
	d := e.delegateIssues(t, "alice", nil)
	d.tool(t, "manage_cycle", map[string]any{"project": "WEB", "action": "create", "name": "Next", "request_key": "next"}, "ok")
	source := planningRow(t, d, "cycle", "Ended 0")
	target := planningRow(t, d, "cycle", "Next")
	for i, want := range []string{"ok", "unchanged"} {
		args := map[string]any{"source_cycle": source["ref"], "destination_cycle": target["ref"], "request_key": []string{"first", "second"}[i]}
		cont := d.approved(t, "transfer_cycle", args)
		result := d.tool(t, "continue_operation", cont, want)
		if result["moved"] != float64(0) || result["snapshot_changed"] != (i == 0) {
			t.Fatal("zero rollover incorrectly counted")
		}
		d.tool(t, "continue_operation", cont, want)
	}
}

func TestMCPTransferWholeRound(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	w.turnCyclesOn(t, w.web)
	src := w.draftCycleNamed(t, "Source")
	dst := w.draftCycleNamed(t, "Destination")
	for i := range 30 {
		w.newWorkItemIn(t, w.web, fmt.Sprintf(`{"name":"Work %d","cycle_id":%q}`, i, src))
	}
	w.newWorkItemIn(t, w.web, fmt.Sprintf(`{"name":"Done","state_id":%q,"cycle_id":%q}`, w.done, src))
	w.send(t, "alice", "PATCH", "/api/v0/cycles/"+src.String(), `{"start_date":"2001-01-03","end_date":"2001-01-11"}`, 200)
	d := e.delegateIssues(t, "alice", nil)
	from := planningRow(t, d, "cycle", "Source")
	to := planningRow(t, d, "cycle", "Destination")
	request := map[string]any{"source_cycle": from["ref"], "destination_cycle": to["ref"], "request_key": "whole"}
	verify := func(want int) {
		t.Helper()
		var frozen bool
		var active, remaining, activities int
		err := w.pool.QueryRow(t.Context(), `SELECT progress_snapshot IS NOT NULL,
 (SELECT count(*) FROM cycle_issues WHERE cycle_id=$2 AND deleted_at IS NULL),
 (SELECT count(*) FROM cycle_issues WHERE cycle_id=$1 AND deleted_at IS NULL),
 (SELECT count(*) FROM issue_activities WHERE field='cycles' AND old_value='Source' AND new_value='Destination')
 FROM cycles WHERE id=$1`, src, dst).Scan(&frozen, &active, &remaining, &activities)
		if err != nil || frozen != (want > 0) || active != want || remaining != 31-want || activities != want {
			t.Fatal("transfer postcondition", err, frozen, active, remaining, activities)
		}
	}
	pending := d.approved(t, "transfer_cycle", request)
	verify(0)
	done := d.tool(t, "continue_operation", pending, "ok")
	if done["moved"] != float64(30) || done["snapshot_changed"] != true {
		t.Fatal("whole round facts")
	}
	d.tool(t, "continue_operation", pending, "ok")
	d.tool(t, "transfer_cycle", request, "ok")
	verify(30)
}

func TestMCPTransferGuard(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	w.turnCyclesOn(t, w.web)
	src := w.endedCycle(t)
	dst := w.draftCycleNamed(t, "Next")
	c := e.composition
	// Construct the native clock before the module copies its dependencies.
	c.live.planning = planning.New(c.planningDeps(c.live.issue))
	ctx := shared.WithActor(t.Context(), shared.Actor{UserID: w.ids["alice"]})
	cmd := planning.PlanCommand{Workspace: w.acme, Project: w.web, Action: "transfer", ID: src, Other: dst}
	data, err := json.Marshal(cmd)
	if err != nil {
		t.Fatal(err)
	}
	step := mcp.NativeStep{Area: "planning", Payload: data, Workspace: w.acme, Project: w.web, Resource: src, Right: "P.transfer"}
	for _, midnight := range []bool{true, false} {
		before, err := c.live.planning.InspectPlan(ctx, cmd)
		if err != nil || !before.Freeze {
			t.Fatal("inspect before transfer", err)
		}
		step.Expected = before.Stamp
		protected, receipt := false, false
		_, err = c.applyPlanning(ctx, step, mcp.NativeHooks{Protect: func(context.Context, mcp.NativeImpact) error {
			protected = true
			if midnight {
				e.clock.Advance(24 * time.Hour)
			}
			return nil
		}, Receipt: func(context.Context, mcp.NativeReceipt) error {
			receipt = true
			return errors.New("reject receipt")
		}})
		if err == nil || !protected || receipt == midnight || midnight && !errors.Is(err, mcp.ErrOperationState) {
			t.Fatal("transaction fence", midnight, protected, receipt, err)
		}
		var frozen bool
		if err := w.pool.QueryRow(ctx, "SELECT progress_snapshot IS NOT NULL FROM cycles WHERE id=$1", src).Scan(&frozen); err != nil || frozen {
			t.Fatal("snapshot committed without receipt")
		}
	}
}

func TestMCPTransferRollbackAndObsoleteApproval(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	w.turnCyclesOn(t, w.web)
	src := w.draftCycleNamed(t, "Round")
	dst := w.draftCycleNamed(t, "Next")
	w.newWorkItemIn(t, w.web, fmt.Sprintf(`{"name":"Task","cycle_id":%q}`, src))
	w.send(t, "alice", "PATCH", "/api/v0/cycles/"+src.String(), `{"start_date":"2000-01-03","end_date":"2000-01-05"}`, 200)
	d := e.delegateIssues(t, "alice", nil)
	args := planArgs{"source_cycle": planningRow(t, d, "cycle", "Round")["ref"], "destination_cycle": planningRow(t, d, "cycle", "Next")["ref"], "request_key": "reject-move"}
	cont := d.approved(t, "transfer_cycle", args)
	if _, err := w.pool.Exec(t.Context(), fmt.Sprintf("ALTER TABLE cycle_issues ADD CONSTRAINT refused_target CHECK (cycle_id <> '%s')", dst)); err != nil {
		t.Fatal(err)
	}
	d.tool(t, "continue_operation", cont, "prepared")
	var moved int
	var frozen bool
	if err := w.pool.QueryRow(t.Context(), `SELECT progress_snapshot IS NOT NULL,(SELECT count(*) FROM cycle_issues WHERE cycle_id=$2) FROM cycles WHERE id=$1`, src, dst).Scan(&frozen, &moved); err != nil || frozen || moved != 0 {
		t.Fatal("transaction rollback", err)
	}
	if _, err := w.pool.Exec(t.Context(), "ALTER TABLE cycle_issues DROP CONSTRAINT refused_target"); err != nil {
		t.Fatal(err)
	}
	args["request_key"] = "obsolete"
	cont = d.approved(t, "transfer_cycle", args)
	w.send(t, "alice", "POST", "/api/v0/cycles/"+src.String()+"/transfer-issues", fmt.Sprintf(`{"target_cycle_id":%q}`, dst), 200)
	d.rejectPersonal(t, "continue_operation", cont)
}
