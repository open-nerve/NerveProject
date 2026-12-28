#!/bin/sh
# 发布物的冒烟（M8 设计 §8.7 作业 2、§15 B3；M8 P7a spec §2.11、K14）。release-build.yml 在两种 runner 上（ubuntu-24.04
# 跑 amd64、ubuntu-24.04-arm 跑 arm64）于 make dist、make image 之后跑它；本机：
#   make dist VERSION=<v> && make image ARCH=<arch> VERSION=<v> && sh deploy/smoke.sh dist <arch> <v> "$(git rev-parse HEAD)"
# 用法：sh deploy/smoke.sh <dist 目录> <amd64|arm64> <version> <commit>。POSIX sh（runner 的 sh 是 dash）。
# 依次四步，任一处不合即打印那一处、exit 1（参数不合 exit 2）：
#   package   SHA256SUMS 里这个包恰一行，以 sha256sum --strict -c 核得过（sha1 或格式不对的行即失败；shasum -a 256 -c 与
#             不带 --strict 的 Darwin sha256sum 都让 sha1 的行照过，M8 P7a T7 之后主控裁定）；python3 的 tarfile 读包：
#             恰 nerve、LICENSE、NOTICE、THIRD_PARTY_NOTICES 在顶层目录 nerve_<v>_linux_<arch>/ 里，普通文件，属 0:0、
#             用户名与组名空，nerve 0755、其余 0644；解到临时目录，python3 读 ELF 头：本架构的 e_machine，没有 PT_INTERP
#             与 PT_DYNAMIC（静态）。
#   postgres  镜像取 deploy/compose.yaml 里 db 的 image 一行（摘要只写在那里）；在冒烟自己的网络上起、别名 db，5432 另
#             发布到 127.0.0.1 的随机端口；pg_isready 等就绪；照 README 建角色，nerve 不以超级用户连：nerve 是两个库
#             （程序与镜像各一个）的所有者，nerve_app 属 nerve_runtime，不拥有任何东西。
#   program   “只配 Postgres 即可运行”：Linux 且本机架构相符时直接在主机上跑（库走发布的端口）；否则（本机 Apple 芯片）
#             挂进 deploy/Dockerfile 的同一个基础镜像、接在冒烟的网络上跑（spec R9），打印走了哪一条。环境只给
#             NERVE_ENV=prod、库地址、签名密钥（python3 写的 Ed25519 PKCS#8）、文件目录与 NERVE_SERVER__ADDR：nerve version
#             以“nerve <v> commit=<commit>”开头；照 README“安装（单个程序）”分用两个角色：migrate up 以 nerve，执行
#             runtime-grants.sql，此后以 nerve_app：users create（口令经 stdin）；serve 在 60 秒内 /readyz 200；
#             /api/v0/instance 的 version、commit 恰是参数；GET / 200、text/html（网页嵌在程序里）；nerve healthcheck
#             exit 0；SIGTERM 之后 45 秒内退出 0。
#   image     docker load 镜像档案；在跑任何容器之前核配置的 linux/<arch> 与 OCI 标签（version、revision 恰是参数，有
#             source），再核 User 65532:65532、NERVE_ENV=prod、有健康检查；/licenses（0755）恰三个文件、属 root、0644；
#             签名密钥照 README 与 compose 的话 chown 65532:65532、600 后只读挂入（Linux 上 sudo -n 可用时；Docker Desktop
#             的挂载不保留属主，改 0644 并打印，spec R9）；照 compose 限住（根文件系统只读、没有 capability、取不得新的
#             特权，只有文件目录是卷），一个角色 nerve，同一镜像跑 migrate up，再以镜像自己的 CMD 起 serve（端口只发布到
#             127.0.0.1）：
#             120 秒内 healthy，/api/v0/instance 与 GET / 同上，docker stop -t 45 之后退出码 0。
# 打印的每一行以“smoke: <步>: ”开头、接 ok 或 FAILED（检查运行的日志只摘这些行）。网络与容器都叫 nerve-smoke-<随机>[-…]，
# trap 只删这些与自己的临时目录；载入的镜像留着（就是 make image 建的那一个）。
# 要 docker、curl、tar、sha256sum、python3（两种 runner 与 macOS 都有；不用 file 与 openssl，re-119 o10）。

