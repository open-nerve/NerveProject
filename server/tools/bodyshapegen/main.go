// Command bodyshapegen writes the two tables by which the platform holds the
// requests of one module to its API description (M2 design 3.11), before the
// generated code reads them:
//
//   - the structure of the request bodies: for every operation with a JSON
//     request body, the schema's JSON types, properties, required properties,
//     additionalProperties and the string formats the generated code decodes
//     into Go types (the platform's bodyshape);
//   - the query parameters: for every operation that takes any, their names,
//     which of them repeat and which are booleans (the platform's paramshape).
//
// It reads the module's API description with oapi-codegen's own loader and
// the module's oapi-codegen configuration, so the formats follow the same
// type-mapping as server.gen.go, and a number generated as a Go type whose
// range the check does not cover fails the generation. make gen-go runs it
// for every module:
//
//	go -C server/tools run ./bodyshapegen -config <oapi-codegen.yaml> -bodies <bodyshape.gen.go> -params <paramshape.gen.go> <api/modules/m.yaml>
package main

import (
	"flag"
	"fmt"
	"os"
)

func main() {
	config := flag.String("config", "", "the module's oapi-codegen configuration")
	bodies := flag.String("bodies", "", "the Go file to write the request bodies' table to")
	params := flag.String("params", "", "the Go file to write the query parameters' table to")
	flag.Parse()
	if *config == "" || *bodies == "" || *params == "" || flag.NArg() != 1 {
		fmt.Fprintln(os.Stderr, "usage: bodyshapegen -config <oapi-codegen.yaml> -bodies <bodyshape.gen.go> -params <paramshape.gen.go> <module.yaml>")
		os.Exit(2)
	}
	for _, table := range []struct {
		generate func(specPath, configPath string) ([]byte, error)
		out      string
	}{{generate, *bodies}, {generateParams, *params}} {
		src, err := table.generate(flag.Arg(0), *config)
		if err != nil {
			fmt.Fprintf(os.Stderr, "bodyshapegen: %s: %v\n", flag.Arg(0), err)
			os.Exit(1)
		}
		if err := os.WriteFile(table.out, src, 0o644); err != nil { //nolint:gosec // generated source, committed: anyone may read it
			fmt.Fprintf(os.Stderr, "bodyshapegen: %v\n", err)
			os.Exit(1)
		}
	}
}
