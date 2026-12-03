"""Draw the harbor stage as low-resolution pixel-art layers.

Each layer is drawn at 1/4 of the 1280x720 game canvas (320x180 per screen),
so one art pixel is 4 screen pixels, close to the character sprites' pixel size.
The renderer scales the layers 4x without smoothing and scrolls each at its own
speed for parallax. A layer with scroll factor f is 320 + 160 * f pixels wide
(the stage is 1.5 screens wide, so the camera travels half a screen).

Colour plan, measured against the character sprite:
  - The fighter is mostly saturated yellow/orange (hue 35-55, saturation ~1.0),
    dark brown and green, with dark outlines.
  - So the background is the opposite side of the wheel and quiet: hazy blue-grey
    and slate (hue ~195-215, low saturation), mid to light values. That keeps the
    fighter readable in front of it.
  - Warm accents (weathered wood, rust, a few small flags and lamps) reuse the
    fighter's brown/orange hues at low saturation, so the two still belong together.
  - Detail sits at the left and right ends and in the sky; the band where the
    fighters stand stays calm. Far layers get lighter and flatter (haze).
  - Light comes from the upper left, as on the sprite.

Run from the client folder:  python scripts/make_stage.py
"""

from __future__ import annotations

import math
import random
from pathlib import Path

from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent.parent / "public" / "stage"
W, H = 320, 180
CAMERA_RANGE = 160
HORIZON = 104
GROUND = 162  # GAME_CONFIG.GROUND_Y is 90% of the stage height

# Scroll factors; keep in sync with STAGE_LAYERS in Renderer.ts
FACTORS = {"sky": 0.0, "far": 0.25, "mid": 0.6, "floor": 1.0}

# Sky, top to horizon: hazy blue into a pale warm haze
SKY = ["#7f9fb6", "#8eabbf", "#9db7c7", "#adc2cd", "#bccbd0", "#cad2cf", "#d6d6cb"]
CLOUD_LIGHT = "#eae6d9"
CLOUD = "#d3d6d2"
CLOUD_SHADE = "#aebcc4"

# Far: low-contrast hills and town, slightly bluer than the sky
HILL_FAR = "#9fb2bc"
HILL = "#8fa3ae"
TOWN = "#8399a5"
TOWN_LIGHT = "#a4b4bb"
TOWN_WARM = "#b89f8c"
SEA = ["#7d98a6", "#728e9d", "#688594", "#5f7c8b"]
SEA_GLINT = "#b4c6cc"

# Mid: slate metal, weathered brick, outlines
OUTLINE = "#2c2a33"
SLATE_LIGHT = "#7a8b97"
SLATE = "#62727f"
SLATE_DARK = "#4c5964"
BRICK_LIGHT = "#9a6e5c"
BRICK = "#83584a"
BRICK_DARK = "#6a463d"
RUST = "#9c6a46"
POST = "#5a4a42"
POST_LIGHT = "#76625a"
WATER_EDGE = "#4f6b79"
FLAG_COLOURS = ["#c9873f", "#5f8f9a", "#b5624b", "#d8b25a"]

# Floor: weathered pier planks, warm grey-brown
PLANK_TOP = "#a08670"
PLANKS = ["#8a705c", "#7d6552", "#715b4a", "#654f41"]
SEAM = "#3d302b"
PLANK_HIGHLIGHT = "#ad957f"


def layer_width(name: str) -> int:
    return W + round(CAMERA_RANGE * FACTORS[name])


def banded(draw: ImageDraw.ImageDraw, width: int, y0: int, y1: int, colours: list[str]) -> None:
    """Fill rows with flat colour bands (close values, so no dithering needed)."""
    band = (y1 - y0) / len(colours)
    for i, colour in enumerate(colours):
        draw.rectangle((0, round(y0 + i * band), width, round(y0 + (i + 1) * band)), fill=colour)


