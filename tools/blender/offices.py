"""도심 빌딩 두 종류: office-low, office-high. 쓰는 법은 kit.py에 있다.

외벽은 네 칸 x 네 층짜리 무늬를 이어 붙인다. 창은 벽 안쪽으로 조금 들어가고, 옥상은
충돌과 같은 평평한 면이다. 옥상 한가운데에는 게임이 통신탑을 세우므로 비워 둔다.
"""
from dataclasses import dataclass
from typing import Callable

import numpy as np

import kit
from kit import SIZE, WALL, Builder, export, glass, make_material, mix, noise, rect, rgb  # noqa: F401

BAY = 2.3
FLOOR = 3.3
REPEAT = 4
BORDER = 0.4

REGIONS = {
    "roof": (0, 0, 512, 512),
    "lobby": (512, 0, 512, 256),
    "entrance": (512, 256, 512, 256),
    "stone": (0, 512, 256, 256),
    "trim": (0, 768, 1024, 64),
    "gray": (256, 512, 64, 64),
    "rust": (320, 512, 64, 64),
    "aircon": (384, 512, 160, 120),
    "louver": (544, 512, 160, 120),
    "fan": (704, 512, 128, 128),
    "duct": (832, 512, 128, 128),
}


# ---------- 외벽 무늬 ----------
def cells():
    """픽셀마다 (칸, 층, 칸 안의 가로 m, 층 안의 높이 m)"""
    row, column = np.mgrid[0:SIZE, 0:SIZE]
    along, up = column / SIZE * REPEAT, (1 - (row + 0.5) / SIZE) * REPEAT
    return along.astype(int), up.astype(int), (along % 1) * BAY, (up % 1) * FLOOR


def rooms(bay, floor, x, height, shade, lit_share, lamp):
    """유리창 안쪽. 칸마다 밝기, 블라인드, 불 켜진 방이 다르다. height는 창 안의 높이 비율이다."""
    pane = bay * 2 + (x > BAY / 2)
    pick = kit.rng.random((3, REPEAT * 2, REPEAT))[:, pane, floor]
    color = mix(shade[0], shade[1], np.clip(height, 0, 1)) * (0.82 + 0.36 * pick[0])[..., None]
    blind = (pick[1] < 0.4) & (height > 1 - pick[1] * 1.6)
    color = np.where(blind[..., None], rgb(150, 150, 146) * 0.9, color)
    lit = pick[2] < lit_share
    warm = mix(rgb(196, 142, 78), rgb(255, 222, 156), np.clip(height * 1.2, 0, 1))
    color = np.where(lit[..., None], warm, color)
    ceiling = lit & (np.abs(height - 0.86) < 0.05) & (np.abs((x % (BAY / 2)) - BAY / 4) < 0.35)
    return np.where(ceiling[..., None], lamp, color)


def ribbon_facade(color=rgb(192, 176, 152)):
    """돌로 두른 벽과 가로로 긴 띠창"""
    bay, floor, x, y = cells()
    stone = color * (0.84 + 0.3 * noise(SIZE, SIZE, 24, 4))[..., None]
    stone *= (0.92 + 0.14 * kit.rng.random((REPEAT * 2, REPEAT * 6))[bay * 2 + (x > BAY / 2), floor * 6 + (y / 0.55).astype(int).clip(0, 5)])[..., None]
    joint = (np.minimum(x % 1.15, 1.15 - x % 1.15) < 0.012) | (np.minimum(y % 0.55, 0.55 - y % 0.55) < 0.016)
    stone = np.where(joint[..., None], stone * 0.62, stone)
    height = (y - LOW_WINDOW[0]) / (LOW_WINDOW[1] - LOW_WINDOW[0])
    window = (height > 0) & (height < 1)
    inside = rooms(bay, floor, x, height, (rgb(40, 48, 58), rgb(98, 112, 130)), 0.08, rgb(255, 246, 214))
    frame = (np.minimum(x, BAY - x) < 0.05) | (np.abs(x - BAY / 2) < 0.03) | (np.minimum(height, 1 - height) < 0.035)
    inside = np.where(frame[..., None], rgb(62, 58, 54), inside)
    return np.where(window[..., None], inside, stone)


