"""P7 measurement client. Only ephemeral local HTTP, never follow redirects."""
import base64
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
import hashlib
import http.client
import json
import secrets
import threading
import time
from urllib.parse import parse_qs, urlencode, urlsplit

from measure import add_issue, create_project, report, sample, stats

origin = "https://measure.example.invalid"
callback = "https://client.example.invalid/callback"
version = "2026-07-28"
registration = {"client_id": "measurement", "client_name": "Measurement",
                "redirect_uris": [callback], "token_endpoint_auth_method": "none",
                "scopes": ["nerve.read", "nerve.collaborate", "nerve.delegate"]}
resource = origin + "/api/mcp"
warm, trials = 5, 25


def check_entry(status, header, enabled):
    expected = origin + "/.well-known/oauth-protected-resource/api/mcp"
    if enabled and status == 401 and expected in header:
        return
    if not enabled and status == 404 and not header:
        return
    raise ValueError("wrong MCP entry state")


def verify(client, enabled):
    client.http.request("POST", "/api/mcp", headers={"Host": urlsplit(origin).netloc})
    response = client.http.getresponse()
    response.read()
    check_entry(response.status, response.getheader("WWW-Authenticate", ""), enabled)
    report(verified_entry=response.status)


def decode(result):
    content = result["content"]
    if len(content) == 1 and content[0]["type"] == "text":
        answer = json.loads(content[0]["text"])
        if answer == result["structuredContent"]:
            return answer
    raise ValueError("text and structured result differ")


def complete(series, count):
    if not series or any(len(rows) != count for rows in series.values()):
        raise ValueError("incomplete operation")
    return sum(map(len, series.values()))


def ensure(ok, reason):
    if not ok:
        raise ValueError(reason)


