package riveradapter

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"

	"github.com/riverqueue/river"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset/app"
)

const maxSweepOutput = 16 << 10

// kept tells whether result is one that a job's run of its kind may have kept.
type kept func(result app.SweepResult) bool

func ofCleanup(r app.SweepResult) bool {
	return r.Cursor.ValidCleanup() && r.Complete == (r.Cursor.Stage == app.StageDone)
}
func ofScope(r app.SweepResult) bool { return r.Cursor.ValidScope() }

// decodeOutput is what the job's last run kept in its row, false when it is
// the first.
func decodeOutput(metadata []byte, valid kept) (app.SweepResult, bool, error) {
	var result app.SweepResult
	if len(metadata) == 0 {
		return result, false, nil
	}
	var envelope struct {
		Output json.RawMessage `json:"output"`
	}
	if err := json.Unmarshal(metadata, &envelope); err != nil {
		return result, false, err
	}
	if bytes.Equal(bytes.TrimSpace(metadata), []byte("null")) {
		return result, false, errors.New("asset metadata is null")
	}
	if len(envelope.Output) == 0 {
		return result, false, nil
	}
	if len(envelope.Output) > maxSweepOutput {
		return result, false, errors.New("asset sweep output exceeds 16 KiB")
	}
	decoder := json.NewDecoder(bytes.NewReader(envelope.Output))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&result); err != nil {
		return result, false, err
	}
	if decoder.Decode(new(any)) != io.EOF {
		return result, false, errors.New("asset output has trailing data")
	}
	if err := validOutput(result, valid); err != nil {
		return result, false, err
	}
	return result, true, nil
}
func validOutput(r app.SweepResult, valid kept) error {
	if !valid(r) || r.Scanned < 0 || r.Removed < 0 || r.Failed < 0 {
		return errors.New("invalid asset sweep output")
	}
	return nil
}

// finishSweep keeps result in the job's row, whatever came of the run, and
// answers River: workErr, or a snooze that goes on at once.
func finishSweep(ctx context.Context, result app.SweepResult, workErr error, valid kept) error {
	if err := validOutput(result, valid); err != nil {
		return errors.Join(workErr, err)
	}
	raw, err := json.Marshal(result)
	if err != nil {
		return errors.Join(workErr, err)
	}
	if len(raw) > maxSweepOutput {
		return errors.Join(workErr, errors.New("asset sweep output exceeds 16 KiB"))
	}
	if err := river.RecordOutput(ctx, json.RawMessage(raw)); err != nil {
		return errors.Join(workErr, err)
	}
	if workErr != nil {
		return workErr
	}
	if !result.Complete {
		return river.JobSnooze(0)
	}
	return nil
}