def glass_facade(shade=(rgb(38, 74, 98), rgb(104, 152, 176)), band_color=rgb(44, 62, 80), frame_color=rgb(150, 160, 168), lit_share=0.13):
    """층 사이에 짙은 띠가 있는 유리벽. shade는 유리의 아래쪽과 위쪽 색"""
    bay, floor, x, y = cells()
    height = (y - 0.6) / (FLOOR - 0.6)
    inside = rooms(bay, floor, x, height, shade, lit_share, rgb(255, 248, 224))
    # 비스듬히 비친 하늘빛
    sheen = np.clip(1 - np.abs(((x + y * 0.6) % 2.3) - 1.0) / 0.35, 0, 1) * 0.12
    inside = mix(inside, rgb(214, 206, 214), sheen)
    band = band_color * (0.9 + 0.2 * noise(SIZE, SIZE, 16, 3))[..., None]
    wall = np.where((y < 0.6)[..., None], band, inside)
    frame = (np.minimum(x, BAY - x) < 0.04) | (np.abs(x - BAY / 2) < 0.022) | (np.abs(y - 0.6) < 0.035) | (y < 0.035)
    return np.where(frame[..., None], frame_color, wall)


def lobby(entrance):
    image = glass(256, 512) * 0.95
    glow = np.exp(-(((np.linspace(0, 1, 256) - 0.25) / 0.35) ** 2))[:, None] * np.ones((1, 512))
    image = mix(image, rgb(232, 184, 118), glow * 0.55)
    frame = rgb(70, 72, 76)
    for i in range(7):
        rect(image, max(0, i / 6 - 0.006), 0, min(1, i / 6 + 0.006), 1, frame)
    rect(image, 0, 0, 1, 0.04, frame)
    rect(image, 0, 0.3, 1, 0.325, frame)
    rect(image, 0, 0.96, 1, 1, frame)
    if entrance:
        rect(image, 0.33, 0.3, 0.67, 1, rgb(196, 200, 204))
        for x0, x1 in ((0.35, 0.495), (0.505, 0.65)):
            rect(image, x0, 0.34, x1, 0.97, rgb(244, 206, 144))
            rect(image, 0.485 if x0 < 0.4 else 0.508, 0.6, 0.492 if x0 < 0.4 else 0.515, 0.78, frame)
    return image


def atlas_texture(style):
    atlas = np.ones((SIZE, SIZE, 3)) * rgb(120, 120, 120)

    def put(name, image):
        x, y, w, h = REGIONS[name]
        atlas[y : y + h, x : x + w] = image

    n = 512
    paint = mix(*style.roof, noise(n, n, 3, 5))
    worn = np.clip((noise(n, n, 5, 5) - 0.6) * 7, 0, 1)
    paint = mix(paint, style.roof_worn, worn * 0.35) * (0.94 + 0.12 * kit.rng.random((n, n)))[..., None]
    v, u = np.mgrid[0:n, 0:n]
    edge = np.minimum(np.minimum(u, n - 1 - u), np.minimum(v, n - 1 - v))
    put("roof", paint * (1 - 0.35 * np.clip(1 - edge / 4, 0, 1))[..., None])
    put("lobby", lobby(False))
    put("entrance", lobby(True))

    stone = style.stone * (0.86 + 0.26 * noise(256, 256, 8, 4))[..., None]
    v, u = np.mgrid[0:256, 0:256]
    stone[(v % 85 < 2) | (u % 128 < 2)] *= 0.65
    put("stone", stone)
    put("trim", style.trim * (0.86 + 0.24 * noise(SIZE, SIZE, 24, 3)[:64])[..., None])
    put("gray", rgb(150, 150, 148) * (0.9 + 0.15 * noise(64, 64, 4, 2))[..., None])
    put("rust", mix(rgb(92, 54, 38), rgb(158, 88, 50), noise(64, 64, 6, 3)))

    def ring(height, width, cx, cy, radius, base):
        image = np.ones((height, width, 3)) * base
        y, x = np.mgrid[0:height, 0:width]
        distance = np.hypot(x - cx, y - cy)
        image[distance < radius] = rgb(58, 60, 62)
        image[(distance < radius) & (distance % 8 < 2)] = rgb(150, 150, 146)
        return image * (0.92 + 0.12 * noise(height, width, 4, 3))[..., None]

    put("aircon", ring(120, 160, 62, 60, 48, rgb(206, 202, 190)))
    put("fan", ring(128, 128, 64, 64, 54, rgb(186, 190, 190)))
    slats = 0.62 + 0.38 * (np.arange(120) % 12 > 4)
    put("louver", rgb(188, 192, 192) * slats[:, None, None] * (0.9 + 0.14 * noise(120, 160, 4, 3))[..., None])
    seams = 0.8 + 0.2 * (np.arange(128) % 32 > 2)
    put("duct", rgb(184, 188, 190) * seams[None, :, None] * (0.88 + 0.18 * noise(128, 128, 4, 3))[..., None])
    return atlas


