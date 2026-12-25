package config

import (
	"os"
	"path/filepath"
	"testing"
	"testing/fstest"
)

// The loading tests' shared base, moved here from load_test.go as it was
// (M8 P7c spec §2.7): testBase holds config.yaml's keys with their defaults,
// embedded serves it with the given profiles, writeFile writes a file.

const testBase = `
server:
  addr: ":8080"
  read_header_timeout: 5s
  read_timeout: 30s
  write_timeout: 60s
  shutdown_timeout: 20s
  request_timeout: 15s
  max_body_bytes: 1048576
  addr_file: ""
  trusted_proxies: []
database:
  url: ""
  max_conns: 10
  auto_migrate: true
  commit_timeout: 2s
auth:
  signup_enabled: false
  access_token_ttl: 15m
  session_ttl: 720h
  refresh_deadline: 4s
  session_cleanup_interval: 1h
  jwt:
    private_key_file: ""
  password:
    argon2_memory_kib: 19456
    argon2_iterations: 2
    argon2_parallelism: 1
    max_concurrent_hashes: 4
    max_wait: 2s
ratelimit:
  ipv6_prefix_len: 64
  anonymous: {per_minute: 600, burst: 100}
  auth_failure: {per_minute: 60, burst: 60}
  authenticated: {per_minute: 1200, burst: 200}
  login_ip: {per_minute: 30, burst: 10}
  login_ip_email: {per_minute: 10, burst: 5}
  register_ip: {per_minute: 10, burst: 5}
  password_user: {per_minute: 5, burst: 5}
outbound:
  allow_cidrs: []
jobs: {default_workers: 10, periodic_workers: 2, webhook_workers: 5, shutdown_timeout: 10s}
workspace: {creation_enabled: true}
instance: {source_url: "https://github.com/open-nerve/NerveProject/tree/{commit}"}
cleanup:
  purge_after: 1440h
  purge_interval: 24h
  purge_batch: 1000
  expire_logs_interval: 1h
  expire_logs_batch: 1000
  expire_logs_budget: 30s
webhook: {delivery_enabled: true, retry_delays: [1m, 5m, 30m, 2h, 6h], disable_after: 24h, relink_interval: 10s, log_retention: 720h, max_per_workspace: 20}
audit: {retention: 720h}
issue:
  trim_versions_interval: 24h
  delete_batch: 1000
  delete_budget: 45s
  auto_archive_interval: 24h
  write_gate:
    per_project: 2
    max_wait: 2s
    max_queue: 64
  write_lock_timeout: 5s
planning:
  delete_batch: 1000
  delete_budget: 45s
  freeze_interval: 1h
notification:
  delete_batch: 1000
  delete_budget: 45s
navigation:
  delete_batch: 1000
  delete_budget: 45s
files:
  upload_ttl: 15m
  operation_timeout: 10s
  cleanup_interval: 1h
  cleanup_batch: 100
  cleanup_budget: 10s
  size_limit: 5242880
  driver: local
  local:
    root: ./data/files
  min_transfer_bytes_per_second: 131072
  transfer_grace: 15s
  transfer_idle_timeout: 30s
  max_transfer_duration: 15m
  max_concurrent_uploads: 16
  upload_rate: {per_minute: 60, burst: 20}
  max_concurrent_reads: 64
  read_rate: {per_minute: 1200, burst: 200}
log:
  level: info
  format: json
`

func embedded(profiles map[string]string) fstest.MapFS {
	fsys := fstest.MapFS{"config.yaml": {Data: []byte(testBase)}}
	for name, content := range profiles {
		fsys["config."+name+".yaml"] = &fstest.MapFile{Data: []byte(content)}
	}
	return fsys
}

func writeFile(t *testing.T, dir, name, content string) string {
	t.Helper()
	path := filepath.Join(dir, name)
	if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
		t.Fatal(err)
	}
	return path
}
