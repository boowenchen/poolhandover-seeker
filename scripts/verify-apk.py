"""Verify the signed Android release using Android SDK Build Tools. Never print bundle contents."""
import argparse
import hashlib
import os
import re
import shutil
import subprocess
from pathlib import Path, PurePosixPath
from xml.etree.ElementTree import Element
from zipfile import BadZipFile, ZipFile

ROOT = Path(__file__).resolve().parents[1]
PACKAGE = "app.poolhandover.mobile"
ANDROID = "android.intent."
PRIVATE_KEY = re.compile(rb"-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----\s+[A-Za-z0-9+/=\r\n]{64,}")
CG_KEY = re.compile(rb"CG-[A-Za-z0-9_-]{16,}")


def require(ok, message):
    if not ok:
        raise ValueError(message)


def sdk_tools():
    windows = os.name == "nt"
    aapt = "aapt2.exe" if windows else "aapt2"
    configured = [Path(os.environ[k]) for k in ("ANDROID_HOME", "ANDROID_SDK_ROOT") if os.environ.get(k)]
    for sdk in [*configured, ROOT / ".build/sdk"]:
        versions = sorted((sdk / "build-tools").glob("*"), key=lambda p: tuple(map(int, re.findall(r"\d+", p.name))), reverse=True)
        for version in versions:
            if (version / aapt).is_file() and (version / "lib/apksigner.jar").is_file():
                return version / aapt, version / "lib/apksigner.jar"
    raise ValueError("Android SDK Build Tools are required. Set ANDROID_HOME.")


def run(*cmd):
    result = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace")
    require(result.returncode == 0, f"{Path(cmd[0]).name} rejected this APK or resource")
    return result.stdout


def xml_tree(aapt, apk, path):
    # aapt2 decodes Android binary XML. Retain its element nesting, including individual filters.
    dump = run(aapt, "dump", "xmltree", "--file", path, apk)
    stack = []
    for line in dump.splitlines():
        item = line.lstrip()
        if item.startswith("E: "):
            depth = len(line) - len(item)
            elem = Element(item[3:].split()[0])
            while stack and stack[-1][0] >= depth:
                stack.pop()
            if stack:
                stack[-1][1].append(elem)
            stack.append((depth, elem))
        elif item.startswith("A: ") and stack:
            key, _, value = item[3:].partition("=")
            attr = key.split("(")[0].rsplit(":", 1)[-1]
            stack[-1][1].set(attr, value[1:].split('"')[0] if value.startswith('"') else value)
    require(stack, "Empty binary XML: " + path)
    return stack[0][1]


def resource_path(table, reference, name):
    require(reference and re.fullmatch(r"@0x[0-9a-fA-F]+", reference), "Missing resource reference for " + name)
    row = rf"^\s*resource {reference[1:]} {re.escape(name)}\s*\n\s*\(\) \(file\) (\S+) type=XML"
    match = re.search(row, table, re.MULTILINE)
    require(match, "Missing packaged XML resource " + name)
    return match.group(1)


def verify_components(aapt, apk):
    manifest = xml_tree(aapt, apk, "AndroidManifest.xml")
    require(manifest.get("package") == PACKAGE, "Unexpected Android package")
    require(manifest.find("./uses-permission[@name='android.permission.POST_NOTIFICATIONS']") is not None,
            "Missing POST_NOTIFICATIONS permission")
    require(manifest.find("./application/service[@name='androidx.work.impl.background.systemjob.SystemJobService']") is not None,
            "Missing WorkManager scheduler service")
    activity = manifest.find(f"./application/activity[@name='{PACKAGE}.MainActivity']")
    require(activity is not None and activity.get("exported") == "true", "Missing exported MainActivity")
    require(any(
        f.find(f"action[@name='{ANDROID}action.SEND']") is not None and
        f.find(f"category[@name='{ANDROID}category.DEFAULT']") is not None and
        f.find("data[@mimeType='text/plain']") is not None for f in activity.findall("intent-filter")
    ), "Missing ACTION_SEND / DEFAULT / text/plain in a MainActivity intent filter")
    receiver = manifest.find(f"./application/receiver[@name='{PACKAGE}.HandoverWidget']")
    require(receiver is not None and receiver.get("enabled", "true") == "true", "Missing enabled HandoverWidget receiver")
    require(receiver.find("intent-filter/action[@name='android.appwidget.action.APPWIDGET_UPDATE']") is not None,
            "Missing widget update action")
    metadata = receiver.find("meta-data[@name='android.appwidget.provider']")
    require(metadata is not None, "Widget provider metadata missing")
    resources = run(aapt, "dump", "resources", apk)
    path = resource_path(resources, metadata.get("resource"), "xml/handover_widget_info")
    provider = xml_tree(aapt, apk, path)
    require(provider.tag == "appwidget-provider", "Invalid AppWidgetProviderInfo")
    layout = resource_path(resources, provider.get("initialLayout"), "layout/handover_widget")
    require(xml_tree(aapt, apk, layout).find("TextView") is not None, "Missing RemoteViews text layout")


