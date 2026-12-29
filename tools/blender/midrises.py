"""주택가 빌딩 세 종류: home-low, home-mid, home-high. 쓰는 법은 kit.py에 있다.

10층 안팎의 좁은 빌딩이다. 로비, 모서리 기둥, 옥상은 도심 빌딩(offices.py)의 것을 함께 쓴다.
"""
import numpy as np

import kit
import offices
from kit import SIZE, Builder, export, make_material, noise, rgb  # noqa: F401
from offices import BAY, FLOOR, Style, cells, glass_facade, ribbon_facade, ribbon_floors, rooms, tall_floors

WIDTH = 19.4
GROUPS = (0, 2, 5, 7)
# 한 칸에 하나씩 뚫린 창의 자리(m)
WINDOW = (0.35, 1.95, 0.85, 2.75)


def punched_facade(color):
    """판을 두른 벽에 창이 하나씩 뚫려 있다."""
    bay, floor, x, y = cells()
    wall = color * (0.88 + 0.2 * noise(SIZE, SIZE, 24, 4))[..., None]
    joint = (np.minimum(x, BAY - x) < 0.015) | (np.minimum(y, FLOOR - y) < 0.02)
    wall = np.where(joint[..., None], wall * 0.6, wall)
    x0, x1, y0, y1 = WINDOW
    height = (y - y0) / (y1 - y0)
    inside = rooms(bay, floor, x, height, (rgb(36, 46, 58), rgb(104, 124, 144)), 0.14, rgb(255, 246, 214))
    frame = (np.minimum(x - x0, x1 - x) < 0.06) | (np.minimum(y - y0, y1 - y) < 0.06) | (np.abs(x - (x0 + x1) / 2) < 0.03)
    inside = np.where(frame[..., None], rgb(58, 60, 64), inside)
    window = (x > x0) & (x < x1) & (height > 0) & (height < 1)
    return np.where(window[..., None], inside, wall)


def punched_floors(wall, style):
    depth = 0.25
    x0, x1, y0, y1 = WINDOW
    stretch = style.floor / FLOOR
    for i in range(style.floors):
        z = style.lobby + i * style.floor
        shift = kit.rng.integers(0, offices.REPEAT) / offices.REPEAT
        a, b = z + y0 * stretch, z + y1 * stretch
        wall.facade(style.left, style.right, z, a, 0, shift)
        wall.facade(style.left, style.right, b, z + style.floor, 0, shift)
        edge = style.left
        for k in range(style.groups[-1]):
            u0, u1 = style.left + k * BAY + x0, style.left + k * BAY + x1
            wall.facade(edge, u0, a, b, 0, shift)
            wall.facade(u0, u1, a, b, depth, shift)
            wall.reveal(u0, u1, a, b, depth)
            edge = u1
        wall.facade(edge, style.right, a, b, 0, shift)


def add_tank(deco, top, x, y):
    """옥상 귀퉁이의 물탱크"""
    deco.box((x - 1.0, y - 1.0, top), (x + 1.0, y + 1.0, top + 0.3), "gray")
    deco.cylinder(x, y, top + 0.3, top + 2.0, 0.9, "duct", 14, cap=0.25)


# 장식은 달리는 길과 귀퉁이의 수집품 자리를 피해 가장자리에 작게 둔다.
def low_decorations(deco, top):
    add_tank(deco, top, 5.6, 8.0)
    offices.add_aircons(deco, top, (-6.2, -5.0), -9.0)
    offices.add_vents(deco, top, ((-9.0, 4.2), (-9.0, 4.9)))
    offices.add_rails(deco, top, ((-1, 1), (1, -1)), 3.0, WIDTH)


def mid_decorations(deco, top):
    offices.add_cooler(deco, top, -5.4, 8.3)
    offices.add_aircons(deco, top, (4.2, 5.4), -9.0)
    offices.add_vents(deco, top, ((9.0, 4.4), (9.0, 5.1)))
    offices.add_rails(deco, top, ((1, 1), (-1, -1)), 3.0, WIDTH)


def high_decorations(deco, top):
    offices.add_cooler(deco, top, 5.2, -8.3)
    add_tank(deco, top, -5.8, -8.0)
    offices.add_vents(deco, top, ((-9.0, 4.2), (9.0, 4.2)))
    offices.add_rails(deco, top, ((-1, 1), (1, -1)), 3.0, WIDTH)


COMMON = dict(width=WIDTH, groups=GROUPS)
STYLES = {
    # 10층 아이보리 빌딩
    "home-low": Style(
        height=33,
        lobby=4.4,
        floors=9,
        floor=3.05,
        facade=lambda: punched_facade(rgb(206, 194, 172)),
        build=punched_floors,
        stone=rgb(188, 176, 156),
        trim=rgb(222, 214, 198),
        roof=(rgb(130, 130, 128), rgb(160, 160, 156)),
        roof_worn=rgb(100, 120, 110),
        decorate=low_decorations,
        roughness=0.85,
        **COMMON,
    ),
    # 10층 테라코타 빌딩
    "home-mid": Style(
        height=35,
        lobby=4.3,
        floors=9,
        facade=lambda: ribbon_facade(rgb(176, 112, 84)),
        build=ribbon_floors,
        stone=rgb(160, 102, 78),
        trim=rgb(214, 200, 182),
        roof=(rgb(58, 112, 84), rgb(84, 142, 106)),
        roof_worn=rgb(128, 134, 120),
        decorate=mid_decorations,
        roughness=0.8,
        **COMMON,
    ),
    # 11층 짙은 회색 유리 빌딩
    "home-high": Style(
        height=37,
        lobby=4.6,
        floors=10,
        floor=3.12,
        facade=lambda: glass_facade((rgb(40, 50, 60), rgb(124, 142, 152)), rgb(58, 60, 64), rgb(120, 122, 124), 0.16),
        build=tall_floors,
        stone=rgb(92, 94, 100),
        trim=rgb(196, 188, 176),
        roof=(rgb(136, 78, 58), rgb(166, 102, 78)),
        roof_worn=rgb(120, 116, 110),
        decorate=high_decorations,
        roughness=0.6,
        **COMMON,
    ),
}


def make(name):
    return offices.build(name, STYLES[name], 40 + list(STYLES).index(name))
