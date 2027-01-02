package domain

import (
	"time"
	"uuid"
)

// Binding is the immutable identity of one authorization. Use the complete
// value for a reference, cursor, cache or operation. Names are never keys.
type Binding struct {
	User, Workspace, Connection, Grant uuid.UUID
	Version                            int64
	Client, Resource, Issuer           string
}

// Limit is the maximum for exactly one membership generation.
// No row means no membership. Future project opt-in must first persist
// a new, read-only row after checking the project creation boundary.
type Limit struct {
	Project uuid.UUID
	Epoch   int64
	OwnOnly bool
	Keys    Choices
}

type Delegation struct {
	Binding
	Expires    time.Time
	Epoch      int64
	ClientKeys Choices
	Projects   []Limit
}

type Current struct {
	Binding
	Active   bool
	Epoch    int64
	Projects []Limit
}

// Matches checks normal workspace grants only. A one-time workspace
// creation cannot reuse this path to access projects.
func (d Delegation) Matches(c Current, now time.Time) bool {
	return d.User != uuid.Nil() && d.Grant != uuid.Nil() && d.Workspace != uuid.Nil() && d.Connection != uuid.Nil() &&
		d.Client != "" && d.Resource != "" && d.Issuer != "" && d.Version > 0 && c.Active && c.Binding == d.Binding &&
		d.Epoch > 0 && d.Epoch == c.Epoch && !now.IsZero() && now.Before(d.Expires)
}

func indexLimits(ls []Limit) map[uuid.UUID]Limit {
	m := make(map[uuid.UUID]Limit, len(ls))
	for _, l := range ls {
		if _, duplicate := m[l.Project]; duplicate || l.Epoch <= 0 || l.Project == uuid.Nil() {
			return nil
		}
		m[l.Project] = l
	}
	return m
}

// Eligible yields inputs to native reads, in their original project order.
// The source of Current must apply the actual authorization rules and UI
// reachability on each target. It must not accept facts from the client.
func (d Delegation) Eligible(c Current, now time.Time, right string) []Limit {
	if !d.Matches(c, now) || !d.ClientKeys[right] || indexLimits(c.Projects) == nil {
		return nil
	}
	granted := indexLimits(d.Projects)
	var out []Limit
	for _, active := range c.Projects {
		l, ok := granted[active.Project]
		if !ok || active.Epoch != l.Epoch || !l.Keys[right] || !active.Keys[right] {
			continue
		}
		keys := Choices{}
		for k, yes := range l.Keys {
			if yes && d.ClientKeys[k] && active.Keys[k] {
				keys[k] = true
			}
		}
		out = append(out, Limit{Project: l.Project, Epoch: l.Epoch, OwnOnly: l.OwnOnly || active.OwnOnly, Keys: keys})
	}
	return out
}

// Within checks the row boundary after resolving a stable object or its
// parent. Aggregate reads must also constrain the underlying query.
func Within(ls []Limit, project uuid.UUID, createdByCaller bool) bool {
	if project == uuid.Nil() {
		return false
	}
	for _, l := range ls {
		if l.Project == project {
			return !l.OwnOnly || createdByCaller
		}
	}
	return false
}
