package app

import (
	"strings"
	"time"
	"uuid"
)

// The destination is authenticated against the account, client, grant,
// workspace, version and membership epoch by Query.associated. An address for
// an update is unusable after a target or owner change, even within the TTL.
func destinationPurpose(action string, id uuid.UUID, target string) string {
	return "webhook-destination/" + action + "/" + id.String() + "/" + target
}

func (q Query) SealDestination(action string, id uuid.UUID, target, raw string) (string, time.Time) {
	expires := q.Now.Add(5 * time.Minute).Truncate(time.Second)
	if !q.Expires.IsZero() && q.Expires.Before(expires) {
		expires = q.Expires.Truncate(time.Second)
	}
	sealed := q.encodeUntil(destinationPurpose(action, id, target), []byte(raw), false, expires)
	if sealed == "" || target == "" || raw == "" || !expires.After(q.Now) {
		return "", time.Time{}
	}
	return "dest_" + sealed, expires
}
func (q Query) OpenDestination(ref, action string, id uuid.UUID, target string) (string, bool) {
	token, ok := strings.CutPrefix(ref, "dest_")
	if !ok || target == "" {
		return "", false
	}
	b, ok := q.decode(destinationPurpose(action, id, target), token, false)
	return string(b), ok
}