def verify_contents(apk):
    key = os.environ.get("COINGECKO_API_KEY", "").encode()
    widget_class = b"Lapp/poolhandover/mobile/HandoverWidget;"
    has_widget = False
    has_worker = False
    with ZipFile(apk) as archive:
        names = archive.namelist()
        require("classes.dex" in names and "assets/index.android.bundle" in names, "Missing Android executable or offline bundle")
        for abi, machine in (("arm64-v8a", 183), ("x86_64", 62)):
            for lib in ("libhermesvm.so", "libreactnative.so"):
                with archive.open(f"lib/{abi}/{lib}") as binary:
                    header = binary.read(20)
                require(header.startswith(b"\x7fELF\x02\x01") and int.from_bytes(header[18:20], "little") == machine,
                        f"Invalid {abi} {lib}")
        for name in names:
            path = PurePosixPath(name)
            require(path.suffix.lower() not in {".jks", ".p12", ".pfx", ".keystore", ".pem", ".key"}, "Credential file in APK")
            require(not path.name.startswith((".env", ".dev.vars")) and ("." + "secrets") not in path.parts, "Environment file in APK")
            data = archive.read(name)
            require(not PRIVATE_KEY.search(data) and (not key or key not in data), "Private key or configured server credential in APK")
            require(not CG_KEY.search(data), "CoinGecko credential pattern in APK")
            if name == "assets/index.android.bundle":
                require(data.startswith(bytes.fromhex("c61fbc03c103191f")), "Invalid offline Hermes bytecode")
                require(b"http://127.0.0.1:8787" not in data, "Development market URL in release bundle")
            if re.fullmatch(r"classes\d*\.dex", name) and widget_class in data:
                has_widget = True
            if re.fullmatch(r"classes\d*\.dex", name) and b"Lapp/poolhandover/mobile/PairWatchWorker;" in data:
                has_worker = True
        require(has_widget, "HandoverWidget implementation missing from DEX")
        require(has_worker, "PairWatchWorker implementation missing from DEX")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("apk", type=Path)
    apk = parser.parse_args().apk.resolve()
    aapt, signer = sdk_tools()
    verify_components(aapt, apk)
    verify_contents(apk)
    java_home = Path(os.environ["JAVA_HOME"]) if os.environ.get("JAVA_HOME") else ROOT / ".build/jdk"
    local_java = java_home / "bin" / ("java.exe" if os.name == "nt" else "java")
    java = local_java if local_java.is_file() else shutil.which("java")
    require(java, "Java 17 is required for apksigner. Set JAVA_HOME.")
    signature = run(java, "-XX:-UsePerfData", "-jar", signer, "verify", "--verbose", "--print-certs", apk)
    require(re.search(r"Verified using v2 scheme.*: true", signature), "APK v2 signature did not verify")
    cert = re.search(r"certificate SHA-256 digest: ([0-9a-f]{64})", signature)
    require(cert, "Signing certificate digest missing")
    print("PASS: POST_NOTIFICATIONS, WorkManager, ACTION_SEND text/plain, AppWidget provider and layout, arm64-v8a + x86_64, offline Hermes, credential checks, APK v2 signature")
    print("Signer SHA-256", cert.group(1))
    with apk.open("rb") as stream:
        print("APK SHA-256", hashlib.file_digest(stream, "sha256").hexdigest())


if __name__ == "__main__":
    try:
        main()
    except (BadZipFile, KeyError, OSError, ValueError) as error:
        raise SystemExit(str(error)) from None