# ---------- 모양 ----------
@dataclass(frozen=True)
class Style:
    height: float
    lobby: float
    floors: int
    facade: Callable
    build: Callable
    stone: np.ndarray
    trim: np.ndarray
    roof: tuple
    roof_worn: np.ndarray
    decorate: Callable
    roughness: float
    width: float = 29.5
    # 모서리 기둥 사이를 나누는 자리. 칸 수로 적는다.
    groups: tuple = (0, 3, 6, 9, 12)
    floor: float = FLOOR
    # 유리 대신 환기창을 두는 층. 높은 건물을 몇 덩어리로 나눠 보이게 한다.
    louvers: tuple = ()

    @property
    def eaves(self):
        """맨 위층의 천장. 그 위는 옥상까지 이어지는 띠다."""
        return self.lobby + self.floors * self.floor

    @property
    def left(self):
        """왼쪽 모서리 기둥의 폭"""
        return (self.width - self.groups[-1] * BAY) / 2

    @property
    def right(self):
        return self.width - self.left

    @property
    def lines(self):
        return [self.left + bays * BAY for bays in self.groups]


def place(width, side, u, depth, z):
    """side 면을 밖에서 볼 때 왼쪽에서 u만큼, 안쪽으로 depth만큼 들어간 자리"""
    along, inward = u - width / 2, width / 2 - depth
    return [(along, -inward, z), (inward, along, z), (-along, inward, z), (-inward, -along, z)][side]


class Wall:
    """건물의 한 면"""

    def __init__(self, body, side, style):
        self.body, self.side, self.style = body, side, style

    def at(self, u, depth, z):
        return place(self.style.width, self.side, u, depth, z)

    def quad(self, u0, u1, z0, z1, depth=0.0):
        return [self.at(*p) for p in ((u0, depth, z0), (u1, depth, z0), (u1, depth, z1), (u0, depth, z1))]

    def facade(self, u0, u1, z0, z1, depth=0.0, along=0.0):
        """외벽 무늬를 자리에 맞춰 붙인다. 면마다 한 칸씩, 층마다 along만큼 어긋나게 해 똑같아 보이지 않게 한다."""
        shift = self.side / REPEAT
        uv = lambda u, z: ((u - self.style.left) / (BAY * REPEAT) + shift + along, (z - self.style.lobby) / (self.style.floor * REPEAT) + shift)
        self.body.face(self.quad(u0, u1, z0, z1, depth), [uv(u0, z0), uv(u1, z0), uv(u1, z1), uv(u0, z1)], WALL)

    def patch(self, name, u0, u1, z0, z1, depth=0.0):
        self.body.patch(self.quad(u0, u1, z0, z1, depth), name)

    def stone(self, u0, u1, z0, z1):
        w, h = min(1, (u1 - u0) / FLOOR), min(1, (z1 - z0) / FLOOR)
        self.body.patch(self.quad(u0, u1, z0, z1), "stone", ((0, 0), (w, 0), (w, h), (0, h)))

    def reveal(self, u0, u1, z0, z1, depth):
        """안으로 들어간 자리의 네 옆면"""
        at = self.at
        # 땅에 닿는 바닥은 도로와 겹쳐 깜빡이므로 만들지 않는다.
        if z0 > 0:
            self.body.patch([at(u0, 0, z0), at(u1, 0, z0), at(u1, depth, z0), at(u0, depth, z0)], "trim")
        self.body.patch([at(u0, depth, z1), at(u1, depth, z1), at(u1, 0, z1), at(u0, 0, z1)], "trim")
        self.body.patch([at(u0, 0, z0), at(u0, depth, z0), at(u0, depth, z1), at(u0, 0, z1)], "trim")
        self.body.patch([at(u1, depth, z0), at(u1, 0, z0), at(u1, 0, z1), at(u1, depth, z1)], "trim")

    def fin(self, u, width, z0, z1, depth):
        """유리 앞으로 나온 세로 창틀. 앞면이 충돌 면과 같다."""
        at = self.at
        a, b = u - width / 2, u + width / 2
        self.patch("trim", a, b, z0, z1)
        self.body.patch([at(a, depth, z0), at(a, 0, z0), at(a, 0, z1), at(a, depth, z1)], "trim")
        self.body.patch([at(b, 0, z0), at(b, depth, z0), at(b, depth, z1), at(b, 0, z1)], "trim")


LOW_WINDOW = (1.1, 2.9)


