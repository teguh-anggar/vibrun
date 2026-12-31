#!/usr/bin/env python3
"""
Generate high-DPI PNG mobile app icons and a rich PWA install screenshot for Vibrun.
Requires Pillow (PIL).
Outputs:
  - icons/icon-192.png           (192x192 RGBA, purpose: any)
  - icons/icon-512.png           (512x512 RGBA, purpose: any)
  - icons/icon-maskable-512.png  (512x512 RGB opaque safe-zone, purpose: maskable)
  - icons/apple-touch-icon.png   (180x180 RGB opaque for iOS Safari Home Screen)
  - icons/screenshot-mobile.png  (540x960 RGB rich PWA install sheet preview)
"""

from __future__ import annotations

import math
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

APP_DIR = Path(__file__).resolve().parent.parent
ICONS_DIR = APP_DIR / "icons"

BG = (9, 10, 12, 255)
BG_RGB = (9, 10, 12)
BORDER = (34, 38, 46, 255)
VOLT = (215, 255, 47, 255)
CHALK = (244, 244, 240, 255)
EMBER = (255, 87, 34, 255)
CYAN = (44, 229, 194, 255)
MUTED = (138, 143, 153, 255)


def load_font(size: int, bold: bool = True) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    candidates = [
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf" if bold else "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf" if bold else "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
    ]
    for path in candidates:
        if Path(path).exists():
            return ImageFont.truetype(path, size)
    return ImageFont.load_default()


def draw_vibrun_mark(draw: ImageDraw.ImageDraw, cx: float, cy: float, scale: float) -> None:
    """Draw the kinetic V-stride mark centered at (cx, cy) with logical 256-unit scale."""
    def pt(x: float, y: float) -> tuple[float, float]:
        return (cx + (x - 128) * scale, cy + (y - 128) * scale)

    def thick_polyline(points: list[tuple[float, float]], width: float, color: tuple[int, int, int, int]) -> None:
        r = width / 2.0
        for i in range(len(points) - 1):
            draw.line([points[i], points[i + 1]], fill=color, width=int(round(width)))
        for x, y in points:
            draw.ellipse([x - r, y - r, x + r, y + r], fill=color)

    # Primary Volt V-stride stroke
    thick_polyline([pt(52, 72), pt(118, 192), pt(152, 126)], 26 * scale, VOLT)
    # Secondary Chalk wing stroke
    thick_polyline([pt(138, 72), pt(168, 128), pt(206, 72)], 18 * scale, CHALK)
    # Ember horizon pulse dot
    px, py = pt(196, 184)
    pr = 14 * scale
    draw.ellipse([px - pr, py - pr, px + pr, py + pr], fill=EMBER)


