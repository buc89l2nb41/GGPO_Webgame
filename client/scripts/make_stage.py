"""Draw the hillside-alley stage: old houses, a stone wall and a lot of greenery.

An original place, painted per pixel at 1/4 of the 1280x720 canvas (one art pixel =
4 screen pixels, about the fighters' pixel size).

The ground is a real perspective plane. It starts at the foot of the buildings
(WALL_BASE), runs under the fighters' feet (FEET) and on to the bottom of the screen,
so they stand *in* the street and not on its edge. Anything at screen row y moves with
    scale(y) = (y - EYE) / (FEET - EYE)
which is 1.0 at the feet. The renderer scrolls the floor row by row with that value.

Every material is a short colour ramp picked by a light value, which keeps the palette
small. Run from the client folder:  python scripts/make_stage.py
"""

from __future__ import annotations

from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

OUT = Path(__file__).resolve().parent.parent / "public" / "stage"
W, H, CX = 520, 180, 260  # keep W, WALL_BASE, EYE, FEET in sync with Renderer.ts
EYE, WALL_BASE, FEET = 70, 128, 162
YY, XX = np.mgrid[0:H, 0:W]
RNG = np.random.default_rng(12)


def ramp(*colours: str) -> np.ndarray:
    return np.array([[int(c[i:i + 2], 16) for i in (1, 3, 5)] for c in colours], dtype=np.uint8)


INK = ramp("#1f1d2b")[0]
LEAF = ramp("#16262e", "#1d3a3a", "#285045", "#3b6a50", "#5b875a", "#8aa868")
LEAF_FAR = ramp("#4d7076", "#5b7f80", "#6e918a", "#86a596", "#a1b9a3")
BRICK = ramp("#34242f", "#4b313a", "#633f42", "#7a504c", "#906459", "#a67c6b")
STONE = ramp("#2b2d3a", "#3f424f", "#565a64", "#6e7177", "#888888", "#a3a097")
PLASTER = ramp("#4a4650", "#69636a", "#857d7d", "#9f958d", "#b5aa9b", "#c8bda9")
WOOD = ramp("#271d24", "#3b2a2c", "#533a34", "#6d4d3f", "#87634c")
TILE = ramp("#1f2331", "#2d3443", "#3e4757", "#536070", "#6d7c89")
DOOR = ramp("#1f2f3b", "#2b4552", "#3a5c68", "#4f7780", "#6d949a")
GLASS = ramp("#232b3a", "#35465a", "#54697b", "#8799a0")
PAVE = ramp("#3a3640", "#544e54", "#6e6664", "#877d75", "#9d9284", "#b3a894")
CLOTH = ramp("#5b3b3c", "#80504a", "#a66c59", "#c99a7a")
SKY = ramp("#8fb3c4", "#a3c2cb", "#b9d0d0", "#cfdcd2", "#e3e5d3")


def noise(sigma: float) -> np.ndarray:
    n = ndimage.gaussian_filter(RNG.random((H, W)), sigma, mode="wrap")
    return (n - n.min()) / (n.max() - n.min())


FINE, SOFT, BROAD = noise(0.7), noise(4), noise(13)


class Layer:
    def __init__(self) -> None:
        self.px = np.zeros((H, W, 4), dtype=np.uint8)

    def paint(self, mask: np.ndarray, colours: np.ndarray, value) -> None:
        index = np.clip(np.broadcast_to(value, (H, W)) * len(colours), 0, len(colours) - 1).astype(int)
        self.px[mask, :3] = colours[index][mask]
        self.px[mask, 3] = 255

    def outline(self, mask: np.ndarray) -> None:
        self.paint(mask & ~ndimage.binary_erosion(mask), INK[None], 0)

    def save(self, name: str) -> None:
        Image.fromarray(self.px).save(OUT / f"{name}.png", optimize=True)


def box(x0, y0, x1, y1) -> np.ndarray:
    return (XX >= x0) & (XX < x1) & (YY >= y0) & (YY < y1)