def ribbon_floors(wall, style):
    depth = 0.25
    left, right = style.left, style.right
    for i in range(style.floors):
        z = style.lobby + i * style.floor
        a, b = z + LOW_WINDOW[0], z + LOW_WINDOW[1]
        shift = kit.rng.integers(0, REPEAT) / REPEAT
        wall.facade(left, right, z, a, 0, shift)
        wall.facade(left, right, a, b, depth, shift)
        wall.reveal(left, right, a, b, depth)
        wall.facade(left, right, b, z + style.floor, 0, shift)


def tall_floors(wall, style):
    """층마다 무늬의 다른 자리를 골라, 높은 벽에서도 같은 창이 되풀이되어 보이지 않게 한다."""
    depth = 0.2
    left, right = style.left, style.right
    levels = floor_lines(style)
    start = None
    for i, (z0, z1) in enumerate(zip(levels, levels[1:])):
        if i in style.louvers:
            for u0, u1 in zip(style.lines, style.lines[1:]):
                wall.patch("louver", u0, u1, z0, z1)
        else:
            if start is None:
                start = z0
            row, shift = kit.rng.integers(0, REPEAT, 2)
            uv = lambda u, v: ((u - left) / (BAY * REPEAT) + shift / REPEAT, (row + v) / REPEAT)
            wall.body.face(wall.quad(left, right, z0, z1, depth), [uv(left, 0), uv(right, 0), uv(right, 1), uv(left, 1)], WALL)
        ends = i + 1 == style.floors or i + 1 in style.louvers
        if ends and start is not None:
            wall.reveal(left, right, start, z1, depth)
            for k in range(1, style.groups[-1]):
                wall.fin(left + k * BAY, 0.14, start, z1, depth)
            start = None


def build_walls(body, style):
    for side in range(4):
        wall = Wall(body, side, style)
        # 1층: 기둥 사이로 조금 들어간 유리 로비
        glass_top = style.lobby - 0.7
        for i, (u0, u1) in enumerate(zip(style.lines, style.lines[1:])):
            a, b = u0 + 0.35, u1 - 0.35
            wall.stone(u0, a, 0, glass_top)
            wall.stone(b, u1, 0, glass_top)
            wall.patch("entrance" if side % 2 == 0 and i == 1 else "lobby", a, b, 0, glass_top, 0.5)
            wall.reveal(a, b, 0, glass_top, 0.5)
            wall.patch("trim", u0, u1, glass_top, style.lobby)
            wall.patch("trim", u0, u1, style.eaves, style.height)
        style.build(wall, style)
        # 모서리 기둥
        build_corners(wall, [0, glass_top, *floor_lines(style), style.height])


def floor_lines(style):
    return [style.lobby + i * style.floor for i in range(style.floors + 1)]


def build_corners(wall, levels):
    style = wall.style
    for z0, z1 in zip(levels, levels[1:]):
        wall.stone(0, style.left, z0, z1)
        wall.stone(style.right, style.width, z0, z1)


def build_roof(body, style):
    top, width = style.height, style.width
    lines = [0, *style.lines, width]
    for side in range(4):
        # 밝은 테두리로 옥상 끝을 알아보기 쉽게 한다. 귀퉁이는 비스듬히 만난다.
        for u0, u1 in zip(lines, lines[1:]):
            a, b = max(u0, BORDER), min(u1, width - BORDER)
            points = [place(width, side, *p, top) for p in ((u0, 0), (u1, 0), (b, BORDER), (a, BORDER))]
            body.patch(points, "trim")
    count = round(width / 5)
    step = (width - 2 * BORDER) / count
    corners = [(0, 0), (1, 0), (1, 1), (0, 1)]
    for i in range(count):
        for j in range(count):
            x, y = -width / 2 + BORDER + i * step, -width / 2 + BORDER + j * step
            points = [(x + a * step, y + b * step, top) for a, b in corners]
            turn = (i * 5 + j * 3 + i * j) % 4
            body.patch(points, "roof", tuple(corners[(k + turn) % 4] for k in range(4)))


# ---------- 옥상 장식 ----------
def add_aircons(deco, top, lefts, y):
    for x in lefts:
        deco.box((x, y, top + 0.1), (x + 0.95, y + 0.4, top + 0.9), "gray", front="aircon", bottom=True)
        for foot in (x + 0.08, x + 0.79):
            deco.box((foot, y, top), (foot + 0.08, y + 0.4, top + 0.1), "rust")


