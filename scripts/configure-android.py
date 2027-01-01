#!/usr/bin/env python3
"""
Configure generated Capacitor Android project for Vibrun:
  1. Idempotently inject required runtime permissions into AndroidManifest.xml
     (Internet, GPS Location, Camera, Audio, Vibrate, Bluetooth BLE).
  2. Replace placeholder Capacitor launcher icons across mipmap-* densities
     with Vibrun's real app icon (icons/icon-512.png) and dark background (#090A0C).
"""

from __future__ import annotations

import argparse
import xml.etree.ElementTree as ET
from pathlib import Path

APP_DIR = Path(__file__).resolve().parent.parent
ANDROID_NS = "http://schemas.android.com/apk/res/android"
ET.register_namespace("android", ANDROID_NS)

REQUIRED_PERMISSIONS = [
    "android.permission.INTERNET",
    "android.permission.ACCESS_COARSE_LOCATION",
    "android.permission.ACCESS_FINE_LOCATION",
    "android.permission.CAMERA",
    "android.permission.RECORD_AUDIO",
    "android.permission.VIBRATE",
    "android.permission.BLUETOOTH",
    "android.permission.BLUETOOTH_ADMIN",
    "android.permission.BLUETOOTH_SCAN",
    "android.permission.BLUETOOTH_CONNECT",
]

MIPMAP_SIZES = {
    "mipmap-mdpi": 48,
    "mipmap-hdpi": 72,
    "mipmap-xhdpi": 96,
    "mipmap-xxhdpi": 144,
    "mipmap-xxxhdpi": 192,
}


def patch_manifest(manifest_path: Path) -> int:
    if not manifest_path.exists():
        print(f"[configure-android] Manifest not found: {manifest_path}")
        return 0

    tree = ET.parse(manifest_path)
    root = tree.getroot()
    name_attr = f"{{{ANDROID_NS}}}name"

    existing = {
        elem.attrib.get(name_attr)
        for elem in root.findall("uses-permission")
        if elem.attrib.get(name_attr)
    }

    added = 0
    for perm in REQUIRED_PERMISSIONS:
        if perm not in existing:
            elem = ET.Element("uses-permission", {name_attr: perm})
            root.append(elem)
            added += 1

    if hasattr(ET, "indent"):
        ET.indent(tree, space="    ")
    tree.write(manifest_path, encoding="utf-8", xml_declaration=True)
    # Re-parse to strictly verify valid XML output
    ET.parse(manifest_path)
    print(f"[configure-android] AndroidManifest.xml OK (+{added} permissions)")
    return added


def update_launcher_icons(res_dir: Path, icon_source: Path) -> int:
    if not icon_source.exists():
        print(f"[configure-android] Icon source missing: {icon_source}")
        return 0

    try:
        from PIL import Image
    except ImportError:
        print("[configure-android] Pillow not installed — skipping icon resize")
        return 0

    src = Image.open(icon_source).convert("RGBA")
    written = 0

    for folder, size in MIPMAP_SIZES.items():
        target_dir = res_dir / folder
        target_dir.mkdir(parents=True, exist_ok=True)
        resized = src.resize((size, size), Image.Resampling.LANCZOS)
        for filename in ("ic_launcher.png", "ic_launcher_round.png", "ic_launcher_foreground.png"):
            resized.save(target_dir / filename)
            written += 1

    # Ensure adaptive icon background matches Vibrun obsidian theme
    values_dir = res_dir / "values"
    values_dir.mkdir(parents=True, exist_ok=True)
    bg_xml = values_dir / "ic_launcher_background.xml"
    bg_xml.write_text(
        '<?xml version="1.0" encoding="utf-8"?>\n'
        "<resources>\n"
        '    <color name="ic_launcher_background">#090A0C</color>\n'
        "</resources>\n",
        encoding="utf-8",
    )
    print(f"[configure-android] Updated {written} launcher icon files and ic_launcher_background.xml")
    return written


def main() -> None:
    parser = argparse.ArgumentParser(description="Patch Capacitor Android project for Vibrun")
    parser.add_argument(
        "--android-dir",
        type=Path,
        default=APP_DIR / "android",
        help="Path to generated Capacitor android/ directory",
    )
    args = parser.parse_args()

    manifest = args.android_dir / "app" / "src" / "main" / "AndroidManifest.xml"
    res_dir = args.android_dir / "app" / "src" / "main" / "res"
    icon_src = APP_DIR / "icons" / "icon-512.png"

    patch_manifest(manifest)
    update_launcher_icons(res_dir, icon_src)


if __name__ == "__main__":
    main()