class Peer:
    def __init__(self, client):
        self.http = http.client.HTTPConnection("127.0.0.1", client.port, timeout=20)
        self.owner = client
        self.cookie = ""
        self.seq = 0
        self.measurements = {}
        self.peer = {"Host": urlsplit(origin).netloc, "Origin": origin}

    def request(self, path, data=None, headers=None, status=(200,), op="", form=False, sync=None):
        h = {**self.peer, **(headers or {})}
        h["Content-Type"] = "application/x-www-form-urlencoded" if form else "application/json"
        if sync is not None:
            sync.wait(timeout=10)
        start = time.perf_counter_ns()
        body = (urlencode(data) if form else json.dumps(data)).encode() if data is not None else None
        self.http.request("GET" if data is None else "POST", path, body, h)
        r = self.http.getresponse()
        raw = r.read()
        ensure(r.status in status, f"{path.split('?')[0]} HTTP {r.status}")
        value = json.loads(raw) if raw and r.status != 303 else {}
        cost = (time.perf_counter_ns() - start) / 1e6
        if op:
            ident = r.getheader("X-Request-ID")
            ensure(ident, "missing request correlation")
            self.measurements.setdefault(op, []).append((ident, cost, len(body), len(raw)))
        return r, value, len(raw)

    def grant(self, read=False):
        state, verifier = secrets.token_urlsafe(32), secrets.token_urlsafe(32)
        challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
        req = {"state": state, "response_type": "code", "client_id": registration["client_id"],
               "redirect_uri": callback, "resource": resource, "scope": "nerve.read" if read else "nerve.delegate",
               "code_challenge_method": "S256", "code_challenge": challenge}
        res, _, _ = self.request("/api/oauth/authorize?" + urlencode(req),
                                 headers={"Cookie": self.cookie}, status=(303,))
        cookie = res.getheader("Set-Cookie")
        if cookie:
            self.cookie = cookie.split(";")[0]
        ui = urlsplit(res.getheader("Location"))
        ensure(ui.geturl().split("#")[0] == origin + "/settings/connections/authorize", "wrong consent origin")
        handle = parse_qs(ui.fragment)["request"][0]

        def manage(action, payload):
            headers = {**self.owner.headers, "Cookie": self.cookie}
            return self.request("/api/v0/me/consents" + action, payload, headers)[1]

        view = manage("", {"handle": handle})
        workspace = next(w for w in view["targets"] if w["id"] == self.owner.workspace)
        allowed = set(workspace["rights"])
        for p in workspace["projects"]:
            allowed.update(p["rights"])
        rights = [r for r in view["rights"] if r["key"] in allowed and
                  (not read or r["key"] in ("C.context", "R.issue"))]
        choice = {"workspace_id": self.owner.workspace, "all_projects": True, "projects": [],
                  "name": "Local measurement", "rights": [r["key"] for r in rights],
                  "keep_existing": False, "future_read": False, "persistent": False, "snapshot": view["snapshot"]}
        if view["existing"]:
            previous, = view["existing"]
            choice.update(replace_id=previous["id"], replace_version=previous["version"])
        interaction = {"handle": handle, "decision_token": view["decision_token"], "choice": choice}
        if any(r["elevated"] for r in rights):
            proof = manage("/verify", {**interaction, "password": self.owner.password})["proof"]
            interaction.update(proof=proof)
        target = urlsplit(manage("/decision", {**interaction, "allow": True})["redirect"])
        args = parse_qs(target.query)
        ensure(target.geturl().split("?")[0] == callback and args["state"] == [state]
               and args["iss"] == [origin], "wrong authorization binding")
        _, credentials, _ = self.request("/api/oauth/token",
            {"client_id": registration["client_id"], "resource": resource, "code": args["code"][0],
             "grant_type": "authorization_code", "redirect_uri": callback, "code_verifier": verifier}, form=True)
        ensure("refresh_token" not in credentials, "unexpected persistent credential")
        return credentials["access_token"]

    def rpc(self, token, method, params, op="", racing=False, sync=None):
        self.seq += 1
        headers = {"Accept": "application/json, text/event-stream", "MCP-Protocol-Version": version,
                   "Mcp-Method": method, "Authorization": "Bearer " + token}
        if method == "tools/call":
            headers["Mcp-Name"] = params["name"]
        meta = {"io.modelcontextprotocol/protocolVersion": version, "io.modelcontextprotocol/clientCapabilities": {}}
        request = {"jsonrpc": "2.0", "id": self.seq, "method": method, "params": {**params, "_meta": meta}}
        res, frame, size = self.request("/api/mcp", request, headers, (200, 401) if racing else (200,), op, sync=sync)
        if res.status == 401:
            return None, size
        ensure(frame.get("id") == self.seq and frame.get("jsonrpc") == "2.0"
               and "error" not in frame and frame["result"]["resultType"] == "complete", "invalid protocol response")
        return frame["result"], size

    def directory(self, token):
        discovery, _ = self.rpc(token, "server/discover", {})
        ensure(discovery["supportedVersions"][0] == version, "protocol mismatch")
        pages, cards, cursor = [], [], ""
        while True:
            out, n = self.rpc(token, "tools/list", {"cursor": cursor} if cursor else {})
            pages.append(n)
            cards.extend(out["tools"])
            cursor = out.get("nextCursor")
            ensure(len(pages) < 10 and len(out["tools"]) <= 12, "invalid tools page")
            if not cursor:
                break
        names = [r["name"] for r in cards]
        ensure(len(set(names)) == len(cards) and
               all(tool in names for tool in ("get_issue", "find_issues", "update_issue", "batch_update_issues",
                                               "get_brief", "get_operation")), "missing or duplicate tools")

        def size(obj):
            return len(json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode())

        report(edition=version, cards=len(cards), page_bytes=pages, total_bytes=sum(pages),
               parameter_schema_bytes=sum(size(r["inputSchema"]) for r in cards),
               largest_schema_bytes=max(size(r["inputSchema"]) for r in cards))

    def call(self, token, name, args, op, expected="ok"):
        response, _ = self.rpc(token, "tools/call", {"name": name, "arguments": args}, op)
        a = decode(response)
        ensure(a["status"] == expected, "unexpected " + name + " outcome")
        ensure(a["written"] == (name == "update_issue"), "wrong committed state")
        return a

    def summary(self, probe):
        loans = {}
        if probe:
            for line in probe.read_text().splitlines():
                ident, sends, elapsed = line.split()
                loans.setdefault(ident, []).append((int(sends), int(elapsed)))
        total = complete(self.measurements, warm + trials)
        report(warmup=warm, trials=trials, requests=total // (warm + trials) * trials, failures=0,
               projects=2, issues=24, probe=bool(probe))
        measurements = {}
        for op, rows in self.measurements.items():
            measurements[op] = [dict(sample(ms, loans.get(ident, []) if probe else None),
                                     request_bytes=request, response_bytes=response)
                                for ident, ms, request, response in rows[warm:]]
        if "page1" in measurements:
            pages = [items for name, items in measurements.items() if name.startswith("page")]
            measurements["both_pages"] = [
                {key: sum(one[key] for one in trial) for key in trial[0]} for trial in zip(*pages, strict=True)]
        for op, items in measurements.items():
            keys = ("round_trips", "acquires", "acquire_us") if probe else ("ms", "request_bytes", "response_bytes")
            report(action=op, **{key: stats([x[key] for x in items]) for key in keys})


