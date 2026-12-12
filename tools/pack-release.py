"""Pack the release archives of make dist (M8 design §8.1, M8 P7a spec §2.8).

For each architecture given, <dist>/nerve_<version>_linux_<arch>.tar.gz holds exactly the four files of the directory
<dist>/nerve_<version>_linux_<arch>/ (nerve, LICENSE, NOTICE, THIRD_PARTY_NOTICES), in that order, under that top
directory. Every member is a regular file owned 0:0 with empty user and group names, nerve 0755 and the rest 0644,
whoever packs it: a runner's tar would write its own uid 1001 (re-119 m8), and GNU tar and bsdtar disagree. Then
<dist>/SHA256SUMS, one line "<sha256>  <archive>" an archive, as `sha256sum --strict -c` reads it (the smoke and
release.yml check it so: `shasum -a 256 -c` picks the algorithm by the digest's length, M8 P7a spec §2.11).
Python's standard library only; no claim that two builds give the same bytes (M8 design §8.1).

usage: python3 tools/pack-release.py <dist dir> <version> <arch>...   (make dist)
"""

import hashlib
import sys
import tarfile
from pathlib import Path

FILES = ("nerve", "LICENSE", "NOTICE", "THIRD_PARTY_NOTICES")


def fail(message):
    print(f"pack-release: {message}", file=sys.stderr)
    sys.exit(1)


def pack(dist, top):
    archive = dist / f"{top}.tar.gz"
    with tarfile.open(archive, "w:gz") as tar:
        for name in FILES:
            path = dist / top / name
            info = tar.gettarinfo(path, arcname=f"{top}/{name}")
            if not info.isfile():
                fail(f"{path} is not a regular file")
            info.uid = info.gid = 0
            info.uname = info.gname = ""
            info.mode = 0o755 if name == "nerve" else 0o644
            info.mtime = int(info.mtime)
            with path.open("rb") as data:
                tar.addfile(info, data)
    return archive


def main(args):
    if len(args) < 3:
        print(__doc__.strip().splitlines()[-1], file=sys.stderr)
        sys.exit(2)
    dist, version, arches = Path(args[0]), args[1], args[2:]
    sums = []
    for arch in arches:
        top = f"nerve_{version}_linux_{arch}"
        missing = [name for name in FILES if not (dist / top / name).is_file()]
        if missing:
            fail(f"{dist / top} lacks {', '.join(missing)}")
        archive = pack(dist, top)
        sums.append(f"{hashlib.sha256(archive.read_bytes()).hexdigest()}  {archive.name}\n")
        print(f"pack-release: {archive}")
    (dist / "SHA256SUMS").write_text("".join(sums))
    print(f"pack-release: {dist / 'SHA256SUMS'} ({len(sums)} archives)")


main(sys.argv[1:])