def cloud(draw: ImageDraw.ImageDraw, x: int, y: int, scale: float) -> None:
    """Puffy cloud: flat bottom, light from the upper left."""
    puffs = [(0, 6, 14), (10, 0, 16), (24, 3, 14), (34, 8, 10), (-8, 10, 9)]
    for dx, dy, r in puffs:
        r = round(r * scale)
        cx, cy = x + round(dx * scale), y + round(dy * scale)
        draw.ellipse((cx - r, cy - r, cx + r, cy + r), fill=CLOUD_SHADE)
    for dx, dy, r in puffs:
        r = round(r * scale)
        cx, cy = x + round(dx * scale) - 1, y + round(dy * scale) - 2
        draw.ellipse((cx - r + 1, cy - r, cx + r - 2, cy + r - 3), fill=CLOUD)
    for dx, dy, r in puffs[:3]:
        r = round(r * scale * 0.6)
        cx, cy = x + round(dx * scale) - 3, y + round(dy * scale) - 4
        draw.ellipse((cx - r, cy - r, cx + r, cy + r - 2), fill=CLOUD_LIGHT)


def sky() -> Image.Image:
    image = Image.new("RGB", (layer_width("sky"), H), SKY[-1])
    draw = ImageDraw.Draw(image)
    banded(draw, image.width, 0, HORIZON, SKY)
    # Clouds kept high so the fighters' heads do not sit on them
    cloud(draw, 40, 24, 1.0)
    cloud(draw, 196, 16, 1.2)
    cloud(draw, 284, 36, 0.7)
    return image