def race(client, probe):
    reader, invalidator = Peer(client), Peer(client)
    outcomes = Counter()
    arguments = {"name": "get_issue", "arguments": {"issue": "MEAS-1"}}
    with ThreadPoolExecutor(max_workers=2) as pool:
        for n in range(warm + trials):
            # Start with a fresh, read-only grant each time. Stay below the
            # anonymous endpoint refill even on a fast host.
            time.sleep(0.55)
            token = reader.grant(read=True)
            gate = threading.Barrier(2)
            read = pool.submit(reader.rpc, token, "tools/call", arguments, "racing_read", True, gate)
            revoke = pool.submit(invalidator.request, "/api/oauth/revoke",
                {"client_id": registration["client_id"], "token": token}, op="revoke", form=True, sync=gate)
            revoke.result()
            result, _ = read.result()
            if result is not None:
                answer = decode(result)
                ensure(answer["status"] == "ok" and answer["data"]["name"] == "Measured 0", "unexpected race")
            after, _ = reader.rpc(token, "tools/call", arguments, "post_revoke", True)
            ensure(after is None, "access after revocation")
            if n >= warm:
                outcomes["challenge" if result is None else "completed_before_recheck"] += 1
    reader.measurements.update(invalidator.measurements)
    reader.summary(probe)
    report(concurrency=2, racing_read_outcomes=dict(outcomes), revoked_challenges=trials)
    reader.http.close()
    invalidator.http.close()


def delegated(client, probe, revoking):
    projects = [create_project(client, key) for key in ("MEAS", "APP")]
    issues = [add_issue(client, projects[n % 2], n) for n in range(24)]
    if revoking:
        race(client, probe)
        return
    p = Peer(client)
    token = p.grant()
    p.directory(token)
    batch = [f"MEAS-{i}" for i in range(1, 11)] + [f"APP-{i}" for i in range(1, 11)]
    for n in range(warm + trials):
        def call(name, args, op, expected="ok"):
            time.sleep(0.11)
            return p.call(token, name, args, op, expected)

        item = call("get_issue", {"issue": "MEAS-1"}, "read")["data"]
        ensure(item["name"] == "Measured 0" and item["key"] == "MEAS-1", "identifier")
        if n:
            ensure(item["comments"][0]["text"] == f"Measured {n-1}", "missing committed comment")
        names, page, args = set(), 0, {"filters": {"open": True}, "limit": 12}
        while True:
            page += 1
            answer = call("find_issues", args, f"page{page}")
            data = answer["data"]
            current = {i["name"] for i in data["items"]}
            ensure(data["total"] == 24 and 0 < len(current) == len(data["items"]) <= 12
                   and not names.intersection(current), "lost or duplicate item")
            names.update(current)
            if not data.get("cursor"):
                break
            ensure(answer["next"]["tool"] == "find_issues" and page < 24, "invalid pagination")
            args = answer["next"]["arguments"]
        ensure(names == {f"Measured {i}" for i in range(24)}, "pagination gap")
        summary = call("get_brief", {"focus": "overdue"}, "brief")["data"]
        ensure(summary["total"] == 0 and len(summary["projects"]) == 2, "brief")
        priority = "high" if n % 2 == 0 else "low"
        ensure(item["priority"] != priority, "no change")
        call("update_issue", {"issue": "MEAS-1", "request_key": f"patch-{n}",
             "changes": {"priority": priority}, "comment": f"Measured {n}"}, "update_comment")
        call("update_issue", {"issue": "APP-1", "request_key": f"single-{n}",
             "changes": {"priority": priority}}, "update")
        call("batch_update_issues", {"issues": batch, "changes": {"priority": "urgent"},
             "preview": True}, "preview20", "previewed")
    for issue in issues[:2]:
        ensure(client.api("issues/" + issue)["priority"] == "low", "preview wrote or update failed")
    p.summary(probe)
    p.http.close()
