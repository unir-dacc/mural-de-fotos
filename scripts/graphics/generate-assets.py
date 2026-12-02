#!/usr/bin/env python3
"""Build a local release with a content-addressed stage cache and atomic manifest."""
import argparse
import fcntl
import hashlib
import json
import os
import platform
import resource
import shutil
import signal
import subprocess
import tempfile
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parent.parent
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--output", type=Path, default=REPO/"public/christmas")
parser.add_argument("--cache", type=Path, default=REPO/".cache/christmas")
parser.add_argument("--threads", type=int, default=4)
parser.add_argument("--samples", type=int, default=64)
parser.add_argument("--resolution", type=int, default=480)
parser.add_argument("--texture-size", type=int, default=256)
parser.add_argument("--frames", type=int, default=12)
parser.add_argument("--seed", type=int, default=6693)
parser.add_argument("--timeout", type=int, default=3600, help="Seconds for the entire job")
parser.add_argument("--temporary-mib", type=int, default=512, help="Staging size budget, verified after each stage")
parser.add_argument("--no-denoise", action="store_true")
parser.add_argument("--smoke", action="store_true", help="Small independent benchmark with every stage")
args = parser.parse_args()
if args.smoke:
    args.samples, args.resolution, args.texture_size, args.frames = 4, 210, 64, 3
for name, low, high in [("threads",1,256), ("samples",1,4096), ("resolution",128,4096),
                        ("texture_size",64,4096), ("frames",2,120), ("timeout",1,86400), ("temporary_mib",64,32768)]:
    if not low <= getattr(args,name) <= high:
        parser.error(f"{name} must be between {low} and {high}")

cache, destination = args.cache.resolve(), args.output.resolve()
cache.mkdir(parents=True, exist_ok=True)
destination.mkdir(parents=True, exist_ok=True)
deadline = time.monotonic() + args.timeout


def interrupt(_sig, _frame):
    raise KeyboardInterrupt


signal.signal(signal.SIGTERM, interrupt)
os.nice(10)
blender = subprocess.check_output(["blender", "--version"], text=True).splitlines()[0]
ffmpeg = subprocess.check_output(["ffmpeg", "-version"], text=True).splitlines()[0]
sources = hashlib.sha256(b"".join(p.read_bytes() for p in sorted(HERE.glob("*.*")) if p.suffix in (".py", ".mjs"))).hexdigest()


def run(command, log):
    with log.open("a") as sink:
        process = subprocess.Popen(command, stdout=sink, stderr=subprocess.STDOUT,
                                   start_new_session=True, env={**os.environ, "XDG_CONFIG_HOME":str(cache/"config"),
                                                                  "TMPDIR":str(log.parent)})
        try:
            code = process.wait(timeout=max(.01, deadline - time.monotonic()))
        except BaseException:
            os.killpg(process.pid, signal.SIGTERM)
            try:
                process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                os.killpg(process.pid, signal.SIGKILL)
                process.wait()
            raise
    if code:
        raise RuntimeError(f"{command[0]} exited with code {code}. See {log}")


def digest(path):
    return hashlib.file_digest(path.open("rb"), "sha256").hexdigest()


def stage(name, options, action):
    key = hashlib.sha256(json.dumps([sources, blender, ffmpeg, name, options],sort_keys=True).encode()).hexdigest()[:20]
    target = cache / f"{name}-{key}"
    metadata = target / "integrity.json"
    if metadata.is_file() and all((target/file).is_file() and digest(target/file)==value for file,value in json.loads(metadata.read_text()).items()):
        print(f"{name}: cache hit", flush=True)
        return target
    print(f"{name}: generating", flush=True)
    with tempfile.TemporaryDirectory(prefix=f"{name}-",dir=cache) as work:
        path = Path(work)
        log = cache/f"{name}-{key}.log"
        started = time.monotonic()
        action(path,log)
        files = {f.name: digest(f) for f in path.iterdir() if f.is_file()}
        size = sum(f.stat().st_size for f in path.iterdir() if f.is_file())
        if size > args.temporary_mib*1024**2:
            raise RuntimeError("Staging budget exceeded")
        (path/"timing.json").write_text(json.dumps({"seconds":round(time.monotonic()-started,2),"stagingBytes":size}))
        (path/"integrity.json").write_text(json.dumps(files))
        if target.exists():
            shutil.rmtree(target)
        path.rename(target)
    return target


def render(part, path, log, *, samples, resolution):
    run(["blender","-b","-noaudio","-t",str(args.threads),"--python-exit-code","11","--python",str(HERE/"blender-assets.py"),"--",
         str(path),"--part",part,"--samples",str(samples),"--resolution",str(resolution),"--frames",str(args.frames),
         "--texture-size",str(args.texture_size),"--seed",str(args.seed),
         *(["--no-denoise"] if args.no_denoise else [])],log)


