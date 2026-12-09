package instance_test

import (
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/modules/instance"
)

// A build without the API document must not start (M8 P3b spec §2.7): New
// refuses a missing or empty one and builds the module with a document.
func TestNewRefusesAnEmptyAPIDocument(t *testing.T) {
	for _, tt := range []struct {
		name  string
		doc   []byte
		valid bool
	}{
		{"none", nil, false},
		{"empty", []byte{}, false},
		{"a document", []byte(`{"openapi":"3.1.0"}`), true},
	} {
		t.Run(tt.name, func(t *testing.T) {
			m, err := instance.New(instance.Deps{APIDocument: tt.doc})

			if built := err == nil && m != nil; built != tt.valid {
				t.Errorf("New with APIDocument %q = %v, %v; want a module: %v", tt.doc, m, err, tt.valid)
			}
		})
	}
}
