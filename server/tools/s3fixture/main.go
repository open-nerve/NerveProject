// s3fixture is a bounded, one-shot helper for owned loopback test services.
// It is built separately and is never imported by the nerve binary.
package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"regexp"
	"strings"
	"syscall"
	"time"
)

const envelopeLimit = 1 << 20

var errRequest = errors.New("invalid S3 fixture request")
var errOperation = errors.New("S3 fixture operation failed")

func main() {
	if err := run(context.Background(), os.Stdin, os.Stdout); err != nil {
		_, _ = fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func run(parent context.Context, input io.Reader, output io.Writer) error {
	ctx, cancel := context.WithTimeout(parent, 10*time.Second)
	defer cancel()
	stopIO := context.AfterFunc(ctx, func() {
		for _, stream := range []any{input, output} {
			if closer, ok := stream.(io.Closer); ok {
				_ = closer.Close()
			}
		}
	})
	defer stopIO()
	data, err := io.ReadAll(io.LimitReader(input, envelopeLimit+1))
	if err != nil || len(data) > envelopeLimit {
		return errRequest
	}
	r, err := decodeRequest(data)
	if err != nil {
		return errRequest
	}
	out, err := execute(ctx, r)
	if err != nil {
		return failure(err)
	}
	encoded, err := json.Marshal(out)
	if err != nil || len(encoded)+1 > envelopeLimit {
		return errOperation
	}
	_, err = output.Write(append(encoded, '\n'))
	if err != nil {
		return errOperation
	}
	return nil
}

var errorCode = regexp.MustCompile(`^[A-Za-z0-9]{1,64}$`)

// failure is errOperation with why, of what holds no address, no key and no
// other text of the service's: its status and error code, or that it did not
// answer in time, or the system's word for a connection that failed.
func failure(err error) error {
	var why []string
	var answer interface{ HTTPStatusCode() int }
	if errors.As(err, &answer) && answer.HTTPStatusCode() > 0 {
		why = append(why, fmt.Sprintf("status %d", answer.HTTPStatusCode()))
	}
	var refusal interface{ ErrorCode() string }
	if errors.As(err, &refusal) && errorCode.MatchString(refusal.ErrorCode()) {
		why = append(why, refusal.ErrorCode())
	}
	var system syscall.Errno
	if errors.As(err, &system) {
		why = append(why, system.Error())
	}
	if errors.Is(err, context.DeadlineExceeded) {
		why = append(why, "no answer in time")
	}
	if len(why) == 0 {
		return errOperation
	}
	return fmt.Errorf("%w: %s", errOperation, strings.Join(why, ", "))
}