def webp(path, log, source, output, lossless=False):
    run(["ffmpeg","-nostdin","-loglevel","error","-threads","1","-i",str(path/source),
         "-c:v","libwebp","-lossless",str(int(lossless)),"-quality","88",str(path/output)],log)
    (path/source).unlink()


def models(path, log):
    render("models",path,log,samples=1,resolution=128)
    for level in ("medium","high","ultra","extreme"):
        raw=path/f"{level}.glb"
        encoded=path/f"{level}-meshopt.glb"
        run(["node",str(HERE/"compress-glb.mjs"),str(raw),str(encoded)],log)
        encoded.replace(raw)


def still(path,log):
    render("still",path,log,samples=args.samples,resolution=args.resolution)
    for name in ("tree","sprig"):
        webp(path,log,f"{name}.png",f"{name}.webp")


def header(path, log):
    render("header",path,log,samples=args.samples,resolution=args.resolution)
    for name in ("crown-left","crown-right"):
        webp(path,log,f"{name}.png",f"{name}.webp")


def loop(path,log):
    render("loop",path,log,samples=max(4,args.samples//4),resolution=min(args.resolution,320))
    run(["ffmpeg","-nostdin","-loglevel","error","-threads","1","-framerate",str(args.frames/3.0),
         "-i",str(path/"loop-%03d.png"),"-c:v","libwebp_anim","-quality","78","-loop","0",str(path/"tree-loop.webp")],log)
    for frame in path.glob("loop-*.png"):
        frame.unlink()


def bake(path,log):
    render("bake",path,log,samples=args.samples,resolution=128)
    for name in ("normal","ao"):
        webp(path,log,f"{name}.png",f"{name}.webp",lossless=True)


def atomic(path, data):
    with tempfile.NamedTemporaryFile(dir=path.parent, prefix=".publish-", delete=False) as handle:
        scratch = Path(handle.name)
        try:
            handle.write(data)
            handle.flush()
            os.fsync(handle.fileno())
            os.fchmod(handle.fileno(),0o644)
            scratch.replace(path)
        finally:
            scratch.unlink(missing_ok=True)


started = time.monotonic()
with (cache/"run.lock").open("w") as guard, (destination.parent/(".graphics-"+destination.name+".lock")).open("w") as publish_guard:
    fcntl.flock(guard, fcntl.LOCK_EX | fcntl.LOCK_NB)
    fcntl.flock(publish_guard, fcntl.LOCK_EX | fcntl.LOCK_NB)
    render_args = [args.samples,args.resolution,args.no_denoise,args.seed]
    stages = {
        "models":stage("models",[args.seed],models),
        "still":stage("still",render_args,still),
        "header":stage("header",render_args,header),
        "loop":stage("loop",render_args+[args.frames],loop),
        "bake":stage("bake",[args.samples,args.texture_size,args.seed],bake),
    }
    assets = {}
    for path in stages.values():
        for file in sorted(path.iterdir()):
            if file.name in {"timing.json","stages.json","integrity.json"}:
                continue
            sha = digest(file)
            name = f"{file.stem}-{sha[:16]}{file.suffix}"
            target = destination/name
            if not target.is_file() or digest(target)!=sha:
                atomic(target,file.read_bytes())
            assets[file.name] = {"path":name,"sha256":sha,"bytes":file.stat().st_size}
    manifest = json.dumps({"schema":1,"assets":assets},indent=2)+"\n"
    if (destination/"manifest.json").is_file():
        prior = (destination/"manifest.json").read_bytes()
        if prior != manifest.encode():
            atomic(cache/"previous-manifest.json",prior)
    atomic(destination/"manifest.json",manifest.encode())
    timings = {key:{**json.loads((path/"timing.json").read_text()),"blender":json.loads((path/"stages.json").read_text())}
               for key,path in stages.items()}
    info = {"processor":next((line.partition(":")[2].strip() for line in Path("/proc/cpuinfo").read_text().splitlines() if line.startswith("model name")), platform.machine()),
            "blender":blender,"renderer":"Cycles CPU","threads":args.threads,"settings":render_args,
            "elapsedSeconds":round(time.monotonic()-started,2),"peakChildRssKiB":resource.getrusage(resource.RUSAGE_CHILDREN).ru_maxrss,
            "childCpuSeconds":round(resource.getrusage(resource.RUSAGE_CHILDREN).ru_utime+resource.getrusage(resource.RUSAGE_CHILDREN).ru_stime,2),
            "stages":timings,"finalBytes":sum(record["bytes"] for record in assets.values())}
    atomic(cache/"benchmark.json",(json.dumps(info,indent=2)+"\n").encode())
    print(json.dumps(info,indent=2))