say() { printf '%s\n' "$3" | while IFS= read -r line; do printf 'smoke: %s: %s %s\n' "$1" "$2" "$line"; done; }
ok() { say "$1" ok "$2"; }
fail() { say "$1" FAILED "$2"; exit 1; }
# python3 的行已带 ok 或 FAILED，只加前缀
emit() { [ -z "$2" ] || printf '%s\n' "$2" | while IFS= read -r line; do printf 'smoke: %s: %s\n' "$1" "$line"; done; }

[ $# -eq 4 ] || { say args FAILED "usage: sh deploy/smoke.sh <dist dir> <amd64|arm64> <version> <commit>"; exit 2; }
arch=$2 v=$3 c=$4
case $arch in amd64 | arm64) ;; *) say args FAILED "arch '$arch', wanted amd64 or arm64"; exit 2 ;; esac
dist=$(cd "$1" 2> /dev/null && pwd) || { say args FAILED "no directory '$1'"; exit 2; }
here=$(cd "$(dirname "$0")" && pwd) || exit 2
tmp=$(mktemp -d) || { say args FAILED "mktemp -d"; exit 2; }

p='' serve_pid=''
cleanup() {
  st=$?
  [ -z "$serve_pid" ] || kill -KILL "$serve_pid" 2> /dev/null
  if [ -n "$p" ]; then
    ids=$(docker ps -aq --filter "name=$p" 2> /dev/null)
    [ -z "$ids" ] || docker rm -f -v $ids > /dev/null 2>&1
    docker network rm "$p" > /dev/null 2>&1
    lc=$(docker ps -aq --filter "name=$p" | wc -l | tr -d ' ')
    ln=$(docker network ls -q --filter "name=$p" | wc -l | tr -d ' ')
  fi
  rm -rf "$tmp"
  if [ "${lc:-0}${ln:-0}" = 00 ] && [ ! -e "$tmp" ]; then
    say cleanup ok "removed its containers, network ${p:-(none)} and temp dir; left 0 containers, 0 networks"
  else
    say cleanup FAILED "left ${lc:-?} containers and ${ln:-?} networks named $p, temp dir $tmp"
    st=1
  fi
  exit "$st"
}
trap cleanup EXIT
trap 'exit 130' HUP INT TERM

cat > "$tmp/smoke.py" << 'EOF'
import base64, json, os, secrets, socket, struct, sys, tarfile

FILES = ("nerve", "LICENSE", "NOTICE", "THIRD_PARTY_NOTICES")


def package(path, top):
    with tarfile.open(path, "r:gz") as tar:
        members = tar.getmembers()
    names, want = [m.name for m in members], [f"{top}/{name}" for name in FILES]
    if sorted(names) != sorted(want):
        return [f"FAILED members: {names}, wanted exactly {want}"]
    lines = [f"ok members: {', '.join(FILES)} under {top}/, nothing else"]
    mode = {m.name: 0o755 if m.name.endswith("/nerve") else 0o644 for m in members}
    checks = (
        ("type", [f"{m.name} is not a regular file" for m in members if not m.isreg()], "all regular files"),
        ("owner", [f"{m.name} is {m.uid}:{m.gid} {m.uname!r}:{m.gname!r}, wanted 0:0 with empty names"
                   for m in members if (m.uid, m.gid, m.uname, m.gname) != (0, 0, "", "")],
         "all 0:0 with empty user and group names"),
        ("mode", [f"{m.name} is {m.mode:04o}, wanted {mode[m.name]:04o}" for m in members if m.mode != mode[m.name]],
         "nerve 0755, the rest 0644"),
    )
    for check, bad, good in checks:
        if bad:
            return lines + [f"FAILED {check}: {line}" for line in bad]
        lines.append(f"ok {check}: {good}")
    return lines


