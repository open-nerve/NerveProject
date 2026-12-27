package app

import (
	"reflect"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset/domain"
)

// A new asset is placed on the whole of the host its owner resolved, and its
// host is read back from the row the same.
func TestAPlacementKeepsItsHost(t *testing.T) {
	h := Host{Scope: domain.Scope{Kind: domain.ScopeIssue, ID: uuid.NewV7()}}
	host := reflect.ValueOf(&h).Elem()
	for n := range host.NumField() {
		if id, ok := host.Field(n).Addr().Interface().(*uuid.UUID); ok {
			*id = uuid.NewV7()
		}
	}
	p := h.placement(uuid.NewV7())
	if hostOf(p) != h {
		t.Errorf("the host of its placement is %+v; want %+v", hostOf(p), h)
	}
	for n := range reflect.TypeFor[domain.Placement]().NumField() {
		if reflect.ValueOf(p).Field(n).IsZero() {
			t.Errorf("the placement on a host has no %s", reflect.TypeFor[domain.Placement]().Field(n).Name)
		}
	}
}
