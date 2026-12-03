"""Put every sprite frame the game loads onto one shared canvas.

The frames came from different tools and runs, so their image sizes range from
47x83 to 1280x720. The renderer scales each image to the same height, which means
a frame cropped tight to the character (for example a horizontal drop kick) was
drawn much bigger than a frame from a full 1280x720 video still.

This script:
  1. reads the list of frames the game uses (scripts/sprite-refs.mjs),
  2. moves every other file out of public/sprites into ../sprite/_unused_from_public,
  3. keeps the untouched originals in ../sprite/_game_src (only on the first run),
  4. clears the grey halo that background removal left on the edges,
  5. redraws each frame from the original onto a CANVAS_W x CANVAS_H canvas where
     a standing pose is STANDING_PX tall, feet on the bottom edge
     for ground moves, and the character's offset from the centre kept.

Folders whose character looks clearly smaller or bigger than the walk cycle
(by opaque pixel area, more than 10% off) are rescaled to match it.

Run from the client folder:  python scripts/normalize_sprites.py
"""

from __future__ import annotations

import shutil
import statistics
import subprocess
import sys
from collections import defaultdict
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

CLIENT = Path(__file__).resolve().parent.parent
PUBLIC = CLIENT / "public" / "sprites"
REPO = CLIENT.parent
ORIGINALS = REPO / "sprite" / "_game_src"
UNUSED = REPO / "sprite" / "_unused_from_public"

CANVAS_H = 600
CANVAS_W = 800
STANDING_PX = 480  # keep in sync with SPRITE_STANDING_PX in SpriteSystem.ts
ALPHA_CUTOFF = 40
FOOT_GAP_PX = 2
SPECK_RATIO = 0.03  # blobs smaller than 3% of the biggest one are removed
EDGE_CUTOFF = 128  # edge pixels at least this opaque stay, the rest go

# Folders where the character is off the ground on purpose: keep their vertical offset.
AIRBORNE = {
    "dash_run",  # strides leave the floor
    "jump",
    "jump_punch_light",
    "jump_punch_heavy",
    "jump_kick_light",
    "jump_kick_heavy",
    "dropkick",
    "knockdown",
    "backdash",
    "jump_arc",
    "air_punch_light",
    "air_punch_heavy",
    "air_kick_light",
    "air_kick_heavy",
    "down_and_up",
}

# Folders whose scale is set by hand, because matching by area does not fit the pose
# (victory: the raised fist fills the image, so the body alone is smaller than STANDING_PX).
FIXED_SCALE = {"victory": 1.3, "uppercut": 1.84, "rapid_kick": 1.03, "lowkick": 1.072, "dropkick": 1.1565}

# Frames retouched in SpriteGen share one canvas: 166 dots tall, twice a standing pose (83 dots).
SPRITEGEN = {"air_kick_heavy", "air_kick_light", "air_punch_heavy", "air_punch_light", "backdash", "crouch_down", "crouch_guard", "crouch_kick_light", "crouch_punch_heavy", "crouch_punch_light", "crouch_sweep", "dash_run", "down_and_up", "guard", "heavy_kick", "heavy_punch", "hurt_heavy", "hurt_light", "jump_arc", "light_punch", "victory", "walk_cycle"}
FIXED_SCALE.update({folder: 2.0 for folder in SPRITEGEN})


def used_files() -> list[str]:
    out = subprocess.run(
        ["node", str(CLIENT / "scripts" / "sprite-refs.mjs")],
        check=True,
        capture_output=True,
        text=True,
    ).stdout
    return [line.strip() for line in out.splitlines() if line.strip()]


def move_unused(used: set[str]) -> int:
    moved = 0
    for path in sorted(PUBLIC.rglob("*")):
        if not path.is_file():
            continue
        rel = path.relative_to(PUBLIC).as_posix()
        if rel in used:
            continue
        target = UNUSED / rel
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.move(str(path), str(target))
        moved += 1
    for folder in sorted(PUBLIC.rglob("*"), reverse=True):
        if folder.is_dir() and not any(folder.iterdir()):
            folder.rmdir()
    return moved


def keep_originals(used: list[str]) -> None:
    for rel in used:
        original = ORIGINALS / rel
        if not original.exists():
            original.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(PUBLIC / rel, original)


def mask(image: Image.Image) -> Image.Image:
    return image.getchannel("A").point(lambda v: 255 if v > ALPHA_CUTOFF else 0)