def elf(path, arch):
    machine, name = {"amd64": 62, "arm64": 183}[arch], "/".join(path.split("/")[-2:])
    with open(path, "rb") as f:
        head = f.read(64)
        if len(head) < 64 or head[:4] != b"\x7fELF" or head[4] != 2 or head[5] != 1:
            return [f"FAILED elf: {name} is not a 64-bit little-endian ELF file"]
        e_type, e_machine = struct.unpack_from("<HH", head, 16)
        (phoff,) = struct.unpack_from("<Q", head, 32)
        phentsize, phnum = struct.unpack_from("<HH", head, 54)
        f.seek(phoff)
        table = f.read(phentsize * phnum)
    types = {struct.unpack_from("<I", table, i * phentsize)[0] for i in range(phnum)}
    found = [kind for number, kind in ((3, "PT_INTERP"), (2, "PT_DYNAMIC")) if number in types]
    if e_machine != machine:
        return [f"FAILED elf: {name} has e_machine {e_machine}, wanted {machine} ({arch})"]
    if found:
        return [f"FAILED elf: {name} has {' and '.join(found)}: not static"]
    return [f"ok elf: {name} is ELF64 LSB, e_type {e_type}, e_machine {e_machine} ({arch}), "
            f"{phnum} program headers, no PT_INTERP or PT_DYNAMIC: static"]


def licenses():
    want = ["licenses/LICENSE", "licenses/NOTICE", "licenses/THIRD_PARTY_NOTICES"]
    try:
        with tarfile.open(fileobj=sys.stdin.buffer, mode="r|") as tar:
            members = [(m.name, m.isreg(), m.mode, m.uid, m.gid) for m in tar]
    except tarfile.TarError as err:
        return [f"FAILED licenses: no tar stream from docker cp ({err})"]
    files = sorted(name for name, regular, *_ in members if regular)
    if files != want or any(not regular and name != "licenses" for name, regular, *_ in members):
        return [f"FAILED licenses: /licenses holds {sorted(name for name, *_ in members)}, wanted exactly {want}"]
    bad = [f"{name} {mode:04o} {uid}:{gid}" for name, regular, mode, uid, gid in members
           if (mode, uid, gid) != (0o644 if regular else 0o755, 0, 0)]
    if bad:
        return [f"FAILED licenses: wanted root's, the files 0644 in a 0755 directory: {', '.join(bad)}"]
    return ["ok licenses: /licenses (0755) holds exactly LICENSE, NOTICE and THIRD_PARTY_NOTICES, root's, 0644"]


def instance(body, version, commit):
    try:
        data = json.loads(body)
        got = (data["version"], data["commit"])
    except (ValueError, KeyError, TypeError):
        return [f"FAILED instance: {body[:200]!r}"]
    if got != (version, commit):
        return [f"FAILED instance: version {got[0]!r}, commit {got[1]!r}; wanted {version!r}, {commit!r}"]
    return [f"ok instance: version {version}, commit {commit}"]


def probes(text):
    try:
        log = json.loads(text) or []
    except ValueError:
        return [f"health log {text[:200]!r}"]
    last = (log[-1].get("Output") or "").strip() if log else ""
    return [f"{len(log)} probes, exit codes {[p.get('ExitCode') for p in log]}, last output {last[:200]!r}"]


def key(path):
    der = bytes.fromhex("302e020100300506032b657004220420") + os.urandom(32)
    with os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "w") as f:
        f.write("-----BEGIN PRIVATE KEY-----\n" + base64.b64encode(der).decode() + "\n-----END PRIVATE KEY-----\n")
    return []


def port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return [str(s.getsockname()[1])]


commands = {"package": package, "elf": elf, "licenses": licenses, "instance": instance, "probes": probes, "key": key,
            "port": port, "token": lambda n: [secrets.token_hex(int(n))],
            # the policy: 8-128 characters, an upper-case and a lower-case letter, a digit and a symbol
            "password": lambda: ["Smoke-1" + secrets.token_hex(12)]}
lines = commands[sys.argv[1]](*sys.argv[2:])
for line in lines:
    print(line)
