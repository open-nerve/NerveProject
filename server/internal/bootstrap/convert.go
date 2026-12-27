package bootstrap

import "uuid"

// The values that cross from one module's port to another's: modules do not
// import each other, so where an implementation answers its own type, a few
// lines here convert it (M3 design 6.5), in a file by the module that asks
// (issue_ports.go, planning_ports.go and so on). A port whose names and types
// are the implementation's is that implementation, without an adapter; an
// adapter embeds the ports whose answers it hands over as they are.

// each are values, each converted by convert, in their order.
func each[A, B any](values []A, convert func(A) B) []B {
	out := make([]B, len(values))
	for i, v := range values {
		out[i] = convert(v)
	}
	return out
}

// converted are each of values, a read's answer; err is the read's.
func converted[A, B any](values []A, err error, convert func(A) B) ([]B, error) {
	if err != nil {
		return nil, err
	}
	return each(values, convert), nil
}

// convertedByID are values, a read's answer by id, each converted by convert;
// err is the read's.
func convertedByID[A, B any](values map[uuid.UUID]A, err error, convert func(A) B) (map[uuid.UUID]B, error) {
	if err != nil {
		return nil, err
	}
	out := make(map[uuid.UUID]B, len(values))
	for id, v := range values {
		out[id] = convert(v)
	}
	return out, nil
}
