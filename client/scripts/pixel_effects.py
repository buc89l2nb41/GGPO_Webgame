"""Redraws FXSmith flipbooks as pixel art: the stage's dot size, a few flat colors, a dark outline.

python scripts/pixel_effects.py <FXSmith exports folder>
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

OUT = Path(__file__).parent.parent / "public" / "effects"
# Colors run from the dim rim to the bright middle, and come from the stage and the health bars
WARM = [(192, 72, 40), (240, 144, 48), (255, 210, 96), (255, 246, 214)]
COOL = [(70, 96, 128), (124, 160, 184), (188, 214, 222), (244, 250, 250)]
INK = (38, 34, 48)
# name: (dots per frame, colors, which of the 16 frames to keep)
EFFECTS = {
    "hit_light": (56, WARM, [0, 4, 5, 6, 7, 8, 10, 12]),
    "hit_heavy": (68, WARM, [0, 4, 5, 6, 7, 8, 9, 11]),
    "guard": (56, COOL, [3, 4, 5, 6, 7, 8, 10, 12]),
}


def redraw(cell, dots, colors):
    size = cell.shape[0]
    edges = np.linspace(0, size, dots + 1).astype(int)
    light = cell[..., :3].max(2) / 255 * cell[..., 3] / 255
    small = np.add.reduceat(np.add.reduceat(light, edges[:-1], 0), edges[:-1], 1)
    small /= np.outer(np.diff(edges), np.diff(edges))
    solid = small > 0.16
    parts, count = ndimage.label(solid, np.ones((3, 3)))
    if count:
        solid &= np.bincount(parts.ravel())[parts] >= 2
    out = np.zeros((dots, dots, 4), np.uint8)
    out[ndimage.binary_dilation(solid) & ~solid] = (*INK, 255)
    tone = np.digitize(small, [0.3, 0.48, 0.7])
    for i, color in enumerate(colors):
        out[solid & (tone == i)] = (*color, 255)
    return out


if __name__ == "__main__":
    for name, (dots, colors, keep) in EFFECTS.items():
        book = np.array(Image.open(Path(sys.argv[1]) / f"ggpo_{name}" / f"ggpo_{name}_flipbook.png").convert("RGBA")).astype(float)
        size = book.shape[0] // 4
        frames = []
        for i in keep:
            y, x = i // 4 * size, i % 4 * size
            frames.append(redraw(book[y:y + size, x:x + size], dots, colors))
        Image.fromarray(np.hstack(frames)).save(OUT / f"{name}.png", optimize=True)