sys.exit(1 if any(line.startswith("FAILED") for line in lines) else 0)
EOF
py() { python3 -I "$tmp/smoke.py" "$@"; }
have() { docker image inspect "$1" > /dev/null 2>&1; }
# 恰一个按 sha256 摘要固定的引用
pinned() {
  case $1 in *@sha256:*) ;; *) return 1 ;; esac
  d=${1##*@sha256:}
  case $d in *[!0-9a-f]*) return 1 ;; esac
  [ ${#d} -eq 64 ]
}
# 先取随机串、不空才拼名字：取不到时 p 仍空，trap 不会按光秃秃的 nerve-smoke- 删别的冒烟的容器（整审 M1）
t=$(py token 4) && [ -n "$t" ] || { say start FAILED "python3 gave no random name"; exit 2; }
p=nerve-smoke-$t
top=nerve_${v}_linux_$arch
# GET / 答 200 与 text/html：网页嵌在程序里（没嵌时每个页面都答 404 与一句提示，/readyz 与 /instance 照过；整审 M2）
page() {
  got=$(curl --noproxy '*' -sS -o /dev/null -w '%{http_code} %{content_type}' --max-time 5 "http://$addr/" 2>&1)
  case $got in '200 text/html' | '200 text/html;'*) ok "$1" "page: GET / -> $got" ;;
    *) fail "$1" "page: GET / -> '$got', wanted 200 text/html" ;; esac
}
say start ok "nerve $v commit=$c, linux/$arch, from $dist; network and containers $p"

# 1. package
[ -f "$dist/SHA256SUMS" ] || fail package "checksum: no SHA256SUMS in $dist"
[ -f "$dist/$top.tar.gz" ] || fail package "no $top.tar.gz in $dist"
pkg=$top.tar.gz awk 'NF == 2 && $2 == ENVIRON["pkg"]' "$dist/SHA256SUMS" > "$tmp/sums"
n=$(wc -l < "$tmp/sums" | tr -d ' ')
[ "$n" = 1 ] || fail package "checksum: SHA256SUMS has $n lines for $top.tar.gz, wanted 1"
out=$(cd "$dist" && sha256sum --strict -c "$tmp/sums" 2>&1) || fail package "checksum: sha256sum --strict -c: $out"
ok package "checksum: $out (sha256sum --strict -c on its one line of SHA256SUMS)"
out=$(py package "$dist/$top.tar.gz" "$top") || { emit package "$out"; exit 1; }
emit package "$out"
mkdir "$tmp/pkg" "$tmp/files" && out=$(tar -xzf "$dist/$top.tar.gz" -C "$tmp/pkg" 2>&1) || fail package "unpack: $out"
bin=$tmp/pkg/$top/nerve
out=$(py elf "$bin" "$arch") || { emit package "$out"; exit 1; }
emit package "$out"

# 2. postgres
pg=$(awk '/^services:/ { s = 1; next } s && /^[^ #]/ { s = 0 } s && /^  [^ #]/ { d = ($1 == "db:") }
  s && d && $1 == "image:" { n++; image = $2 } END { if (n == 1) print image; else exit 1 }' "$here/compose.yaml")
pinned "$pg" || fail postgres "image: deploy/compose.yaml's db service has image '$pg', wanted one pinned by @sha256:<64 hex>"
if have "$pg"; then how='already here'; else
  out=$(docker pull -q "$pg" 2>&1) || fail postgres "pull $pg: $out"
  how=pulled
fi
ok postgres "image: $pg (deploy/compose.yaml's db service; $how)"
out=$(docker network create "$p" 2>&1) || fail postgres "network create $p: $out"
pw=$(py token 16) apw=$(py token 16)
out=$(docker run -d --name "$p-db" --network "$p" --network-alias db -p 127.0.0.1::5432 \
  -e "POSTGRES_PASSWORD=$(py token 16)" "$pg" 2>&1) || fail postgres "docker run: $out"
t0=$(date +%s)
until docker exec "$p-db" pg_isready -q -h 127.0.0.1 -U postgres > /dev/null 2>&1; do
  [ $(($(date +%s) - t0)) -lt 60 ] || fail postgres "pg_isready: not ready within 60 s: $(docker logs --tail 5 "$p-db" 2>&1)"
  sleep 1
done
pgport=$(docker port "$p-db" 5432/tcp 2>&1 | head -n 1)
case $pgport in 127.0.0.1:*) ;; *) fail postgres "5432 published on '$pgport', wanted 127.0.0.1 only" ;; esac
out=$(docker exec "$p-db" psql -v ON_ERROR_STOP=1 -U postgres -c "CREATE ROLE nerve LOGIN PASSWORD '$pw'" \
  -c 'CREATE ROLE nerve_runtime NOLOGIN' -c "CREATE ROLE nerve_app LOGIN PASSWORD '$apw' IN ROLE nerve_runtime" \
  -c 'CREATE DATABASE nerve_program OWNER nerve' -c 'CREATE DATABASE nerve_image OWNER nerve' 2>&1) ||
  fail postgres "create roles and databases: $out"