def poly(*points) -> np.ndarray:
    image = Image.new("1", (W, H))
    ImageDraw.Draw(image).polygon(points, fill=1)
    return np.array(image)


def foliage(layer: Layer, cx, cy, rx, ry, colours=LEAF, light=0.0, size=6, count=None) -> None:
    """A leafy mass made of many round tufts, each lit from the upper left."""
    count = count or max(6, int(rx * ry / (size * 2.6)))
    angle = RNG.random(count) * 2 * np.pi
    radius = np.sqrt(RNG.random(count))
    tufts = sorted(zip(cy + np.sin(angle) * radius * ry, cx + np.cos(angle) * radius * rx), key=lambda t: -t[0])
    for ty, tx in tufts:
        r = size * RNG.uniform(0.7, 1.25)
        dx, dy = (XX - tx) / r, (YY - ty) / (r * 0.8)
        # Ragged, leaf-like border
        edge = 1 + 0.28 * np.sin(np.arctan2(dy, dx) * 7 + tx) + (FINE - 0.5) * 0.7
        d = np.hypot(dx, dy)
        mask = d < edge
        height = (ty - cy) / max(ry, 1)
        value = 0.42 + light - 0.16 * height - 0.2 * dx - 0.26 * dy + (FINE - 0.5) * 0.55
        value = np.where(d > edge - 0.2, value - 0.2, value)
        layer.paint(mask, colours, value)