def drop_specks(image: Image.Image) -> Image.Image:
    """Clear small loose blobs (dust, leftover background) away from the character."""
    alpha = np.array(image.getchannel("A"))
    labels, count = ndimage.label(alpha > ALPHA_CUTOFF, structure=np.ones((3, 3)))
    if count <= 1:
        return image
    sizes = ndimage.sum(np.ones_like(labels), labels, index=range(1, count + 1))
    keep = np.zeros(count + 1, dtype=bool)
    keep[1:] = sizes >= sizes.max() * SPECK_RATIO
    # Grow the kept area a little so soft edges next to the character survive.
    kept = ndimage.binary_dilation(keep[labels], iterations=2)
    alpha[~kept] = 0
    cleaned = image.copy()
    cleaned.putalpha(Image.fromarray(alpha))
    return cleaned


def folder_factors(used: list[str]) -> dict[str, float]:
    areas: dict[str, list[float]] = defaultdict(list)
    for rel in used:
        image = drop_specks(Image.open(ORIGINALS / rel).convert("RGBA"))
        areas[rel.split("/")[0]].append(mask(image).histogram()[255] / image.height**2)
    reference = statistics.median(areas["walk_cycle"]) * FIXED_SCALE["walk_cycle"] ** 2
    factors = {}
    for folder, values in areas.items():
        factor = (reference / statistics.median(values)) ** 0.5
        factors[folder] = FIXED_SCALE.get(folder, factor if abs(factor - 1) > 0.10 else 1.0)
    return factors


def clean_edges(image: Image.Image) -> Image.Image:
    """Remove the grey halo left by background removal.

    Semi-transparent edge pixels carry the old background colour. Give each of them
    the colour of the nearest solid pixel, then make the edge hard (pixel-art style),
    so the outline reads cleanly on light and dark stages alike.
    """
    data = np.array(image)
    alpha = data[..., 3]
    solid = alpha >= 250
    if solid.any() and not solid.all():
        _, (rows, cols) = ndimage.distance_transform_edt(~solid, return_indices=True)
        data[..., :3] = data[rows, cols, :3]
    data[..., 3] = np.where(alpha >= EDGE_CUTOFF, 255, 0).astype(np.uint8)
    return Image.fromarray(data, "RGBA")


def redraw(rel: str, factor: float) -> Image.Image:
    folder = rel.split("/")[0]
    source = clean_edges(drop_specks(Image.open(ORIGINALS / rel).convert("RGBA")))
    box = mask(source).getbbox()
    if box is None:
        return Image.new("RGBA", (CANVAS_W, CANVAS_H))

    # A full-height source image is a standing pose; scale it to STANDING_PX.
    scale = STANDING_PX / source.height * factor
    cropped = source.crop(box)
    width = max(1, round(cropped.width * scale))
    height = max(1, round(cropped.height * scale))
    cropped = cropped.resize((width, height), Image.LANCZOS)

    centre_offset = ((box[0] + box[2]) / 2 - source.width / 2) * scale
    left = round(CANVAS_W / 2 + centre_offset - width / 2)
    if folder in AIRBORNE:
        bottom = CANVAS_H - round((source.height - box[3]) * scale)
    else:
        bottom = CANVAS_H - FOOT_GAP_PX
    canvas_h = CANVAS_H
    if bottom < height:  # taller than a normal frame (raised fist): grow the canvas upwards
        canvas_h += height - bottom + FOOT_GAP_PX
        bottom = canvas_h - (CANVAS_H - bottom)
    top = bottom - height

    if left < 0 or left + width > CANVAS_W or top < 0:
        raise SystemExit(f"{rel} does not fit on the {CANVAS_W}x{canvas_h} canvas")

    canvas = Image.new("RGBA", (CANVAS_W, canvas_h))
    canvas.alpha_composite(cropped, (left, top))
    return canvas


def size_of(paths) -> int:
    return sum(p.stat().st_size for p in paths if p.is_file())


def main() -> None:
    used = used_files()
    before_folder = size_of(PUBLIC.rglob("*"))
    keep_originals(used)
    moved = move_unused(set(used))
    factors = folder_factors(used)

    for rel in used:
        redraw(rel, factors[rel.split("/")[0]]).save(PUBLIC / rel, optimize=True)

    after_folder = size_of(PUBLIC.rglob("*"))
    rescaled = {k: round(v, 2) for k, v in factors.items() if v != 1.0}
    print(f"frames redrawn: {len(used)}")
    print(f"files moved out of public/sprites: {moved}")
    print(f"rescaled folders: {rescaled}")
    print(f"public/sprites: {before_folder / 1e6:.1f} MB -> {after_folder / 1e6:.1f} MB")


if __name__ == "__main__":
    sys.exit(main())