ok postgres "ready after $(($(date +%s) - t0)) s as db on network $p, 5432 also on $pgport; databases nerve_program, nerve_image"
out=$(docker exec "$p-db" psql -U postgres -Atc "SELECT string_agg(rolname, ',' ORDER BY rolname) FROM pg_roles
  WHERE rolname LIKE 'nerve%' AND NOT (rolsuper OR rolcreaterole OR rolcreatedb OR rolreplication OR rolbypassrls)" 2>&1)
[ "$out" = nerve,nerve_app,nerve_runtime ] || fail postgres "roles: '$out' have no special rights, wanted nerve, nerve_app, nerve_runtime"
ok postgres "roles: nerve owns both databases, nerve_app is in nerve_runtime; none has a superuser's rights"

# 3. program
case $(uname -m) in x86_64 | amd64) machine=amd64 ;; aarch64 | arm64) machine=arm64 ;; *) machine=$(uname -m) ;; esac
pkey=$tmp/program-key.pem
py key "$pkey" || fail program "key: python3"
if [ "$(uname -s)" = Linux ] && [ "$machine" = "$arch" ]; then
  route=host dbhost=$pgport addr=127.0.0.1:$(py port)
  ok program "route: on this host ($(uname -s) $(uname -m)), Postgres on $pgport, serve on $addr"