def bricks(shade):
    row = YY // 4
    x = XX + (row % 2) * 5
    tone = RNG.random((H, W))[row, (x // 10) % W]
    joint = (YY % 4 == 3) | (x % 10 == 9)
    return 0.46 + tone * 0.22 + shade + (YY % 4 == 0) * 0.06 - joint * 0.2


def rubble(cell: float, seed: int, shade):
    """Irregular stones: nearest-point cells with a dark gap and a lit upper-left edge."""
    rng = np.random.default_rng(seed)
    gx, gy = np.meshgrid(np.arange(0, W + cell, cell), np.arange(0, H + cell, cell * 0.75))
    points = np.stack([gy.ravel(), gx.ravel()], 1) + rng.uniform(-cell * 0.3, cell * 0.3, (gx.size, 2))
    from scipy.spatial import cKDTree

    dist, idx = cKDTree(points).query(np.stack([YY.ravel(), XX.ravel()], 1), k=2)
    gap = (dist[:, 1] - dist[:, 0]).reshape(H, W)
    near = idx[:, 0]
    lit = ((points[near, 0] - YY.ravel()) + (points[near, 1] - XX.ravel())).reshape(H, W) / cell
    tone = rng.random(len(points))[near].reshape(H, W)
    return 0.46 + tone * 0.2 + lit * 0.18 + shade + (FINE - 0.5) * 0.12 - (gap < 1.3) * 0.36


def tiled_roof(layer: Layer, x0, y0, x1, y1, flare=4) -> None:
    mask = poly((x0 + flare * 2, y0), (x1 - flare * 2, y0), (x1, y1), (x0, y1))
    column = np.abs(((XX - x0) % 6) - 2.5) / 2.5
    layer.paint(mask, TILE, 0.68 - column * 0.4 - ((YY - y0) % 5 == 4) * 0.2 + (SOFT - 0.5) * 0.2)
    layer.outline(mask)
    layer.paint(box(x0 + flare * 2 - 2, y0 - 2, x1 - flare * 2 + 2, y0 + 1), TILE, 0.75)
    layer.paint(box(x0, y1, x1, y1 + 2) & ((XX - x0) % 6 < 4), TILE, 0.85)


def window(layer: Layer, x0, y0, x1, y1) -> None:
    layer.paint(box(x0 - 3, y0 - 3, x1 + 3, y1 + 3), WOOD, 0.6)
    layer.outline(box(x0 - 3, y0 - 3, x1 + 3, y1 + 3))
    glare = ((XX + YY) % 34 < 7) * 0.3
    layer.paint(box(x0, y0, x1, y1), GLASS, 0.25 + (y1 - YY) / (y1 - y0) * 0.3 + glare)
    layer.paint(box(x0, y0, x1, y1) & (((XX - x0) % 7 == 6) | (YY == (y0 + y1) // 2)), INK[None], 0)
    layer.paint(box(x0 - 5, y1 + 3, x1 + 5, y1 + 6), STONE, 0.75)


def pot(layer: Layer, x, y, r=6) -> None:
    mask = poly((x - r, y - r * 1.5), (x + r, y - r * 1.5), (x + r - 2, y), (x - r + 2, y))
    layer.paint(mask, CLOTH, 0.55 - (XX - x) / r * 0.3)
    layer.outline(mask)
    foliage(layer, x, y - r * 2.4, r, r, size=3.5, light=0.1, count=9)


def sky() -> None:
    layer = Layer()
    cloud = ndimage.gaussian_filter(RNG.random((H, W)), (5, 17), mode="wrap")
    cloud = (cloud - cloud.mean()) / cloud.std()
    layer.paint(np.ones((H, W), bool), SKY, YY / 110 + (cloud > 0.7) * 0.22 + (cloud > 1.3) * 0.2)
    layer.save("sky")


def far() -> None:
    """Hazy hillside packed with little houses and trees."""
    layer = Layer()
    ridge = 34 + 9 * np.sin(XX / 47) + 5 * np.sin(XX / 19 + 1)
    layer.paint(YY > ridge, LEAF_FAR, 0.45 + (SOFT - 0.5) * 0.7)
    roofs = [ramp("#7b8f9b", "#91a3aa"), ramp("#a98f87", "#bda59a"), ramp("#6f8f92", "#88a5a4")]
    walls = ramp("#a7b0ad", "#bdc3ba", "#d0d2c5")
    for y in range(44, 100, 10):
        for x in range(int(RNG.integers(0, 14)), W, 22):
            x += int(RNG.integers(-5, 6))
            w, h = int(RNG.integers(11, 18)), int(RNG.integers(7, 11))
            if RNG.random() < 0.72:
                layer.paint(box(x, y, x + w, y + h), walls, 0.8 - (XX - x) / w * 0.5)
                layer.paint(poly((x - 2, y), (x + 3, y - 5), (x + w - 3, y - 5), (x + w + 1, y)), roofs[int(RNG.integers(3))], 0.2 + (YY < y - 2))
                layer.paint(box(x + 3, y + 3, x + 6, y + 6) | box(x + w - 6, y + 3, x + w - 3, y + 6), LEAF_FAR, 0.1)
            else:
                foliage(layer, x + 6, y + 2, 8, 6, LEAF_FAR, size=4, count=9)
    layer.save("far")


def street() -> None:
    layer = Layer()
    # Garden on the terrace behind the stone wall
    layer.paint(poly((318, 110), (322, 60), (312, 20), (318, 18), (328, 52), (342, 14), (347, 16), (333, 66), (334, 110)), WOOD, 0.5 - (XX - 326) / 30 + (FINE - 0.5) * 0.5)
    foliage(layer, 200, 78, 44, 18, light=-0.12, size=8)
    foliage(layer, 306, 80, 40, 16, light=-0.12, size=8)
    foliage(layer, 335, 14, 62, 19, light=0.02, size=9)
    foliage(layer, 186, 60, 20, 14, light=0.0, size=7)

    # Stone terrace wall with steps climbing into the garden
    occlusion = -np.clip((YY - 116) / 12, 0, 1) * 0.2
    wall = box(160, 88, 360, WALL_BASE)
    layer.paint(wall, STONE, rubble(11, 4, occlusion - 0.04))
    layer.paint(box(160, 85, 360, 90), STONE, 0.78 - (XX % 19 == 0) * 0.4 + (FINE - 0.5) * 0.2)
    layer.paint(box(160, 90, 360, 92), STONE, 0.1)
    layer.paint(box(232, 82, 290, WALL_BASE), LEAF, 0.06)
    for i in range(9):
        top, inset = WALL_BASE - (i + 1) * 5, i * 1.2
        tread = box(234 + inset, top, 288 - inset, top + 2)
        layer.paint(box(234 + inset, top, 288 - inset, top + 5), STONE, 0.34 - i * 0.012 + (FINE - 0.5) * 0.15)
        layer.paint(tread, STONE, 0.74 - i * 0.03 + (FINE - 0.5) * 0.2)
    for x in (228, 288):
        pillar = box(x, 78, x + 8, WALL_BASE)
        layer.paint(pillar, STONE, 0.66 - (XX - x) / 16 - (YY % 12 == 0) * 0.25 + (FINE - 0.5) * 0.2 + occlusion)
        layer.outline(pillar)

    # Left: brick house
    house = box(0, 0, 166, WALL_BASE)
    layer.paint(house, BRICK, bricks((BROAD - 0.5) * 0.25 + occlusion - 0.04))
    layer.paint(box(0, 20, 168, 25), STONE, 0.72 - (YY - 20) * 0.09)
    layer.paint(box(0, 25, 166, 28), BRICK, 0.1)
    layer.paint(box(0, 114, 167, WALL_BASE), STONE, rubble(13, 8, occlusion))
    layer.paint(box(165, 0, 167, WALL_BASE), INK[None], 0)
    for x in (22, 118):
        window(layer, x, 0, x + 28, 12)
    window(layer, 114, 50, 146, 80)
    door = box(60, 44, 94, WALL_BASE)
    layer.paint(box(56, 40, 98, WALL_BASE), WOOD, 0.5)
    layer.paint(door, DOOR, 0.6 - ((XX - 60) % 8 == 7) * 0.3 + (SOFT - 0.5) * 0.3 + occlusion)
    layer.paint(box(66, 52, 88, 72), GLASS, 0.45 + ((XX + YY) % 22 < 5) * 0.3)
    layer.outline(box(66, 52, 88, 72))
    layer.outline(box(56, 40, 98, WALL_BASE))
    layer.paint(box(86, 88, 89, 92), CLOTH, 0.9)
    awning = poly((52, 30), (102, 30), (108, 43), (46, 43))
    layer.paint(awning, CLOTH, np.where((XX // 7) % 2, 0.88, 0.42) - (YY - 30) / 60)
    layer.outline(awning)
    layer.paint(box(54, 44, 101, 50), BRICK, 0.08)

    # Right: plastered garden wall and a tiled wooden gate
    garden = box(354, 66, W, WALL_BASE)
    streaks = ndimage.gaussian_filter(np.random.default_rng(6).random((H, W)), (9, 1))
    streaks = (streaks - streaks.mean()) / streaks.std()
    layer.paint(garden, PLASTER, 0.5 + (SOFT - 0.5) * 0.4 + streaks * 0.07 - np.clip((82 - YY) / 12, 0, 1) * 0.2)
    layer.paint(garden & (SOFT < 0.27) & (YY > 84), BRICK, bricks(0.1))
    layer.paint(box(354, 104, W, WALL_BASE), STONE, rubble(12, 15, occlusion))
    layer.paint(box(353, 66, 355, WALL_BASE), INK[None], 0)
    tiled_roof(layer, 346, 56, W + 12, 67, 3)
    layer.paint(box(355, 69, W, 73), PLASTER, 0.1)
    gate = box(392, 40, 460, WALL_BASE)
    layer.paint(gate, WOOD, 0.45 + (FINE - 0.5) * 0.2)
    leaves = box(399, 50, 453, WALL_BASE)
    layer.paint(leaves, WOOD, 0.74 - ((XX - 399) % 9 == 8) * 0.35 + (noise(1.5) - 0.5) * 0.12 + occlusion)
    layer.paint(leaves & ((XX == 426) | (YY % 26 < 2)), WOOD, 0.1)
    for x in (421, 431):
        layer.paint((XX - x) ** 2 + (YY - 90) ** 2 < 8, CLOTH, 0.85)
    layer.outline(gate)
    tiled_roof(layer, 378, 22, 474, 40, 5)
    layer.paint(box(393, 42, 459, 47), WOOD, 0.05)

    # Greenery taking over the buildings
    for x, y, rx, ry in ((158, 8, 16, 14), (160, 34, 10, 16), (155, 62, 8, 14), (161, 88, 7, 14), (8, 34, 18, 16), (4, 70, 10, 24)):
        foliage(layer, x, y, rx, ry, size=5, light=0.06)
    for x, y, rx, ry in ((368, 60, 20, 7), (490, 60, 26, 10), (500, 84, 14, 18), (474, 30, 12, 10), (214, 88, 16, 5), (308, 88, 18, 5), (182, 94, 12, 8), (342, 96, 10, 9)):
        foliage(layer, x, y, rx, ry, size=5, light=0.05)
    for x, rx in ((176, 13), (208, 10), (314, 14), (345, 10), (376, 12), (482, 16), (30, 16)):
        foliage(layer, x, WALL_BASE - 5, rx, 6, size=4.5, light=0.0)
    pot(layer, 107, WALL_BASE + 1)
    pot(layer, 121, WALL_BASE, 5)
    pot(layer, 49, WALL_BASE + 1, 7)
    layer.px[WALL_BASE + 3:] = 0
    layer.save("street")


def floor() -> None:
    """Stone paving seen in perspective, with moss by the wall and soft leaf shade."""
    layer = Layer()
    scale = np.maximum(YY - EYE, 1) / (FEET - EYE)
    world_x = (XX - CX) / scale
    depth = 260 / scale
    row = np.floor(depth / 26).astype(int)
    across = world_x + (row % 2) * 24 + 4800
    column = np.floor(across / 48).astype(int)
    tone = np.random.default_rng(3).random((64, 256))[row % 64, column % 256]
    joint_x = (across % 48) * scale < 1.0
    joint_y = np.vstack([np.zeros((1, W), bool), row[1:] != row[:-1]])
    lit = np.vstack([np.zeros((1, W), bool), joint_y[:-1]])
    dapple = ndimage.gaussian_filter(np.random.default_rng(9).random((H, W)), (2, 7))
    dapple = (dapple - dapple.mean()) / dapple.std()
    contact = np.clip(1 - (YY - WALL_BASE) / 9, 0, 1)
    value = 0.56 + tone * 0.15 + lit * 0.08 + (FINE - 0.5) * 0.12 - (dapple > 0.5) * 0.11 - contact * 0.42
    value = value - (joint_x | joint_y) * 0.28
    ground = YY >= WALL_BASE
    layer.paint(ground, PAVE, value)
    moss = ground & (YY < WALL_BASE + 9) & (SOFT + FINE * 0.4 > 0.72 + (YY - WALL_BASE) * 0.035)
    layer.paint(moss, LEAF, 0.35 + FINE * 0.35)
    weeds = np.random.default_rng(21)
    ys, xs = np.nonzero(ground & (joint_x | joint_y) & (YY > WALL_BASE + 6))
    for i in weeds.choice(len(ys), 14, replace=False):
        x, y = int(xs[i]), int(ys[i])
        layer.paint(poly((x - 2, y - 3), (x, y), (x + 1, y - 4), (x + 2, y), (x + 4, y - 2), (x + 1, y + 1)), LEAF, 0.55)
    layer.save("floor")


def menu() -> None:
    """Flat picture of the stage for the menu background."""
    image = Image.new("RGBA", (320, H))
    for name in ("sky", "far", "floor", "street"):
        image.alpha_composite(Image.open(OUT / f"{name}.png").crop((CX - 160, 0, CX + 160, H)))
    image.convert("RGB").save(OUT / "menu.png", optimize=True)


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for make in (sky, far, street, floor, menu):
        make()
