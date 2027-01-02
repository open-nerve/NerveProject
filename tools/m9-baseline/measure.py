"""M9 REST and delegated measurements. Run on Linux with a built server."""
import argparse
import concurrent.futures
import contextlib
import hashlib
import http.client
import json
import math
import os
from pathlib import Path
import platform
import secrets
import subprocess
import tempfile
import time
from urllib.parse import quote


def stats(values):
    ordered = sorted(values)
    return {f"p{p}": round(ordered[math.ceil(p * len(values) / 100) - 1], 3)
            for p in (50, 95)}


def verify_trials(series, trials):
    if set(series) != {"read", "page1", "page2", "patch", "comment"} or any(
            len(rows) != trials for rows in series.values()):
        raise ValueError("incomplete native REST trials")
    return sum(map(len, series.values()))


def isolated_env(port, password, root):
    # Never inherit an existing deployment's database, signing key, or storage.
    return {
        "PATH": os.environ["PATH"], "TZ": "UTC", "NERVE_ENV": "prod",
        "NERVE_DATABASE__URL": f"postgres://nerve:{password}@127.0.0.1:{port}/nerve?sslmode=disable",
        "NERVE_AUTH__JWT__PRIVATE_KEY_FILE": f"{root}/key.pem",
        "NERVE_FILES__LOCAL__ROOT": f"{root}/files",
        "NERVE_SERVER__ADDR": "127.0.0.1:0",
        "NERVE_SERVER__ADDR_FILE": f"{root}/addr",
        "NERVE_WEBHOOK__DELIVERY_ENABLED": "false",
    }


def report(**values):
    print(json.dumps(values, sort_keys=True), flush=True)


def wait_ready(check):
    for _ in range(300):
        if check():
            return
        time.sleep(0.1)
    raise TimeoutError("isolated service did not start")


@contextlib.contextmanager
def database():
    password = secrets.token_hex(24)
    cid = subprocess.check_output(
        ["docker", "run", "--rm", "-d", "--pull=never", "-e", "POSTGRES_USER=nerve",
         "-e", "POSTGRES_PASSWORD", "-p", "127.0.0.1::5432", "postgres:18.6"],
        env={**os.environ, "POSTGRES_PASSWORD": password}, text=True).strip()
    try:
        port = subprocess.check_output(["docker", "port", cid, "5432/tcp"], text=True)
        wait_ready(lambda: subprocess.run(
            ["docker", "exec", cid, "pg_isready", "-h", "127.0.0.1", "-U", "nerve"],
            stdout=subprocess.DEVNULL).returncode == 0)
        yield int(port.rsplit(":", 1)[1]), password
    finally:
        subprocess.run(["docker", "stop", cid], check=True, stdout=subprocess.DEVNULL)


class Client:
    def __init__(self, port):
        self.port = port
        self.http = http.client.HTTPConnection("127.0.0.1", port, timeout=20)
        self.headers = {"Content-Type": "application/json"}

    def request(self, path, data=None, method="GET", status=200):
        body = json.dumps(data).encode() if data is not None else None
        self.http.request(method, path, body, self.headers)
        response = self.http.getresponse()
        content = response.read()
        if response.status != status:
            raise RuntimeError(f"{method} {path.split('?')[0]}: expected HTTP {status}, got {response.status}")
        return content

    def api(self, suffix, data=None, method="GET", status=200):
        return json.loads(self.request("/api/v0/" + suffix, data, method, status))

    def create(self, suffix, data):
        return self.api(suffix, data, "POST", 201)