else
  route=container dbhost=db:5432
  base=$(awk '$1 == "FROM" { n++; image = $2 } END { if (n == 1) print image; else exit 1 }' "$here/Dockerfile")
  pinned "$base" || fail program "route: deploy/Dockerfile's FROM is '$base', wanted one image pinned by @sha256:<64 hex>"
  if have "$base"; then how='already here'; else
    out=$(docker pull -q --platform "linux/$arch" "$base" 2>&1) || fail program "pull $base: $out"
    how=pulled
  fi
  chmod 0644 "$pkey"
  printf '%s\n' NERVE_ENV=prod NERVE_AUTH__JWT__PRIVATE_KEY_FILE=/run/secrets/nerve-signing-key \
    NERVE_FILES__LOCAL__ROOT=/home/nonroot/files NERVE_SERVER__ADDR=:8080 > "$tmp/program.env"
  ok program "route: mounted into deploy/Dockerfile's base image $base ($how) on network $p, Postgres as db: $(uname -s) $(
    uname -m) is not Linux $arch (spec R9); the key mode 0644 (Docker Desktop's mounts keep no owner)"
fi
# 库的地址：以所有者连的只给迁移，其余都以 nerve_app 连
ourl="postgres://nerve:$pw@$dbhost/nerve_program?sslmode=disable"
purl="postgres://nerve_app:$apw@$dbhost/nerve_program?sslmode=disable"
# 一条 nerve 命令（stdin 照传），以 $purl 连库；-d：在后台起 serve
prog() {
  if [ "$route" = host ]; then
    if [ "$1" = -d ]; then
      shift
      env -i NERVE_ENV=prod "NERVE_DATABASE__URL=$purl" "NERVE_AUTH__JWT__PRIVATE_KEY_FILE=$pkey" \
        "NERVE_FILES__LOCAL__ROOT=$tmp/files" "NERVE_SERVER__ADDR=$addr" "$bin" "$@" > "$tmp/serve.log" 2>&1 &
      serve_pid=$!
      return 0
    fi
    env -i NERVE_ENV=prod "NERVE_DATABASE__URL=$purl" "NERVE_AUTH__JWT__PRIVATE_KEY_FILE=$pkey" \
      "NERVE_FILES__LOCAL__ROOT=$tmp/files" "NERVE_SERVER__ADDR=$addr" "$bin" "$@"
  elif [ "$1" = -d ]; then
    shift
    docker run -d --name "$p-program" -p 127.0.0.1::8080 --network "$p" --platform "linux/$arch" --entrypoint /nerve \
      -v "$bin:/nerve:ro" -v "$pkey:/run/secrets/nerve-signing-key:ro" --env-file "$tmp/program.env" -e "NERVE_DATABASE__URL=$purl" "$base" "$@"
  else
    docker run --rm -i --name "$p-program-$1" --network "$p" --platform "linux/$arch" --entrypoint /nerve \
      -v "$bin:/nerve:ro" -v "$pkey:/run/secrets/nerve-signing-key:ro" --env-file "$tmp/program.env" -e "NERVE_DATABASE__URL=$purl" "$base" "$@"
  fi
}
alive() {
  if [ "$route" = host ]; then kill -0 "$serve_pid" 2> /dev/null
  else [ "$(docker inspect -f '{{.State.Running}}' "$p-program" 2> /dev/null)" = true ]; fi
}
logs() { if [ "$route" = host ]; then tail -n 5 "$tmp/serve.log"; else docker logs --tail 5 "$p-program" 2>&1; fi; }
out=$(prog version < /dev/null 2> "$tmp/err") || fail program "version: exit $?: $out $(cat "$tmp/err")"
line=$(printf '%s\n' "$out" | head -n 1)
case $line in "nerve $v commit=$c" | "nerve $v commit=$c "*) ;; *) fail program "version: '$line', wanted 'nerve $v commit=$c ...'" ;; esac
ok program "version: $line"
out=$(purl=$ourl; prog migrate up < /dev/null 2>&1) || fail program "migrate up: exit $?: $(printf '%s\n' "$out" | tail -n 5)"
ok program "migrate up, as nerve: $(printf '%s\n' "$out" | tail -n 1 | cut -c1-160)"
out=$(docker exec -i "$p-db" psql -v ON_ERROR_STOP=1 -U nerve -d nerve_program < "$here/runtime-grants.sql" 2>&1) ||
  fail program "runtime-grants.sql: $out"
ok program "runtime-grants.sql: as nerve; from here on nerve runs as nerve_app"
out=$(py password | prog users create --email smoke@example.test 2>&1) ||
  fail program "users create: exit $?: $(printf '%s\n' "$out" | tail -n 5)"
