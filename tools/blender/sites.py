"""공사장 네 종류: site-deck, site-deck-high, site-plank, site-bridge. 쓰는 법은 kit.py에 있다.

충돌은 꽉 찬 상자이므로 옆면을 비워 두지 않고 안전망, 블록 벽, 거푸집으로 막는다.
바닥판은 네 변의 가운데 10m에 경사로와 발판이 붙는다. 장식은 귀퉁이에만 둔다.
발판과 다리 받침은 뛰어 디디는 곳이라 줄무늬 테두리로 눈에 띄게 하고 장식을 놓지 않는다.
"""
import math
from dataclasses import dataclass

import numpy as np

import kit
from kit import SIZE, Builder, beam, export, make_material, mix, noise, rgb  # noqa: F401

REGIONS = {
    "slab": (0, 0, 512, 512),
    "net": (512, 0, 256, 256),
    "net_b": (768, 0, 256, 256),
    "block": (512, 256, 256, 256),
    "form": (768, 256, 256, 256),
    "wood": (0, 512, 512, 256),
    "bricks": (512, 512, 128, 128),
    "orange": (640, 512, 64, 64),
    "white": (704, 512, 64, 64),
    "steel": (768, 512, 128, 64),
    "column": (512, 640, 256, 64),
    "primer": (768, 640, 256, 64),
    "board": (512, 704, 512, 64),
    "band": (0, 768, 1024, 64),
    "edge": (0, 832, 512, 64),
    "stripe": (512, 832, 512, 64),
}


# ---------- 텍스처 ----------
def net(seams):
    """먼지를 막는 초록 그물. 주름과 묶은 자리가 있다."""
    v, u = np.mgrid[0:256, 0:256] / 256
    sag = 0.5 + 0.5 * np.sin(u * math.pi * 2 * seams + 1.6 * np.sin(v * 5 + seams))
    base = mix(rgb(48, 84, 66), rgb(88, 128, 100), sag * 0.6 + 0.4 * noise(256, 256, 4, 4))
    weave = ((np.arange(256) % 4 < 1)[:, None] | (np.arange(256) % 4 < 1)[None, :])
    base = base * np.where(weave, 0.86, 1.0)[..., None]
    hem = (np.minimum(v, 1 - v) < 0.025) | (np.abs(u * seams % 1 - 0.5) > 0.49)
    return np.where(hem[..., None], rgb(140, 160, 144) * 0.8, base)


def blocks():
    """쌓다 만 콘크리트 블록 벽"""
    v, u = np.mgrid[0:256, 0:256] / 256
    row = np.floor(v * 14).astype(int)
    along = u * 8 + (row % 2) * 0.5
    tone = kit.rng.random((14, 9))[row, np.floor(along).astype(int)]
    joint = (along % 1 < 0.03) | (v * 14 % 1 < 0.07)
    base = rgb(150, 146, 138) * (0.8 + 0.28 * tone)[..., None] * (0.9 + 0.2 * noise(256, 256, 16, 3))[..., None]
    return np.where(joint[..., None], rgb(104, 100, 94), base)


def planks(height, width, rows, columns, dark, light):
    """나무 판자. 줄마다 이음매가 어긋난다."""
    v, u = np.mgrid[0:height, 0:width]
    v, u = v / height, u / width
    row = np.floor(v * rows).astype(int)
    along = u * columns + row * 0.37
    tone = kit.rng.random((rows, columns + rows))[row, np.floor(along).astype(int)]
    grain = noise(height, height, 6, 4)[:, :1] * 0.4 + noise(height, width, 48, 2) * 0.6
    base = mix(dark, light, 0.6 * tone + 0.4 * grain)
    gap = (v * rows % 1 < 0.05) | (along % 1 < 0.012)
    return np.where(gap[..., None], base * 0.45, base)