def make_icon(size: int, maskable: bool = False, rounded: bool = True, opaque: bool = False) -> Image.Image:
    # Oversample 2x for crisp anti-aliased strokes
    hi = size * 2
    img = Image.new("RGBA", (hi, hi), BG if opaque else (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    if maskable or opaque:
        draw.rectangle([0, 0, hi, hi], fill=BG)
        # Keep artwork comfortably inside maskable 76% safe circle
        scale = (hi / 256.0) * (0.68 if maskable else 0.80)
        if maskable:
            # Subtle ambient volt halo ring inside safe zone
            halo_r = hi * 0.42
            draw.ellipse(
                [hi / 2 - halo_r, hi / 2 - halo_r, hi / 2 + halo_r, hi / 2 + halo_r],
                outline=(215, 255, 47, 36),
                width=max(2, int(hi * 0.008)),
            )
    else:
        radius = int(hi * 0.23) if rounded else 0
        draw.rounded_rectangle([0, 0, hi - 1, hi - 1], radius=radius, fill=BG)
        pad = int(hi * 0.03)
        draw.rounded_rectangle(
            [pad, pad, hi - pad - 1, hi - pad - 1],
            radius=max(0, radius - pad),
            outline=BORDER,
            width=max(2, int(hi * 0.015)),
        )
        scale = (hi / 256.0) * 0.90

    draw_vibrun_mark(draw, hi / 2.0, hi / 2.0, scale)
    resized = img.resize((size, size), Image.Resampling.LANCZOS)
    return resized.convert("RGB") if opaque else resized


def make_mobile_screenshot(width: int = 540, height: int = 960) -> Image.Image:
    img = Image.new("RGB", (width, height), BG_RGB)
    draw = ImageDraw.Draw(img)

    f_brand = load_font(22, bold=True)
    f_sub = load_font(13, bold=False)
    f_big = load_font(92, bold=True)
    f_label = load_font(14, bold=True)
    f_val = load_font(28, bold=True)
    f_pill = load_font(15, bold=True)

    # Top header
    mini_logo = make_icon(40, rounded=True, opaque=False)
    img.paste(mini_logo, (30, 34), mini_logo)
    draw.text((82, 34), "VIBRUN", font=f_brand, fill=CHALK[:3])
    draw.text((82, 60), "catch your stride · offline-ready", font=f_sub, fill=MUTED[:3])

    # Online/Offline badge
    draw.rounded_rectangle([392, 38, 510, 74], radius=18, fill=(20, 24, 29), outline=(44, 229, 194), width=2)
    draw.ellipse([408, 51, 418, 61], fill=CYAN[:3])
    draw.text((426, 47), "Band 9A", font=f_sub, fill=CHALK[:3])

    # 3D OSM Topo Map Card
    map_box = [28, 108, 512, 476]
    draw.rounded_rectangle(map_box, radius=28, fill=(14, 18, 22), outline=BORDER[:3], width=2)

    # Isometric wireframe grid
    cx, cy = 270, 310
    for i in range(-6, 7):
        x0 = cx + i * 32 - 36
        y0 = cy - 92 + abs(i) * 4
        x1 = cx + i * 32 + 36
        y1 = cy + 120 - abs(i) * 3
        draw.line([(x0, y0), (x1, y1)], fill=(44, 229, 194, 40)[:3] if i % 2 == 0 else (26, 36, 40), width=1)
    for j in range(-4, 5):
        y = cy + j * 24
        draw.line([(56, y + 18), (484, y - 16)], fill=(28, 36, 40), width=1)

    # Glowing 3D elevated route ribbon
    route_pts = []
    for k in range(60):
        t = k / 59.0
        ang = t * math.pi * 2
        px = 270 + math.cos(ang) * 145 * (1 + 0.14 * math.sin(ang * 3))
        py = 296 + math.sin(ang) * 78 - 28 * (0.5 + 0.5 * math.sin(ang * 2))
        route_pts.append((px, py))
    # Ground shadow
    shadow_pts = [(x, y + 28) for x, y in route_pts]
    draw.line(shadow_pts, fill=(24, 32, 34), width=5)
    # Pace-colored route segments
    for k in range(1, len(route_pts)):
        col = VOLT[:3] if k < 22 else CYAN[:3] if k < 44 else EMBER[:3]
        draw.line([route_pts[k - 1], route_pts[k]], fill=col, width=7)
    # Beacon dot
    bx, by = route_pts[14]
    draw.ellipse([bx - 14, by - 14, bx + 14, by + 14], fill=(95, 36, 18))
    draw.ellipse([bx - 7, by - 7, bx + 7, by + 7], fill=EMBER[:3], outline=CHALK[:3], width=3)

    # Map pills
    draw.rounded_rectangle([46, 128, 196, 160], radius=16, fill=VOLT[:3])
    draw.text((62, 136), "REC · 5K PB PACE", font=f_label, fill=BG_RGB)
    draw.rounded_rectangle([346, 434, 496, 462], radius=14, fill=(9, 10, 12))
    draw.text((360, 441), "3D OSM · OFFLINE", font=load_font(12, True), fill=CHALK[:3])

    # Distance tier pills
    tiers = [("5K", True), ("10K", False), ("20K", False), (">=50K", False)]
    tx = 28
    for label, active in tiers:
        tw = 82 if label == ">=50K" else 68
        draw.rounded_rectangle([tx, 502, tx + tw, 538], radius=18, fill=CHALK[:3] if active else (18, 20, 24), outline=BORDER[:3], width=1)
        draw.text((tx + (14 if label == ">=50K" else 22), 511), label, font=f_pill, fill=BG_RGB if active else MUTED[:3])
        tx += tw + 10

    # Telemetry hero card
    draw.rounded_rectangle([28, 560, 512, 816], radius=28, fill=(18, 20, 24), outline=BORDER[:3], width=2)
    draw.text((130, 586), "5.04", font=f_big, fill=CHALK[:3])
    draw.text((352, 646), "KM", font=f_brand, fill=VOLT[:3])
    draw.line([(54, 704), (486, 704)], fill=BORDER[:3], width=2)

    cols = [("PACE", "4'26\"", 92), ("MOVING", "22:21", 270), ("HR", "164", 436)]
    for lbl, val, x in cols:
        draw.text((x - 24, 724), lbl, font=f_label, fill=MUTED[:3])
        draw.text((x - 34, 750), val, font=f_val, fill=EMBER[:3] if lbl == "HR" else CHALK[:3])

    # Primary CTA bar
    draw.rounded_rectangle([140, 848, 400, 916], radius=34, fill=VOLT[:3])
    draw.text((196, 870), "FINISH DRAFT", font=load_font(22, True), fill=BG_RGB)

    return img


def main() -> None:
    ICONS_DIR.mkdir(parents=True, exist_ok=True)
    make_icon(192, maskable=False, rounded=True, opaque=False).save(ICONS_DIR / "icon-192.png")
    make_icon(512, maskable=False, rounded=True, opaque=False).save(ICONS_DIR / "icon-512.png")
    make_icon(512, maskable=True, rounded=False, opaque=True).save(ICONS_DIR / "icon-maskable-512.png")
    make_icon(180, maskable=False, rounded=False, opaque=True).save(ICONS_DIR / "apple-touch-icon.png")
    make_mobile_screenshot(540, 960).save(ICONS_DIR / "screenshot-mobile.png")
    print("Generated Vibrun mobile icons and install screenshot in:", ICONS_DIR)


if __name__ == "__main__":
    main()