def far() -> Image.Image:
    width = layer_width("far")
    image = Image.new("RGBA", (width, H), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    rng = random.Random(3)

    # Two ridges of hills, the further one lighter
    for colour, base, amp, step in ((HILL_FAR, HORIZON - 14, 7, 0.045), (HILL, HORIZON - 6, 6, 0.07)):
        points = [(0, HORIZON)]
        for x in range(0, width + 4, 4):
            y = base - round(amp * (0.6 * math.sin(x * step) + 0.4 * math.sin(x * step * 2.3 + 1)))
            points.append((x, y))
        points.append((width, HORIZON))
        draw.polygon(points, fill=colour)

    # Small hillside town on the right
    x = width - 120
    while x < width - 10:
        w, h = rng.randint(5, 9), rng.randint(5, 12)
        draw.rectangle((x, HORIZON - h, x + w, HORIZON), fill=TOWN)
        draw.line((x, HORIZON - h, x + w, HORIZON - h), fill=TOWN_LIGHT)
        draw.polygon([(x - 1, HORIZON - h), (x + w // 2, HORIZON - h - 3), (x + w + 1, HORIZON - h)], fill=TOWN_WARM)
        x += w + rng.randint(1, 4)
    # Lighthouse on the left headland
    draw.rectangle((30, HORIZON - 26, 33, HORIZON - 4), fill=TOWN_LIGHT)
    draw.rectangle((30, HORIZON - 20, 33, HORIZON - 17), fill=TOWN_WARM)
    draw.rectangle((29, HORIZON - 29, 34, HORIZON - 26), fill=TOWN)

    # Sea down to the pier
    sea_rows = GROUND - HORIZON
    for i, colour in enumerate(SEA):
        draw.rectangle((0, HORIZON + i * sea_rows // len(SEA), width, HORIZON + (i + 1) * sea_rows // len(SEA)), fill=colour)
    # Soft ripples: light ones near the horizon, darker ones closer in
    for _ in range(36):
        gx = rng.randrange(width)
        gy = rng.randrange(HORIZON + 2, GROUND - 4)
        near_horizon = gy < HORIZON + 18
        length = rng.randint(2, 5) if near_horizon else rng.randint(4, 9)
        draw.line((gx, gy, gx + length, gy), fill=SEA_GLINT if near_horizon else SEA[0])

    # A distant cargo ship on the horizon
    sx = 150
    draw.polygon([(sx, HORIZON - 2), (sx + 46, HORIZON - 2), (sx + 42, HORIZON + 3), (sx + 4, HORIZON + 3)], fill=TOWN)
    draw.rectangle((sx + 30, HORIZON - 8, sx + 38, HORIZON - 2), fill=TOWN)
    for k, colour in enumerate(("#a88e7c", "#8fa1aa", "#9b8576")):
        draw.rectangle((sx + 6 + k * 8, HORIZON - 5, sx + 12 + k * 8, HORIZON - 2), fill=colour)
    return image


def outlined_rect(draw: ImageDraw.ImageDraw, box, fill, light, dark) -> None:
    x0, y0, x1, y1 = box
    draw.rectangle(box, fill=fill, outline=OUTLINE)
    draw.line((x0 + 1, y0 + 1, x1 - 1, y0 + 1), fill=light)
    draw.line((x0 + 1, y0 + 1, x0 + 1, y1 - 1), fill=light)
    draw.line((x1 - 1, y0 + 2, x1 - 1, y1 - 1), fill=dark)
    draw.line((x0 + 2, y1 - 1, x1 - 1, y1 - 1), fill=dark)


def mid() -> Image.Image:
    width = layer_width("mid")
    image = Image.new("RGBA", (width, H), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)

    # Left: brick warehouse with a slate roof and a big sliding door
    draw.polygon([(-2, 84), (40, 74), (84, 84)], fill=SLATE_DARK, outline=OUTLINE)
    draw.line((0, 84, 40, 75), fill=SLATE_LIGHT)
    outlined_rect(draw, (-2, 84, 82, GROUND), BRICK, BRICK_LIGHT, BRICK_DARK)
    for y in range(88, GROUND - 1, 4):
        offset = 0 if (y // 4) % 2 else 4
        draw.line((0, y, 80, y), fill=BRICK_DARK)
        for x in range(offset, 80, 8):
            draw.point((x, y + 1), fill=BRICK_DARK)
            draw.point((x, y + 2), fill=BRICK_DARK)
    outlined_rect(draw, (24, 110, 60, GROUND), SLATE, SLATE_LIGHT, SLATE_DARK)
    for x in range(28, 58, 4):
        draw.line((x, 112, x, GROUND - 2), fill=SLATE_DARK)
    outlined_rect(draw, (8, 94, 18, 102), "#c9b48a", "#e2d2a8", "#a18b66")
    outlined_rect(draw, (66, 94, 76, 102), "#c9b48a", "#e2d2a8", "#a18b66")
    # Sign board
    outlined_rect(draw, (22, 86, 62, 92), RUST, "#b78258", "#7c5236")

    # A short string of warm flags along the roof edge, above the fighters' heads
    for i in range(9):
        fx = 2 + i * 9
        fy = 80 - round(i * 0.9) if i < 5 else 76 + round((i - 4) * 0.9)
        draw.polygon([(fx, fy), (fx + 5, fy), (fx + 2, fy + 5)], fill=FLAG_COLOURS[i % len(FLAG_COLOURS)], outline=OUTLINE)

    # Pier edge: low timber rail along the water, kept low behind the fighters
    rail_top = GROUND - 12
    draw.line((82, rail_top, width, rail_top), fill=OUTLINE)
    draw.line((82, rail_top + 1, width, rail_top + 1), fill=POST_LIGHT)
    draw.line((82, rail_top + 2, width, rail_top + 2), fill=POST)
    for x in range(88, width, 22):
        outlined_rect(draw, (x, rail_top - 3, x + 4, GROUND), POST, POST_LIGHT, OUTLINE)
    draw.rectangle((82, GROUND - 3, width, GROUND), fill=WATER_EDGE)

    # Lamp post with a warm lamp, next to the warehouse
    lx = 98
    draw.rectangle((lx, 106, lx + 2, GROUND), fill=OUTLINE)
    draw.rectangle((lx - 3, 101, lx + 5, 106), fill=OUTLINE)
    draw.rectangle((lx - 2, 102, lx + 4, 105), fill="#e8c77a")

    # Right: stacked crates and barrels, a mooring post, and a small crane arm
    right = width - 118
    outlined_rect(draw, (right, GROUND - 26, right + 28, GROUND), RUST, "#b78258", "#7c5236")
    draw.line((right + 1, GROUND - 13, right + 27, GROUND - 13), fill="#7c5236")
    draw.line((right + 2, GROUND - 25, right + 26, GROUND - 1), fill="#7c5236")
    outlined_rect(draw, (right + 28, GROUND - 18, right + 48, GROUND), "#8b7a5c", "#a7957a", "#6c5c44")
    outlined_rect(draw, (right + 6, GROUND - 42, right + 30, GROUND - 26), "#8b7a5c", "#a7957a", "#6c5c44")
    for bx in (right + 54, right + 66):
        outlined_rect(draw, (bx, GROUND - 16, bx + 10, GROUND), SLATE, SLATE_LIGHT, SLATE_DARK)
        draw.line((bx + 1, GROUND - 11, bx + 9, GROUND - 11), fill=SLATE_DARK)
        draw.line((bx + 1, GROUND - 5, bx + 9, GROUND - 5), fill=SLATE_DARK)

    # Dock crane: slate lattice tower and arm reaching over the crates
    cx = width - 34
    outlined_rect(draw, (cx, 58, cx + 10, GROUND), SLATE, SLATE_LIGHT, SLATE_DARK)
    for y in range(62, GROUND - 4, 8):
        draw.line((cx + 1, y, cx + 9, y + 6), fill=SLATE_DARK)
        draw.line((cx + 9, y, cx + 1, y + 6), fill=SLATE_DARK)
    draw.rectangle((cx - 52, 56, cx + 14, 61), fill=SLATE, outline=OUTLINE)
    draw.line((cx - 51, 57, cx + 13, 57), fill=SLATE_LIGHT)
    draw.line((cx + 5, 44, cx - 48, 56), fill=OUTLINE)
    draw.rectangle((cx + 3, 44, cx + 7, 56), fill=SLATE_DARK, outline=OUTLINE)
    draw.line((cx - 44, 61, cx - 44, 92), fill=OUTLINE)
    outlined_rect(draw, (cx - 48, 92, cx - 40, 96), RUST, "#b78258", "#7c5236")
    return image


def floor() -> Image.Image:
    width = layer_width("floor")
    image = Image.new("RGBA", (width, H), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    rng = random.Random(5)

    draw.line((0, GROUND, width, GROUND), fill=OUTLINE)
    draw.line((0, GROUND + 1, width, GROUND + 1), fill=PLANK_TOP)
    rows = [(GROUND + 2, GROUND + 5), (GROUND + 6, GROUND + 9), (GROUND + 10, GROUND + 14), (GROUND + 15, H)]
    for i, (y0, y1) in enumerate(rows):
        draw.rectangle((0, y0, width, y1), fill=PLANKS[i])
        draw.line((0, y0, width, y0), fill=SEAM)
        x = rng.randint(0, 30)
        while x < width:
            draw.line((x, y0, x, y1), fill=SEAM)
            draw.point((x + 1, y0 + 1), fill=PLANK_HIGHLIGHT)
            if rng.random() < 0.6:
                draw.point((x + rng.randint(4, 12), y0 + 1 + (y1 - y0) // 2), fill=SEAM)
            x += rng.randint(30, 56)
        # Light grain on the upper rows only
        if i < 2:
            for _ in range(width // 10):
                gx = rng.randrange(width)
                draw.line((gx, y0 + 2, gx + rng.randint(2, 5), y0 + 2), fill=PLANK_HIGHLIGHT)
    return image


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for name, make in (("sky", sky), ("far", far), ("mid", mid), ("floor", floor)):
        image = make()
        image.save(OUT / f"{name}.png", optimize=True)
        print(f"{name}.png {image.size}")


if __name__ == "__main__":
    main()