ok program "users create: smoke@example.test (the password on stdin): $(printf '%s\n' "$out" | tail -n 1 | cut -c1-160)"
prog -d serve > "$tmp/serve.out" 2>&1 < /dev/null || fail program "serve: $(cat "$tmp/serve.out")"
[ "$route" = host ] || addr=$(docker port "$p-program" 8080/tcp 2>&1 | head -n 1)
case $addr in 127.0.0.1:*) ;; *) fail program "serve: published on '$addr', wanted 127.0.0.1 only" ;; esac
t0=$(date +%s)
until [ "$(curl --noproxy '*' -s -o /dev/null -w '%{http_code}' --max-time 2 "http://$addr/readyz")" = 200 ]; do
  alive || fail program "serve: exited before /readyz answered 200: $(logs)"
  [ $(($(date +%s) - t0)) -lt 60 ] || fail program "readyz: not 200 within 60 s: $(logs)"
  sleep 1
done
ok program "readyz: 200 after $(($(date +%s) - t0)) s on $addr"
body=$(curl --noproxy '*' -sS --max-time 5 "http://$addr/api/v0/instance" 2>&1) || fail program "instance: curl: $body"
out=$(py instance "$body" "$v" "$c") || { emit program "$out"; exit 1; }
emit program "$out"
page program
if [ "$route" = host ]; then out=$(prog healthcheck < /dev/null 2>&1); else
  out=$(docker exec "$p-program" /nerve healthcheck 2>&1); fi || fail program "healthcheck: exit $?: $out"
ok program "healthcheck: nerve healthcheck exit 0"
t0=$(date +%s)
if [ "$route" = host ]; then
  kill -TERM "$serve_pid"
  # 看门狗：45 秒之后 SIGKILL；先退出了就由下面的 kill 停掉它，它的 trap 连同 sleep 一起停（不留孤儿进程）
  (trap 'kill "$nap" 2> /dev/null; exit 0' TERM; sleep 45 & nap=$!; wait "$nap" && kill -KILL "$serve_pid") > /dev/null 2>&1 &
  dog=$!
  wait "$serve_pid" 2> /dev/null
  code=$?
  kill "$dog" 2> /dev/null
  serve_pid=''
else
  out=$(docker stop -t 45 "$p-program" 2>&1) || fail program "stop: docker stop: $out"
  code=$(docker inspect -f '{{.State.ExitCode}}' "$p-program" 2>&1)
fi
took=$(($(date +%s) - t0))
[ "$code" = 0 ] || fail program "stop: SIGTERM -> exit $code after $took s (45 s at most): $(logs)"
ok program "stop: SIGTERM -> exit 0 after $took s"

# 4. image
img=nerve:$v-$arch
[ -f "$dist/$top.image.tar" ] || fail image "no $top.image.tar in $dist"
out=$(docker load -i "$dist/$top.image.tar" 2>&1) || fail image "load: $out"
case $out in *"Loaded image: $img"*) ;; *) fail image "load: $out (wanted Loaded image: $img)" ;; esac
ok image "load: $img from $top.image.tar"
info=$(docker image inspect -f '{{.Os}}/{{.Architecture}}' "$img" 2>&1)
[ "$info" = "linux/$arch" ] || fail image "platform: $info, wanted linux/$arch"
ok image "platform: $info"
# OCI 标签：version、revision 恰是参数（程序与 /instance 报的也是它们），source 在（GHCR 以它关联仓库；整审 M3）
label() { docker image inspect -f "{{index .Config.Labels \"org.opencontainers.image.$1\"}}" "$img" 2>&1; }
[ "$(label version)" = "$v" ] || fail image "labels: org.opencontainers.image.version is '$(label version)', wanted '$v'"
[ "$(label revision)" = "$c" ] || fail image "labels: org.opencontainers.image.revision is '$(label revision)', wanted '$c'"
src=$(label source) && [ -n "$src" ] || fail image "labels: no org.opencontainers.image.source"
ok image "labels: org.opencontainers.image.version $v, revision $c, source $src"
info=$(docker image inspect -f '{{.Config.User}}' "$img" 2>&1)
[ "$info" = 65532:65532 ] || fail image "user: '$info', wanted 65532:65532"
ok image "user: $info"
docker image inspect -f '{{range .Config.Env}}{{println .}}{{end}}' "$img" 2>&1 |
  awk '$0 == "NERVE_ENV=prod" { found = 1 } END { exit !found }' || fail image "env: no NERVE_ENV=prod"
