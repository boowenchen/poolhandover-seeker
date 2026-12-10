"""Export the submission's public source and documentation, then refuse to ship internal material.

Every archived file (and every entry inside the bundled APK) is scanned. Any hit on an internal
path, internal document name or private identifier removes the archive and exits with status 1.
"""
import io
import re
import sys
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, is_zipfile

root = Path(__file__).resolve().parents[1]
fixed = [
    ".github/workflows/build-apk.yml", ".gitignore", ".env.example", "README.md",
    "DEMO-SCRIPT.md", "scripts/package-source.py", "scripts/verify-apk.py",
    "scripts/sgt-controls.cjs", "scripts/verify-handover.cjs", "scripts/replay-watch.mjs",
    "dist/PoolHandover.apk", "dist/SHA256SUMS",
    "backend/package.json", "backend/package-lock.json", "backend/wrangler.toml",
    "backend/server.mjs", "backend/worker.mjs", "backend/smoke.mjs",
    "app/package.json", "app/package-lock.json", "app/app.json", "app/eas.json",
    "app/App.tsx", "app/index.js", "app/metro.config.js", "app/tsconfig.json",
    "app/.easignore", "app/TEMPLATE-LICENSE",
]
allow = {
    "app/src": {".ts", ".tsx", ".json"}, "app/tests": {".ts"},
    "app/scripts": {".ps1", ".gradle", ".js", ".cjs", ".mjs", ".sha256"},
    "app/assets": {".png"}, "app/plugins": {".cjs", ".kt", ".xml"}, "backend/test": {".mjs"},
    "docs/screenshots": {".png"}, "docs/demo": {".srt", ".m4a", ".mp4"},
    "docs/evidence": {".json", ".md", ".png"}, "docs/store": {".png"},
}
# Built by concatenation so this file does not match its own scan.
J = "".join
banned = [
    re.compile(re.escape(J(["intel", "/"])).encode()),                       # internal research folder (lower-case path)
    re.compile(re.escape(J(["WIN-", "STANDARD"])).encode(), re.I),
    re.compile(re.escape(J(["APEX", "_"])).encode()),
    re.compile(re.escape(J(["OPUS-", "JUDGE"])).encode(), re.I),
    re.compile(re.escape(J(["POLISH", "_"])).encode()),
    re.compile(re.escape(J(["Crypto", "H"])).encode()),
    re.compile(re.escape(J(["Bo", "wen"])).encode(), re.I),
    re.compile(J(["D:", r"[\\/]+", "AI"]).encode(), re.I),
    re.compile(J([r"\.", "secrets"]).encode()),
]
blocked_names = re.compile(r"\.(keystore|jks|p12|pfx|pem|key|dpapi)$|(^|/)\.env$|(^|/)\.dev\.vars", re.I)


def scan(name, data, hits):
    if blocked_names.search(name):
        hits.append((name, "credential file"))
    for pattern in banned:
        m = pattern.search(data)
        if m:
            hits.append((name, m.group(0).decode("latin-1")))
    if name.endswith((".apk", ".zip")) and is_zipfile(io.BytesIO(data)):
        with ZipFile(io.BytesIO(data)) as inner:
            for entry in inner.namelist():
                scan(f"{name}!{entry}", inner.read(entry), hits)


files = [root / name for name in fixed]
for folder, suffixes in allow.items():
    files.extend(p for p in sorted((root / folder).rglob("*")) if p.is_file() and p.suffix in suffixes)
missing = [str(f.relative_to(root)) for f in files if not f.is_file()]
if missing:
    sys.exit("Missing files: " + ", ".join(missing))

out = root / "dist/PoolHandover-source.zip"
out.parent.mkdir(exist_ok=True)
with ZipFile(out, "w", ZIP_DEFLATED) as archive:
    for file in files:
        rel = file.relative_to(root).as_posix()
        if rel == ".gitignore":
            clean_gi = "\n".join(
                line for line in file.read_text(encoding="utf-8").splitlines()
                if not any(p.search(line.encode()) for p in banned)
            ) + "\n"
            archive.writestr(rel, clean_gi)
        else:
            archive.write(file, rel)

hits = []
with ZipFile(out) as archive:
    assert archive.testzip() is None
    names = archive.namelist()
    for name in names:
        scan(name, archive.read(name), hits)
if hits:
    out.unlink()
    for name, what in hits[:50]:
        print(f"LEAK {name}: {what}", file=sys.stderr)
    sys.exit(f"{len(hits)} leak hit(s); archive removed")
print(out.name, len(names), "files verified, 0 leak hits")
