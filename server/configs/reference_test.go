package configs_test

import (
	"bytes"
	"encoding/json"
	"io/fs"
	"log/slog"
	"maps"
	"reflect"
	"slices"
	"strings"
	"testing"

	"github.com/knadh/koanf/parsers/yaml"

	"github.com/open-nerve/NerveProject/server/configs"
	"github.com/open-nerve/NerveProject/server/internal/platform/config"
)

// The configuration's keys live in three places that must agree (M8 P7b spec
// §2.3, M5-M8-02): the Config struct, the built-in config.yaml, which lists
// every key with its default (M8 design §8.3), and the effective configuration
// nerve serve logs at startup. config.Load's ErrorUnused stops a key that
// config.yaml has and the struct lacks; these tests stop a key the struct has
// and config.yaml or the log leaves out.

// TestConfigYAMLListsEveryKey checks that config.yaml lists exactly the
// struct's keys.
func TestConfigYAMLListsEveryKey(t *testing.T) {
	keys := structKeys()
	data, err := fs.ReadFile(configs.FS(), "config.yaml")
	if err != nil {
		t.Fatal(err)
	}
	values, err := yaml.Parser().Unmarshal(data)
	if err != nil {
		t.Fatalf("parse config.yaml: %v", err)
	}
	listed := map[string]bool{}
	flatten(values, "", listed)

	for _, k := range slices.Sorted(maps.Keys(keys)) {
		if !listed[k] {
			t.Errorf("%s: in the Config struct, not in config.yaml", k)
		}
	}
	for _, k := range slices.Sorted(maps.Keys(listed)) {
		if !keys[k] {
			t.Errorf("%s: in config.yaml, not in the Config struct", k)
		}
	}
	t.Logf("%d keys in the Config struct, %d in config.yaml", len(keys), len(listed))
}

// TestStartupLogNamesEveryKey checks the line bootstrap logs as
// "configuration loaded": it names every key once, as k or, for a secret or a
// path, as k_set, since LogValue logs only whether those are set. It also
// names env, the profile, and nothing else.
func TestStartupLogNamesEveryKey(t *testing.T) {
	cfg, err := config.Load(config.Sources{
		Embedded: configs.FS(),
		Environ:  []string{"NERVE_ENV=test", "NERVE_DATABASE__URL=postgres://from-env"},
	})
	if err != nil {
		t.Fatalf("Load() error = %v", err)
	}
	var line bytes.Buffer
	slog.New(slog.NewJSONHandler(&line, nil)).Info("configuration loaded", slog.Any("config", cfg))
	var record struct {
		Config map[string]any `json:"config"`
	}
	if err := json.Unmarshal(line.Bytes(), &record); err != nil {
		t.Fatalf("decode the log line %s: %v", line.Bytes(), err)
	}
	logged := map[string]bool{}
	flatten(record.Config, "", logged)

	keys := structKeys()
	for _, k := range slices.Sorted(maps.Keys(keys)) {
		switch {
		case logged[k] && logged[k+"_set"]:
			t.Errorf("%s: logged twice, as %s and as %s_set", k, k, k)
		case !logged[k] && !logged[k+"_set"]:
			t.Errorf("%s: not in the startup log, neither as %s nor as %s_set", k, k, k)
		}
	}
	if !logged["env"] {
		t.Error("env: not in the startup log")
	}
	for _, k := range slices.Sorted(maps.Keys(logged)) {
		if k != "env" && !keys[k] && !keys[strings.TrimSuffix(k, "_set")] {
			t.Errorf("%s: in the startup log, not a key of the Config struct", k)
		}
	}
	t.Logf("%d keys in the Config struct, %d names in the startup log (env included)", len(keys), len(logged))
}

// structKeys returns the full name of every key of config.Config, from the
// koanf tags: a struct of the config package is a section or a group, whose
// fields are keys under its name (ratelimit.anonymous.per_minute), or under
// the section's own when it is squashed into it; any other field, be it a
// scalar, a duration or a list, is one key. Fields tagged "-" (Env) or
// untagged are not keys.
func structKeys() map[string]bool {
	root := reflect.TypeFor[config.Config]()
	keys := map[string]bool{}
	var walk func(t reflect.Type, prefix string)
	walk = func(t reflect.Type, prefix string) {
		for i := range t.NumField() {
			field := t.Field(i)
			name := field.Tag.Get("koanf")
			if name == "" || name == "-" {
				continue
			}
			if name == ",squash" {
				walk(field.Type, prefix)
				continue
			}
			if field.Type.Kind() == reflect.Struct && field.Type.PkgPath() == root.PkgPath() {
				walk(field.Type, prefix+name+".")
				continue
			}
			keys[prefix+name] = true
		}
	}
	walk(root, "")
	return keys
}

// flatten adds to out the full name of every leaf of a nested map, as parsed
// from YAML or JSON: a non-empty map is a section or a group, anything else
// (a value or a list) one leaf.
func flatten(m map[string]any, prefix string, out map[string]bool) {
	for k, v := range m {
		if sub, ok := v.(map[string]any); ok && len(sub) > 0 {
			flatten(sub, prefix+k+".", out)
			continue
		}
		out[prefix+k] = true
	}
}