def add_cooler(deco, top, x, y):
    """위에 큰 날개가 달린 냉방기"""
    r = 0.75
    deco.box((x - r, y - r, top + 0.15), (x + r, y + r, top + 1.25), "louver", bottom=True)
    deco.patch([(x + a * r, y + b * r, top + 1.26) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))], "fan")
    for a in (-0.6, 0.52):
        deco.box((x + a, y - r, top), (x + a + 0.08, y + r, top + 0.15), "rust")


def add_vents(deco, top, spots):
    for x, y in spots:
        deco.cylinder(x, y, top, top + 0.7, 0.1, "gray", 8)
        deco.cylinder(x, y, top + 0.6, top + 0.75, 0.18, "gray", 8, cap=0.08)


def add_rails(deco, top, corners, reach=5.0, width=29.5):
    """귀퉁이의 난간. 뛰어넘을 가장자리는 비워 둔다. corners는 (x 방향, y 방향)"""
    inset, tall = 0.2, 0.95
    for sx, sy in corners:
        cx, cy = sx * (width / 2 - inset), sy * (width / 2 - inset)
        for i in range(5):
            for px, py in {(cx - sx * i * reach / 4, cy), (cx, cy - sy * i * reach / 4)}:
                deco.box((px - 0.03, py - 0.03, top), (px + 0.03, py + 0.03, top + tall), "gray")
        for z in (0.5, tall):
            xs, ys = sorted((cx, cx - sx * reach)), sorted((cy, cy - sy * reach))
            deco.box((xs[0], cy - 0.03, top + z - 0.05), (xs[1], cy + 0.03, top + z), "gray", bottom=True)
            deco.box((cx - 0.03, ys[0], top + z - 0.05), (cx + 0.03, ys[1], top + z), "gray", bottom=True)


# 장식은 길 안내 화살표(가운데 축, 대각선), 도전 지점, 귀퉁이의 수집품 자리를 피해 가장자리에 둔다.
def low_decorations(deco, top):
    add_cooler(deco, top, 5.0, 13.0)
    add_cooler(deco, top, 7.0, 13.0)
    add_aircons(deco, top, (-8.4, -7.2, -6.0), -13.9)
    add_vents(deco, top, ((-13.6, 5.0), (-13.6, 5.7), (13.6, -5.5)))
    add_rails(deco, top, ((-1, 1), (1, -1)))


def high_decorations(deco, top):
    # 옥상 가장자리를 따라가는 환기 덕트
    deco.box((-13.9, 4.2, top + 0.2), (-13.3, 8.6, top + 0.75), "duct", bottom=True)
    deco.box((-13.9, 8.0, top), (-13.3, 8.6, top + 0.2), "duct")
    deco.box((-13.9, 4.2, top), (-13.3, 4.8, top + 0.2), "duct")
    add_cooler(deco, top, -6.0, -13.0)
    add_aircons(deco, top, (4.6, 5.8, 7.0, 8.2), -13.9)
    add_vents(deco, top, ((6.0, 13.6), (6.8, 13.6), (13.6, 5.2)))
    add_rails(deco, top, ((1, 1), (-1, -1)))


STYLES = {
    # 17층 베이지 석재 빌딩
    "office-low": Style(
        height=58.5,
        lobby=4.6,
        floors=16,
        facade=ribbon_facade,
        build=ribbon_floors,
        stone=rgb(186, 170, 146),
        trim=rgb(198, 188, 170),
        roof=(rgb(130, 130, 128), rgb(160, 160, 156)),
        roof_worn=rgb(100, 120, 110),
        decorate=low_decorations,
        roughness=0.8,
    ),
    # 18층 푸른 유리 빌딩
    "office-high": Style(
        height=63.5,
        lobby=5.0,
        floors=17,
        floor=3.36,
        louvers=(8,),
        facade=glass_facade,
        build=tall_floors,
        stone=rgb(128, 142, 156),
        trim=rgb(188, 196, 202),
        roof=(rgb(58, 112, 84), rgb(84, 142, 106)),
        roof_worn=rgb(128, 134, 120),
        decorate=high_decorations,
        roughness=0.6,
    ),
}


def build(name, style, seed):
    kit.seed(seed)
    materials = [
        make_material(f"{name}-wall", style.facade(), style.roughness),
        make_material(f"{name}-parts", atlas_texture(style), 0.8),
    ]
    body, deco = Builder(REGIONS), Builder(REGIONS)
    build_walls(body, style)
    build_roof(body, style)
    style.decorate(deco, style.height)
    return kit.finish(name, body, deco, materials)


def make(name):
    return build(name, STYLES[name], 7)
