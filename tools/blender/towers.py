"""초고층 건물: tower-body 여섯 종류와 tower-top 두 종류. 쓰는 법은 kit.py에 있다.

tower-body 위에 폭이 6m 좁은 tower-top이 올라가, 둘레에 3m짜리 턱이 남는다. 턱은 달리고
착지하는 길이므로 밝은 테두리만 두고 장식을 놓지 않는다. tower-top의 한가운데에는 게임이
통신탑을 세운다. 외벽과 옥상은 도심 빌딩(offices.py)의 것을 함께 쓴다.
"""
import kit
import offices
from kit import WALL, Builder, export, make_material, rgb  # noqa: F401
from offices import BAY, REPEAT, Style, build_corners, build_roof, floor_lines, glass_facade

BODY_LOBBY = 5.0
PARAPET = 1.2
TOP_BASE = 0.6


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


def build_top_walls(body, style):
    """아래층 위에 올라가므로 로비 없이 낮은 띠에서 시작한다."""
    for side in range(4):
        wall = offices.Wall(body, side, style)
        for u0, u1 in zip(style.lines, style.lines[1:]):
            wall.patch("trim", u0, u1, 0, style.lobby)
            wall.patch("trim", u0, u1, style.eaves, style.height)
        style.build(wall, style)
        build_corners(wall, [0, *floor_lines(style), style.height])


def no_decorations(deco, top):
    """턱은 비워 둔다."""


def top_decorations(deco, top):
    offices.add_cooler(deco, top, 5.0, 10.4)
    offices.add_aircons(deco, top, (-6.6, -5.4), -11.4)
    offices.add_vents(deco, top, ((-11.0, 4.0), (-11.0, 4.7), (11.0, -4.4)))
    offices.add_rails(deco, top, ((-1, 1), (1, -1)), 4.0, 24)


def body_style(height, floors, louvers, shade, band, frame, stone):
    return Style(
        height=height,
        lobby=BODY_LOBBY,
        floors=floors,
        floor=(height - BODY_LOBBY - PARAPET) / floors,
        facade=lambda: glass_facade(shade, band, frame, 0.07),
        build=tall_floors,
        stone=stone,
        trim=rgb(226, 218, 200),
        roof=(rgb(140, 138, 134), rgb(172, 168, 160)),
        roof_worn=rgb(112, 112, 112),
        decorate=no_decorations,
        roughness=0.55,
        width=30,
        louvers=louvers,
    )


def top_style(height, floors):
    parapet = 1.0
    return Style(
        height=height,
        lobby=TOP_BASE,
        floors=floors,
        floor=(height - TOP_BASE - parapet) / floors,
        facade=lambda: glass_facade((rgb(34, 44, 66), rgb(104, 122, 158)), rgb(40, 46, 62), rgb(168, 172, 180), 0.07),
        build=tall_floors,
        stone=rgb(150, 152, 162),
        trim=rgb(226, 218, 200),
        roof=(rgb(84, 92, 112), rgb(112, 122, 142)),
        roof_worn=rgb(130, 130, 134),
        decorate=top_decorations,
        roughness=0.55,
        width=24,
        groups=(0, 3, 5, 7, 10),
    )


# 낮은 것부터 구릿빛, 청록빛, 짙은 남빛 유리
BRONZE = ((rgb(62, 46, 38), rgb(156, 122, 96)), rgb(66, 52, 44), rgb(168, 148, 124), rgb(158, 140, 120))
TEAL = ((rgb(26, 62, 70), rgb(92, 148, 150)), rgb(34, 58, 66), rgb(150, 164, 164), rgb(130, 144, 146))
NAVY = ((rgb(24, 34, 62), rgb(82, 104, 154)), rgb(28, 36, 58), rgb(164, 172, 188), rgb(120, 128, 146))

STYLES = {
    "tower-body-1": body_style(19, 4, (), *BRONZE),
    "tower-body-2": body_style(27, 6, (), *BRONZE),
    "tower-body-3": body_style(38, 10, (), *TEAL),
    "tower-body-4": body_style(54, 14, (7,), *TEAL),
    "tower-body-5": body_style(76, 21, (7, 15), *NAVY),
    "tower-body-6": body_style(100, 28, (7, 15, 23), *NAVY),
    "tower-top-low": top_style(11.5, 3),
    "tower-top-high": top_style(14.5, 4),
}


def halve(image):
    """그림을 가로세로 절반으로 줄인다."""
    return (image[::2, ::2] + image[1::2, ::2] + image[::2, 1::2] + image[1::2, 1::2]) / 4


def make(name):
    # 종류마다 불 켜진 창의 자리가 다르게 한다.
    kit.seed(20 + list(STYLES).index(name))
    style = STYLES[name]
    materials = [
        make_material(f"{name}-wall", style.facade(), style.roughness),
        # 여덟 종류가 함께 쓰이므로 부품 그림은 512px로 줄여 메모리를 아낀다.
        make_material(f"{name}-parts", halve(offices.atlas_texture(style)), 0.8),
    ]
    body, deco = Builder(offices.REGIONS), Builder(offices.REGIONS)
    if name.startswith("tower-top"):
        build_top_walls(body, style)
    else:
        offices.build_walls(body, style)
    build_roof(body, style)
    style.decorate(deco, style.height)
    return kit.finish(name, body, deco, materials)