@contextlib.contextmanager
def start(binary, db_port, db_pass, enabled=False, legacy=False):
    with tempfile.TemporaryDirectory(prefix="nerve-m9-") as root:
        env = isolated_env(db_port, db_pass, root)
        if enabled:
            from protocol import registration, origin
            clients = Path(root, "clients.json")
            clients.write_text(json.dumps([registration]))
            env.update(NERVE_MCP__ENABLED="true", NERVE_MCP__PUBLIC_URL=origin,
                       NERVE_MCP__CLIENTS_FILE=str(clients))
        subprocess.run(["openssl", "genpkey", "-algorithm", "ed25519",
                        "-out", f"{root}/key.pem"], check=True)
        # Avoid printing secrets even if a subprocess rejects its configuration.
        opts = dict(env=env, cwd=root, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        subprocess.run([binary, "migrate", "up"], **opts, check=True)
        password, email = "Aa7!" + secrets.token_hex(24), "benchmark@example.org"
        subprocess.run([binary, "users", "create", "--email", email], **opts,
                       check=True, input=password + "\n", text=True)
        process = subprocess.Popen([binary, "serve"], **opts)
        client = None
        try:
            path = Path(root, "addr")
            wait_ready(lambda: path.exists() and path.stat().st_size or process.poll() is not None)
            if process.poll() is not None:
                raise RuntimeError(f"serve exited early ({process.returncode})")
            client = Client(int(path.read_text().rsplit(":", 1)[1]))
            client.request("/readyz")
            if not legacy:
                from protocol import verify
                verify(client, enabled)
            login = client.api("auth/login", {"email": email, "password": password}, "POST")
            client.headers["Authorization"] = "Bearer " + login["access_token"]
            client.workspace = client.create("workspaces", {"name": "Measured", "slug": "measured", "timezone": "UTC"})["id"]
            client.password = password
            yield client, process.pid, Path(root, "acquisitions")
        finally:
            if client is not None:
                client.http.close()
            process.terminate()
            try:
                process.wait(timeout=45)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()
                raise


def create_project(client, key):
    return client.create("workspaces/measured/projects", {"name": key, "identifier": key})["id"]


def add_issue(client, project, number):
    return client.create(f"projects/{project}/issues", {"name": f"Measured {number}"})["id"]


def memory(client, pid, assets):
    # K16-like host warmup. K16 itself uses the release image and a cgroup.
    project = create_project(client, "MEAS")
    issue = [add_issue(client, project, n) for n in range(3)][0]
    client.create(f"issues/{issue}/comments", {"comment_html": "<p>Measured.</p>"})
    files = sorted(p.relative_to(assets).as_posix() for p in assets.rglob("*") if p.is_file())
    if "index.html" not in files:
        raise ValueError("pass the web dist directory for this binary")
    guest = Client(client.port)
    for name in files:
        guest.request("/" if name == "index.html" else "/" + quote(name))
    guest.http.close()

    def read(route):
        peer = Client(client.port)
        peer.headers = client.headers
        peer.api(route)
        peer.http.close()

    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
        list(pool.map(read, ["workspaces", "workspaces/measured/recent-visits",
                             f"projects/{project}/issues", f"issues/{issue}",
                             f"issues/{issue}/activities", f"issues/{issue}/comments",
                             "workspaces/measured/notifications",
                             "workspaces/measured/notifications/unread-count"]))
    client.http.close()
    begin = time.monotonic()
    report(warmup="complete", assets=len(files), reads=8)
    for seconds in (60, 180, 600):
        time.sleep(max(0, begin + seconds - time.monotonic()))
        status = Path(f"/proc/{pid}/status").read_text().splitlines()
        kib = {key: int(line.split()[1]) for line in status
               if (key := line.split(":")[0]) in ("VmRSS", "RssAnon", "RssFile", "VmHWM")}
        report(idle_seconds=round(time.monotonic() - begin, 3), KiB=kib)


def sample(ms, loans):
    if loans is None:
        return {"ms": ms}
    if not loans:
        raise ValueError("missing PG connection measurements")
    return {"ms": ms, "acquires": len(loans), "round_trips": sum(c for c, _ in loans),
            "acquire_us": sum(ns for _, ns in loans) / 1000}


def workload(client, probe):
    # Interleave both projects so each page crosses a project boundary.
    projects = [create_project(client, key) for key in ("MEAS", "APP")]
    issues = [add_issue(client, projects[n % 2], n) for n in range(24)]
    warm, trials = 5, 25
    timings = {}
    for n in range(warm + trials):
        def run(op, *args):
            ident = f"m9-probe-{n}-{op}"
            client.headers["X-Request-ID"] = ident
            begin = time.perf_counter_ns()
            response = client.api(*args)
            elapsed = (time.perf_counter_ns() - begin) / 1e6
            if n >= warm:
                timings.setdefault(op, {})[ident] = elapsed
            return response

        issue = run("read", "workspaces/measured/issues/MEAS-1")
        if issue["id"] != issues[0]:
            raise ValueError("identifier")
        page = "workspaces/measured/issues?limit=12"
        first = run("page1", page)
        last = run("page2", page + "&cursor=" + quote(first["next_cursor"], safe=""))
        if any(p["total"] != 24 or len(p["data"]) != 12
               or {i["project_id"] for i in p["data"]} != set(projects) for p in (first, last)):
            raise ValueError("partial or single-project response")
        if last["next_cursor"] or {i["id"] for i in first["data"] + last["data"]} != set(issues):
            raise ValueError("pagination gap or duplicate")
        priority = "high" if n % 2 == 0 else "low"
        target = "issues/" + issues[0]
        updated = run("patch", target, {"priority": priority}, "PATCH")
        if updated["priority"] != priority or issue["priority"] == priority:
            raise ValueError("update")
        comment = run("comment", target + "/comments", {"comment_html": f"<p>Measured {n}</p>"}, "POST", 201)
        if not comment["id"]:
            raise ValueError("missing comment")
    loans = {}
    if probe:
        for row in probe.read_text().splitlines():
            ident, count, ns = row.split()
            loans.setdefault(ident, []).append((int(count), int(ns)))
    requests = verify_trials(timings, trials)
    measurements = {}
    for op, series in timings.items():
        measurements[op] = [sample(ms, loans.get(ident, []) if probe else None)
                            for ident, ms in series.items()]
    for op, a, b in (("both_pages", "page1", "page2"), ("both_writes", "patch", "comment")):
        measurements[op] = [{k: x[k] + y[k] for k in x}
                            for x, y in zip(measurements[a], measurements[b], strict=True)]
    # The first failed response or data check aborts the entire series. A partial
    # series, or a probe missing any of these requests, never produces a report.
    report(projects=2, issues=24, warmup=warm, trials=trials, requests=requests,
           failures=5 * trials - requests, probe=bool(probe))
    for op, series in measurements.items():
        keys = ("round_trips", "acquires", "acquire_us") if probe else ("ms",)
        report(action=op, **{key: stats([x[key] for x in series]) for key in keys})


def instrument(source, temp):
    # A disposable overlay leaves the source tree and production executable untouched.
    pg = source / "internal/platform/postgres"
    pool = (pg / "pool.go").read_text()
    needle = "pool, err := pgxpool.NewWithConfig(ctx, pc)"
    if pool.count(needle) != 1:
        raise RuntimeError("database factory changed; revalidate probe")
    replacement = temp / "pool.go"
    replacement.write_text(pool.replace(needle, "measurePool(pc)\n\t" + needle))
    overlay = temp / "overlay.json"
    overlay.write_text(json.dumps({"Replace": {
        str(pg / "pool.go"): str(replacement),
        str(pg / "m9probe.go"): str(Path(__file__).resolve().with_name("probe.go.in")),
    }}))
    output = temp / "nerve-measure"
    subprocess.run(["go", "build", f"-overlay={overlay}", "-trimpath", "-ldflags=-s -w",
                    "-o", output, "./cmd/nerve"], env={**os.environ, "CGO_ENABLED": "0"},
                   cwd=source, check=True)
    return output


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("binary", type=Path)
    parser.add_argument("mode", choices=["memory", "requests", "protocol", "revoke"])
    switch = parser.add_mutually_exclusive_group()
    switch.add_argument("--mcp", action="store_true", help="enable and check the isolated test issuer")
    switch.add_argument("--legacy", action="store_true", help="pre-M9 binary without the reserved protocol routes")
    parser.add_argument("--dist", type=Path, default=Path("server/internal/platform/webui/dist"))
    parser.add_argument("--source", type=Path, help="server source matching the binary, for a separate DB probe")
    args = parser.parse_args()
    if args.mode in ("protocol", "revoke") and not args.mcp:
        parser.error("delegated measurements require --mcp")
    exe = args.binary.resolve()
    report(mode=args.mode, mcp="absent" if args.legacy else "on" if args.mcp else "off",
           sha256=hashlib.sha256(exe.read_bytes()).hexdigest(),
           bytes=exe.stat().st_size, arch=platform.machine(), cpus=os.cpu_count(),
           version=subprocess.check_output([exe, "version"], text=True).strip())
    def run(binary, diagnostic=False):
        with database() as db:
            with start(binary, *db, args.mcp, args.legacy) as (client, pid, probe):
                if args.mode == "memory":
                    memory(client, pid, args.dist)
                elif args.mode == "requests":
                    workload(client, probe if diagnostic else None)
                else:
                    from protocol import delegated
                    delegated(client, probe if diagnostic else None, args.mode == "revoke")

    run(exe)
    if args.mode != "memory" and args.source:
        with tempfile.TemporaryDirectory(prefix="nerve-m9-probe-") as directory:
            binary = instrument(args.source.resolve(), Path(directory))
            run(binary, True)


if __name__ == "__main__":
    main()
