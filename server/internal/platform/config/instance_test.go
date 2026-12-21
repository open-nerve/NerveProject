package config

import "testing"

// sourceURL is config.yaml's instance.source_url, which testBase repeats
// (M8 P7c spec §2.7).
const sourceURL = "https://github.com/open-nerve/NerveProject/tree/{commit}"

// instance.source_url loads from config.yaml in every profile, and from YAML
// and the environment over it, the environment last (M8 P7c spec §2.7).
func TestInstanceSourceURLLoads(t *testing.T) {
	own := "https://git.example.org/me/nerve/src/commit/{commit}"
	for _, tt := range []struct {
		name, file string
		env        []string
		want       string
	}{
		{name: "default", want: sourceURL},
		{name: "YAML", file: "instance:\n  source_url: \"" + own + "\"\n", want: own},
		{name: "environment", env: []string{"NERVE_INSTANCE__SOURCE_URL=" + own}, want: own},
		{name: "the environment over YAML", file: "instance:\n  source_url: \"https://example.org/nerve\"\n",
			env: []string{"NERVE_INSTANCE__SOURCE_URL=" + own}, want: own},
	} {
		for _, profile := range []string{EnvDev, EnvTest, EnvProd} {
			t.Run(profile+"/"+tt.name, func(t *testing.T) {
				cfg, err := loadDelivery(profile, tt.file, tt.env...)
				if err != nil || cfg.Instance != (InstanceConfig{SourceURL: tt.want}) {
					t.Fatalf("Load() instance = %+v, %v; want source_url %q", cfg.Instance, err, tt.want)
				}
			})
		}
	}
}

// instance.source_url is checked at load (M8 P7c spec §2.7, R2): an http or
// https address with a host and no user info; {commit}, if it is there at
// all, at most once, only in the path, a whole segment, after at least two
// segments, the repository's address that GET /api/v0/instance falls back to
// when the commit is unknown. Each refusal names this key alone.
func TestInstanceSourceURLValidates(t *testing.T) {
	for _, tt := range []struct {
		name, value string
		want        string // the problem after "instance.source_url: "; empty when valid
	}{
		{name: "the default", value: sourceURL},
		{name: "no {commit}, answered as it is", value: "https://example.org/nerve"},
		{name: "http, a port and a trailing slash", value: "http://git.example.org:3000/me/nerve/src/commit/{commit}/"},
		{name: "a GitLab subgroup", value: "https://gitlab.example.com/group/sub/nerve/-/tree/{commit}"},
		{name: "empty", value: "", want: "is required"},
		{name: "ftp", value: "ftp://example.org/me/nerve/{commit}", want: `must be an http or https address, got scheme "ftp"`},
		{name: "no host", value: "https:///me/nerve/tree/{commit}", want: "must name a host"},
		{name: "a port without a host name", value: "https://:8080/a/b/{commit}", want: "must name a host"},
		{name: "user info", value: "https://me:secret@github.com/me/nerve/tree/{commit}",
			want: "must hold no user name or password: GET /api/v0/instance answers it to anyone"},
		{name: "{commit} twice", value: "https://github.com/me/nerve/tree/{commit}/{commit}", want: "holds {commit} 2 times, at most once"},
		{name: "{commit} in the host", value: "https://{commit}.example.org/me/nerve", want: "may hold {commit} only in its path"},
		{name: "{commit} in the query", value: "https://github.com/me/nerve?ref={commit}", want: "may hold {commit} only in its path"},
		{name: "{commit} not a whole segment", value: "https://github.com/me/nerve/tree/v{commit}",
			want: "must hold {commit} as a whole path segment, as in /tree/{commit}"},
		{name: "fewer than two segments before {commit}", value: "https://github.com/me/{commit}",
			want: "must have two path segments before {commit}: the address it falls back to while the commit is unknown, e.g. /<owner>/<repository>"},
	} {
		t.Run(tt.name, func(t *testing.T) {
			cfg := validConfig()
			cfg.Instance.SourceURL = tt.value
			err := cfg.validate()
			if tt.want == "" {
				if err != nil {
					t.Fatalf("validate() = %v, want nil", err)
				}
				return
			}
			if want := "instance.source_url: " + tt.want; err == nil || err.Error() != want {
				t.Fatalf("validate() = %v, want only %q", err, want)
			}
		})
	}
}
