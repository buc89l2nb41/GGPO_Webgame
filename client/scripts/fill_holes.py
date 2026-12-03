"""Cleans up what background removal left on sprites: pale outlines and small see-through holes.

python scripts/fill_holes.py <folder>                 lists what would change, changes nothing
python scripts/fill_holes.py <folder> <new folder>    writes cleaned copies there
Holes larger than --max pixels are kept, because they are usually real gaps between limbs.
"""
import argparse
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage


def trim(art, depth=4):
    """Clears pale, colorless pixels on the edge when the sprite just inside them is much darker."""
    out = art.copy()
    solid = art[..., 3] >= 128
    colors = art[..., :3].astype(int)
    low = colors.min(2)
    deep = ndimage.distance_transform_edt(solid) > depth + 1
    if not deep.any():
        return out, 0
    near = ndimage.distance_transform_edt(~deep, return_distances=False, return_indices=True)
    pale = (low > 140) & (colors.max(2) - low < 50) & (low - low[near[0], near[1]] > 50)
    left = solid.copy()
    for _ in range(depth):
        left &= ~(pale & left & ~ndimage.binary_erosion(left))
    out[solid & ~left] = 0
    return out, int((solid & ~left).sum())


def fill(art, largest):
    clear = art[..., 3] < 128
    parts, count = ndimage.label(clear)
    sizes = np.bincount(parts.ravel(), minlength=count + 1)
    edge = np.unique(np.concatenate([parts[0], parts[-1], parts[:, 0], parts[:, -1]]))
    wanted = [i for i in range(1, count + 1) if i not in edge and sizes[i] <= largest]
    holes = np.isin(parts, wanted)
    out = art.copy()
    # Each hole takes the color of the closest solid pixel around it.
    near = ndimage.distance_transform_edt(clear, return_distances=False, return_indices=True)
    out[holes] = art[near[0][holes], near[1][holes]]
    out[holes, 3] = 255
    return out, [int(sizes[i]) for i in wanted]


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("source", type=Path)
    parser.add_argument("target", type=Path, nargs="?")
    parser.add_argument("--max", type=int, default=200)
    args = parser.parse_args()
    if args.target and (args.target.resolve() == args.source.resolve() or args.source.resolve() in args.target.resolve().parents):
        parser.error("the new folder must be outside the source folder")
    for path in sorted(args.source.rglob("*.png")):
        art, pale = trim(np.array(Image.open(path).convert("RGBA")))
        art, sizes = fill(art, args.max)
        name = path.relative_to(args.source)
        if sizes or pale:
            print(name, "pale edge", pale, "holes", sizes)
        if args.target:
            (args.target / name).parent.mkdir(parents=True, exist_ok=True)
            Image.fromarray(art).save(args.target / name)
