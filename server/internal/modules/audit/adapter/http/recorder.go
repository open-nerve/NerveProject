package httpadapter

import (
	"context"

	"github.com/open-nerve/NerveProject/server/internal/modules/audit/app"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver"
)

// RecordCallUseCase is app.RecordCall.
type RecordCallUseCase interface {
	Execute(ctx context.Context, in app.CallInput)
}

// Recorder is the call log's end of the platform's hook: it implements
// httpserver.CallRecorder (M8 P3a spec §2.7, R1).
type Recorder struct {
	record RecordCallUseCase
}

var _ httpserver.CallRecorder = Recorder{}

// NewRecorder returns the recorder that hands each call to record.
func NewRecorder(record RecordCallUseCase) Recorder {
	return Recorder{record: record}
}

// Record hands c to the use case as it is, on ctx, the context
// authentication left: which calls are kept, of whom, is the use case's
// and the domain's to tell, none of it here. It neither waits nor panics,
// as the use case does neither.
func (r Recorder) Record(ctx context.Context, c httpserver.Call) {
	r.record.Execute(ctx, app.CallInput{Method: c.Method, Pattern: c.Pattern, Path: c.Path, Status: c.Status, Duration: c.Duration,
		ClientIP: c.ClientIP, UserAgent: c.UserAgent, RequestID: c.RequestID})
}
