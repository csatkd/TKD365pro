"""Bounded, offline ZIP transport verification. Extract only fixed proof names."""
import hashlib
import io
import json
import os
from pathlib import Path
import re
import stat
import sys
import zipfile

PREFIXES = {
    "quick": "tkd365-quality-quick",
    "business": "tkd365-business-schema",
    "full": "tkd365-quality-full",
    "reception": "tkd365-g39-g40-g41-reception",
}
MIB = 1024 * 1024


def require(ok):
    if not ok:
        raise ValueError("archive boundary or integrity")


def read_archive(path):
    with os.fdopen(os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK), "rb") as f:
        s = os.fstat(f.fileno())
        require(stat.S_ISREG(s.st_mode) and 0 < s.st_size <= 64 * MIB)
        data = f.read(64 * MIB + 1)
        require(len(data) == s.st_size)
    return data


def main():
    root, target = map(Path, sys.argv[1:])
    request = json.load(sys.stdin)
    artifacts, files = request["artifacts"], request["files"]
    require(len(artifacts) == 4 and {a["name"] for a in artifacts} == set(PREFIXES.values()))
    require(0 < len(files) <= 100 and len(set(files)) == len(files))
    selected = {name: [] for name in PREFIXES}
    for path in files:
        prefix, member = path.split("/")
        require(prefix in PREFIXES and re.fullmatch(r"[a-z0-9-]+\.json", member))
        selected[prefix].append(member)
    archives = {}
    total = 0
    for a in artifacts:
        require(re.fullmatch(r"sha256:[a-f0-9]{64}", a["digest"]))
        data = read_archive(root / (a["name"] + ".zip"))
        total += len(data)
        require(total <= 128 * MIB)
        require("sha256:" + hashlib.sha256(data).hexdigest() == a["digest"])
        archives[a["name"]] = data
    results = []
    extracted = 0
    for prefix, name in PREFIXES.items():
        data = archives[name]
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            entries = z.infolist()
            require(0 < len(entries) <= 1500)
            require(sum(e.file_size for e in entries) <= 128 * MIB)
            seen = set()
            for e in entries:
                # Reject even unused entries with unsafe paths, ambiguous names or special types.
                p = e.orig_filename.rstrip("/")
                require(p and not p.startswith("/") and "\\" not in p and ":" not in p
                        and all(ord(c) >= 32 and ord(c) != 127 for c in p)
                        and all(v not in ("", ".", "..") for v in p.split("/")))
                require(p.casefold() not in seen and not e.flag_bits & 1)
                seen.add(p.casefold())
                kind = stat.S_IFMT(e.external_attr >> 16)
                require(kind in (0, stat.S_IFDIR) if e.is_dir() else kind in (0, stat.S_IFREG))
            dest = target / prefix
            dest.mkdir(mode=0o700)
            for member in selected[prefix]:
                e = z.getinfo(member)
                require(not e.is_dir() and 0 < e.file_size <= 2 * MIB)
                extracted += e.file_size
                require(extracted <= 64 * MIB)
                # Read <= declared size and verify CRC on full read. Never extract paths from ZIP.
                with z.open(e) as stream:
                    body = stream.read(e.file_size + 1)
                require(len(body) == e.file_size)
                with (dest / member).open("xb") as out:
                    out.write(body)
            results.append({"name": name, "bytes": len(data),
                            "sha256": hashlib.sha256(data).hexdigest(),
                            "members": len(entries), "selected": len(selected[prefix])})
    print(json.dumps(results))


if __name__ == "__main__":
    try:
        main()
    except Exception:
        # No untrusted archive names or content in diagnostics.
        print("G42 ZIP verification rejected", file=sys.stderr)
        sys.exit(1)
