package bootstrap

import (
	"fmt"
	"slices"
	"strings"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
)

// Every default the contract documents for a parameter has its cell, one
// for one (M7-M8-06.1; M8 P3b spec §2.8, R10): the contract's (operation,
// parameter, default) are stringDefaultCases' and limitDefaultCases',
// no more, no fewer, each a query's, each default as the contract writes
// it. A default the contract adds fails here until a cell holds it; so
// does a cell whose default the contract no longer documents, or
// documents otherwise. No app runs.
func TestEveryContractDefaultHasAServerCase(t *testing.T) {
	t.Parallel()
	var documented []string
	for _, op := range apitest.Load(t).Operations() {
		for _, d := range op.Defaults() {
			documented = append(documented, fmt.Sprintf("%s %s %s=%v", op.ID, d.In, d.Name, d.Value))
		}
	}
	var held []string
	for _, c := range stringDefaultCases {
		held = append(held, c.key())
	}
	for _, c := range limitDefaultCases {
		held = append(held, c.key())
	}
	slices.Sort(documented)
	slices.Sort(held)
	if !slices.Equal(documented, held) {
		t.Errorf("the contract documents, and no cell holds:\n\t%s\na cell holds, and the contract does not so document:\n\t%s\nwant each default held once (%d documented, %d held)",
			strings.Join(notIn(documented, held), "\n\t"), strings.Join(notIn(held, documented), "\n\t"), len(documented), len(held))
	}
}

// key is c as TestEveryContractDefaultHasAServerCase compares it with the
// contract's: a cell leaves a query's parameter out.
func (c contractDefault) key() string { return c.op + " query " + c.param + "=" + c.value }

// notIn are the entries of a that b does not have.
func notIn(a, b []string) []string {
	return slices.DeleteFunc(slices.Clone(a), func(s string) bool { return slices.Contains(b, s) })
}