ok image "env: NERVE_ENV=prod"
info=$(docker image inspect -f '{{if .Config.Healthcheck}}{{json .Config.Healthcheck.Test}}{{end}}' "$img" 2>&1)
case $info in '' | null | '["NONE"]') fail image "healthcheck: none ('$info')" ;; esac
ok image "healthcheck: $info"
out=$(docker create --name "$p-licenses" "$img" 2>&1) || fail image "licenses: docker create: $out"
out=$(docker cp "$p-licenses:/licenses" - 2> "$tmp/err" | py licenses)
code=$?
docker rm -f "$p-licenses" > /dev/null 2>&1
emit image "$out"
[ "$code" = 0 ] || fail image "licenses: docker cp: $(cat "$tmp/err")"
ikey=$tmp/image-key.pem
py key "$ikey" || fail image "key: python3"
if [ "$(uname -s)" = Linux ] && sudo -n true 2> /dev/null; then
  out=$(sudo -n chown 65532:65532 "$ikey" 2>&1) || fail image "key: sudo -n chown 65532:65532: $out"
  ok image "key: chown 65532:65532, mode 600, mounted read-only (as README and deploy/compose.yaml say)"
else
  chmod 0644 "$ikey"
  why="Docker Desktop's mounts keep no owner"
  [ "$(uname -s)" != Linux ] || why='no sudo -n here'
  ok image "key: mode 0644, not chown 65532:65532 + 600: $why (spec R9)"
fi
iurl="postgres://nerve:$pw@db:5432/nerve_image?sslmode=disable"
# 与 deploy/compose.yaml 给 migrate、nerve 的相同；文件目录是匿名卷，docker rm -v 时一起删掉
limits='--read-only --cap-drop=ALL --security-opt=no-new-privileges:true'
ok image "limits: $limits (as deploy/compose.yaml has them)"
out=$(docker run --rm --name "$p-image-migrate" $limits --network "$p" -e "NERVE_DATABASE__URL=$iurl" \
  -e NERVE_AUTH__JWT__PRIVATE_KEY_FILE=/run/secrets/nerve-signing-key -v "$ikey:/run/secrets/nerve-signing-key:ro" \
  "$img" migrate up 2>&1) || fail image "migrate up: exit $?: $(printf '%s\n' "$out" | tail -n 5)"
ok image "migrate up: $(printf '%s\n' "$out" | tail -n 1 | cut -c1-160)"
out=$(docker run -d --name "$p-image" $limits -v /var/lib/nerve/files -p 127.0.0.1::8080 --network "$p" -e "NERVE_DATABASE__URL=$iurl" \
  -e NERVE_AUTH__JWT__PRIVATE_KEY_FILE=/run/secrets/nerve-signing-key -v "$ikey:/run/secrets/nerve-signing-key:ro" \
  "$img" 2>&1) || fail image "serve: docker run: $out"
probes() { py probes "$(docker inspect -f '{{json .State.Health.Log}}' "$p-image" 2>&1)"; }
t0=$(date +%s)
while :; do
  state=$(docker inspect -f '{{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{end}}' "$p-image" 2>&1)
  case $state in
    'running healthy') break ;;
    'running starting') [ $(($(date +%s) - t0)) -lt 120 ] || fail image "healthy: still starting after 120 s; $(probes)" ;;
    *) fail image "healthy: state '$state'; $(probes); $(docker logs --tail 5 "$p-image" 2>&1)" ;;
  esac
  sleep 1
done
ok image "healthy: after $(($(date +%s) - t0)) s; $(probes)"
addr=$(docker port "$p-image" 8080/tcp 2>&1 | head -n 1)
case $addr in 127.0.0.1:*) ;; *) fail image "serve: published on '$addr', wanted 127.0.0.1 only" ;; esac
body=$(curl --noproxy '*' -sS --max-time 5 "http://$addr/api/v0/instance" 2>&1) || fail image "instance: curl: $body"
out=$(py instance "$body" "$v" "$c") || { emit image "$out"; exit 1; }
emit image "$out"
page image
t0=$(date +%s)
out=$(docker stop -t 45 "$p-image" 2>&1) || fail image "stop: docker stop: $out"
code=$(docker inspect -f '{{.State.ExitCode}}' "$p-image" 2>&1) took=$(($(date +%s) - t0))
[ "$code" = 0 ] || fail image "stop: exit code $code after $took s: $(docker logs --tail 5 "$p-image" 2>&1)"
ok image "stop: docker stop -t 45 -> exit code 0 after $took s"
say all ok "package, postgres, program ($route), image: nerve $v commit=$c on linux/$arch"
