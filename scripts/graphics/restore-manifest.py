"""Validate the archived release and atomically make it active."""
import argparse
import fcntl
import hashlib
import json
import os
import re
import tempfile
from pathlib import Path

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("manifest", type=Path)
parser.add_argument("directory", type=Path)
args = parser.parse_args()
directory = args.directory.resolve()
data = args.manifest.read_bytes()
manifest = json.loads(data)
required = {"tree.webp","tree-loop.webp","garland.webp","attachments.json","medium.glb","high.glb",
            "ultra.glb","extreme.glb","normal.webp","ao.webp","studio.hdr"}
if manifest.get("schema") != 1 or not required <= manifest.get("assets", {}).keys():
    parser.error("incomplete graphics release")
with (directory.parent/(".graphics-"+directory.name+".lock")).open("w") as lock:
    fcntl.flock(lock,fcntl.LOCK_EX | fcntl.LOCK_NB)
    for entry in manifest["assets"].values():
        name = entry["path"]
        if not re.fullmatch(r"[a-z0-9-]+-[a-f0-9]{16}\.(glb|webp|json|hdr)",name):
            parser.error(f"invalid asset path {name!r}")
        file = directory/name
        with file.open("rb") as handle:
            if hashlib.file_digest(handle,"sha256").hexdigest() != entry["sha256"] or file.stat().st_size != entry["bytes"]:
                parser.error(f"asset integrity failed: {name}")
    with tempfile.NamedTemporaryFile(dir=directory, prefix=".rollback-",delete=False) as handle:
        temp = Path(handle.name)
        try:
            handle.write(data)
            handle.flush()
            os.fsync(handle.fileno())
            os.fchmod(handle.fileno(),0o644)
            temp.replace(directory/"manifest.json")
        finally:
            temp.unlink(missing_ok=True)