def atlas_texture():
    atlas = np.ones((SIZE, SIZE, 3)) * rgb(130, 126, 118)

    def put(name, image):
        x, y, w, h = REGIONS[name]
        atlas[y : y + h, x : x + w] = image

    def plain(name, color, contrast=0.25, cells=4):
        _, _, w, h = REGIONS[name]
        put(name, color * (1 - contrast / 2 + contrast * noise(h, w, cells, 3))[..., None])

    # 막 굳은 콘크리트 바닥: 이음선, 물 자국, 녹물
    n = 512
    slab = mix(rgb(142, 138, 130), rgb(182, 176, 164), noise(n, n, 3, 5))
    rust = np.clip((noise(n, n, 6, 4) - 0.63) * 6, 0, 1)
    slab = mix(slab, rgb(150, 104, 72), rust * 0.4) * (0.95 + 0.1 * kit.rng.random((n, n)))[..., None]
    v, u = np.mgrid[0:n, 0:n]
    edge = np.minimum(np.minimum(u, n - 1 - u), np.minimum(v, n - 1 - v))
    put("slab", slab * (1 - 0.35 * np.clip(1 - edge / 4, 0, 1))[..., None])

    put("net", net(3))
    put("net_b", net(2))
    put("block", blocks())
    form = planks(256, 256, 4, 2, rgb(142, 104, 62), rgb(186, 146, 94))
    form[:, 60:68] = form[:, 188:196] = rgb(112, 80, 48)
    put("form", form)
    put("wood", planks(256, 512, 8, 3, rgb(150, 116, 74), rgb(206, 170, 118)))
    put("board", planks(64, 512, 2, 3, rgb(140, 106, 66), rgb(192, 154, 104)))

    v, u = np.mgrid[0:128, 0:128] / 128
    row = np.floor(v * 10).astype(int)
    along = u * 6 + (row % 2) * 0.5
    joint = (along % 1 < 0.08) | (v * 10 % 1 < 0.14)
    put("bricks", np.where(joint[..., None], rgb(70, 40, 32), rgb(164, 84, 62) * (0.8 + 0.4 * kit.rng.random((10, 7))[row, along.astype(int)])[..., None]))

    plain("orange", rgb(226, 104, 44))
    plain("white", rgb(226, 224, 216))
    plain("steel", rgb(150, 154, 156))
    plain("column", rgb(162, 156, 146), 0.35, 8)
    plain("primer", rgb(138, 66, 50), 0.35, 8)
    plain("band", rgb(178, 172, 160), 0.35, 24)
    plain("edge", rgb(212, 206, 192), 0.25, 16)
    v, u = np.mgrid[0:64, 0:512]
    slant = ((u + v) // 32) % 2 == 0
    put("stripe", np.where(slant[..., None], rgb(232, 230, 222), rgb(222, 92, 40)) * (0.9 + 0.15 * noise(64, 512, 16, 3))[..., None])
    return atlas


# ---------- 모양 ----------
@dataclass(frozen=True)
class Style:
    width: float
    depth: float
    height: float
    # 층 수, 한 칸의 대략적인 너비
    levels: int
    bay: float
    # 가로대와 기둥의 굵기와 그림
    band: tuple
    post: tuple
    panels: tuple
    brace: tuple | None
    floor: str
    tile: float
    edge: tuple
    decorate: bool = False


INSET = 0.18


def place(style, side):
    """side 면의 자리를 알려 주는 함수. u는 왼쪽부터, z는 아래부터"""
    half_w, half_d = style.width / 2, style.depth / 2

    def at(u, depth, z):
        return [
            (u - half_w, -half_d + depth, z),
            (half_w - depth, u - half_d, z),
            (half_w - u, half_d - depth, z),
            (-half_w + depth, half_d - u, z),
        ][side]

    return at


def build_walls(body, style):
    band, band_name = style.band
    post, post_name = style.post
    step = style.height / style.levels
    for side in range(4):
        at = place(style, side)
        length = style.width if side % 2 == 0 else style.depth
        count = max(1, round(length / style.bay))
        # 기둥의 가운데. 양 끝 기둥은 모서리에 맞춘다.
        posts = [post / 2 + i * (length - post) / count for i in range(count + 1)]
        for level in range(style.levels):
            low, high = level * step, (level + 1) * step - band
            beam(body, at, (0, high + band / 2), (length, high + band / 2), band, band_name, INSET, upper=level + 1 < style.levels)
            for u in posts:
                beam(body, at, (u, low), (u, high), post, post_name, INSET)
            for i, (a, b) in enumerate(zip(posts, posts[1:])):
                a, b = a + post / 2, b - post / 2
                name = style.panels[kit.rng.integers(len(style.panels))]
                body.patch([at(a, INSET, low), at(b, INSET, low), at(b, INSET, high), at(a, INSET, high)], name)
                if style.brace and (i + level) % 2 == 0:
                    thick, brace_name = style.brace
                    rising = (i + level) % 4 == 0
                    ends = ((a, low + thick), (b, high - thick)) if rising else ((a, high - thick), (b, low + thick))
                    beam(body, at, *ends, thick, brace_name, INSET, 0.04)


def build_floor(body, style):
    top, (border, edge_name) = style.height, style.edge
    for side in range(4):
        at = place(style, side)
        length = style.width if side % 2 == 0 else style.depth
        count = max(1, round(length / 5))
        cuts = [length * i / count for i in range(count + 1)]
        for u0, u1 in zip(cuts, cuts[1:]):
            a, b = max(u0, border), min(u1, length - border)
            body.patch([at(u0, 0, top), at(u1, 0, top), at(b, border, top), at(a, border, top)], edge_name)
    w, d = style.width - 2 * border, style.depth - 2 * border
    nx, ny = max(1, round(w / style.tile)), max(1, round(d / style.tile))
    corners = [(0, 0), (1, 0), (1, 1), (0, 1)]
    for i in range(nx):
        for j in range(ny):
            points = [(-w / 2 + (i + a) * w / nx, -d / 2 + (j + b) * d / ny, top) for a, b in corners]
            # 판자는 결이 이어지게 두고, 콘크리트만 돌려 놓는다.
            turn = (i * 5 + j * 3 + i * j) % 4 if style.floor == "slab" else 0
            body.patch(points, style.floor, tuple(corners[(k + turn) % 4] for k in range(4)))


def add_cone(deco, x, y, top):
    deco.box((x - 0.2, y - 0.2, top), (x + 0.2, y + 0.2, top + 0.05), "orange")
    deco.cylinder(x, y, top + 0.05, top + 0.06, 0.15, "orange", 10, cap=0.55)


def add_rebar(deco, x, y, top):
    """기둥 자리에 솟은 철근"""
    for dx in (-0.16, 0.0, 0.16):
        for dy in (-0.16, 0.16):
            deco.box((x + dx - 0.015, y + dy - 0.015, top), (x + dx + 0.015, y + dy + 0.015, top + 0.75), "primer")
            deco.box((x + dx - 0.03, y + dy - 0.03, top + 0.75), (x + dx + 0.03, y + dy + 0.03, top + 0.82), "orange", bottom=True)


def add_rails(deco, half, top, sx, sy, reach=4.0):
    """귀퉁이의 주황색 난간"""
    inset, tall = 0.2, 0.95
    cx, cy = sx * (half - inset), sy * (half - inset)
    for i in range(4):
        for px, py in {(cx - sx * i * reach / 3, cy), (cx, cy - sy * i * reach / 3)}:
            deco.box((px - 0.03, py - 0.03, top), (px + 0.03, py + 0.03, top + tall), "white")
    for z in (0.5, tall):
        xs, ys = sorted((cx, cx - sx * reach)), sorted((cy, cy - sy * reach))
        deco.box((xs[0], cy - 0.03, top + z - 0.08), (xs[1], cy + 0.03, top + z), "orange", bottom=True)
        deco.box((cx - 0.03, ys[0], top + z - 0.08), (cx + 0.03, ys[1], top + z), "orange", bottom=True)


def decorate(deco, style):
    top, half = style.height, style.width / 2
    add_rails(deco, half, top, -1, 1)
    add_rails(deco, half, top, 1, -1)
    # 벽돌 더미와 받침
    x, y = 8.6, 12.0
    deco.box((x - 0.6, y - 0.45, top), (x + 0.6, y + 0.45, top + 0.12), "wood")
    deco.box((x - 0.55, y - 0.4, top + 0.12), (x + 0.55, y + 0.4, top + 0.8), "bricks")
    # 쌓아 둔 판자
    x, y = -12.0, -8.6
    for i in range(3):
        deco.box((x - 0.4, y - 1.2 + i * 0.1, top + i * 0.09), (x + 0.4, y + 1.1 + i * 0.06, top + i * 0.09 + 0.08), "board")
    add_rebar(deco, 12.3, 8.4, top)
    add_rebar(deco, -8.4, -12.3, top)
    for cx, cy in ((-7.8, 12.3), (12.3, -7.8), (7.6, 12.4)):
        add_cone(deco, cx, cy, top)


DECK = dict(
    width=26,
    depth=26,
    bay=5.1,
    band=(0.42, "band"),
    post=(0.55, "column"),
    panels=("net", "net", "net_b", "net_b", "block", "form"),
    brace=None,
    floor="slab",
    tile=5,
    edge=(0.4, "edge"),
    decorate=True,
)
STYLES = {
    # 10층까지 올린 콘크리트 골조
    "site-deck": Style(height=35.5, levels=10, **DECK),
    # 13층 골조
    "site-deck-high": Style(height=47.5, levels=13, **DECK),
    # 그물을 두른 비계 위의 나무 발판
    "site-plank": Style(
        width=14,
        depth=8,
        height=36.5,
        levels=15,
        bay=2.3,
        band=(0.2, "board"),
        post=(0.12, "steel"),
        panels=("net", "net_b"),
        brace=(0.09, "steel"),
        floor="wood",
        tile=4,
        edge=(0.35, "stripe"),
    ),
    # 붉은 철골 다리 받침
    "site-bridge": Style(
        width=10,
        depth=7,
        height=39.5,
        levels=11,
        bay=3.4,
        band=(0.45, "primer"),
        post=(0.45, "primer"),
        panels=("net", "net_b", "form"),
        brace=(0.22, "primer"),
        floor="wood",
        tile=3.5,
        edge=(0.35, "stripe"),
    ),
}


def make(name):
    kit.seed(30 + list(STYLES).index(name))
    style = STYLES[name]
    materials = [make_material(name, atlas_texture(), 0.9)]
    body, deco = Builder(REGIONS), Builder(REGIONS)
    build_walls(body, style)
    build_floor(body, style)
    if style.decorate:
        decorate(deco, style)
    return kit.finish(name, body, deco, materials)
