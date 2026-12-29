"""옥상 통신탑 antenna. 로프를 거는 곳이다. 쓰는 법은 kit.py에 있다.

로프는 충돌 상자의 면에 걸린다. 그래서 철골의 바깥 면을 상자에 맞추고, 바로 안쪽에
막힌 심을 두어 로프 끝이 허공에 떠 보이지 않게 한다. 그늘에서도 노랗게 보이도록 조금 빛난다.
"""
import numpy as np

import kit
from kit import Builder, export, make_material, mix, noise, rgb  # noqa: F401

NAME = "antenna"
HALF, HEIGHT = 1.25, 16.0
CORE = 0.22
POST = 0.3
LEVELS = 8
SIZE = 256

REGIONS = {
    "yellow": (0, 0, 512, 512),
    "core": (512, 0, 512, 512),
    "white": (0, 512, 256, 256),
    "red": (256, 512, 256, 256),
    "steel": (512, 512, 256, 256),
}


def texture():
    """1024 기준 자리표를 256px 그림에 줄여 담는다."""
    image = np.zeros((SIZE, SIZE, 3))
    scale = SIZE / kit.SIZE

    def put(name, color, contrast=0.2):
        x, y, w, h = (round(v * scale) for v in REGIONS[name])
        image[y : y + h, x : x + w] = color * (1 - contrast / 2 + contrast * noise(h, w, 4, 3))[..., None]

    put("yellow", rgb(255, 222, 70))
    put("core", rgb(222, 156, 24), 0.25)
    put("white", rgb(232, 230, 222))
    put("red", rgb(240, 60, 40))
    put("steel", rgb(150, 150, 148))
    return image


def face_at(side, u, depth, z):
    inward = HALF - depth
    return [(u, -inward, z), (inward, u, z), (-u, inward, z), (-inward, -u, z)][side]


def beam(body, side, start, end, width, name="yellow"):
    """한 면 위의 두 점 (u, z)를 잇는 납작한 철골. 바깥 면이 충돌 면과 같다."""
    (u0, z0), (u1, z1) = start, end
    length = np.hypot(u1 - u0, z1 - z0)
    along = ((u1 - u0) / length, (z1 - z0) / length)
    du, dz = -along[1] * width / 2, along[0] * width / 2
    front = [(u0 - du, z0 - dz), (u1 - du, z1 - dz), (u1 + du, z1 + dz), (u0 + du, z0 + dz)]
    at = lambda p, depth: face_at(side, p[0], depth, p[1])
    body.patch([at(p, 0) for p in front], name)
    for a, b in ((front[0], front[1]), (front[2], front[3])):
        body.patch([at(a, CORE), at(b, CORE), at(b, 0), at(a, 0)], name)


def make(name=NAME):
    kit.seed(7)
    materials = [make_material("antenna", texture(), 0.7, glow=0.55)]
    body, deco = Builder(REGIONS), Builder(REGIONS)
    inner = HALF - CORE
    step = HEIGHT / LEVELS
    body.box((-inner, -inner, 0), (inner, inner, HEIGHT - 0.1), "core")
    for x in (-HALF, HALF - POST):
        for y in (-HALF, HALF - POST):
            body.box((x, y, 0), (x + POST, y + POST, HEIGHT - 0.1), "yellow")
    # 꼭대기는 올라설 수 있는 평평한 판이다.
    body.box((-HALF, -HALF, HEIGHT - 0.3), (HALF, HALF, HEIGHT), "yellow", bottom=True)
    edge = HALF - POST
    for side in range(4):
        for i in range(LEVELS):
            z = i * step
            beam(body, side, (-edge, z + 0.13), (edge, z + 0.13), 0.26)
            low, high = z + 0.26, min(z + step, HEIGHT - 0.3)
            # 층마다 방향을 바꾼 빗대
            ends = ((-edge + 0.08, low), (edge - 0.08, high))
            if i % 2 == 1:
                ends = ((-edge + 0.08, high), (edge - 0.08, low))
            beam(body, side, *ends, 0.2)
    # 꼭대기 장식: 흰 안테나 판 셋, 가는 막대, 붉은 등
    top = HEIGHT
    for x, y in ((-0.75, -0.6), (0.75, -0.6), (0.0, 0.8)):
        deco.box((x - 0.05, y - 0.05, top), (x + 0.05, y + 0.05, top + 0.3), "steel")
        deco.box((x - 0.17, y - 0.09, top + 0.3), (x + 0.17, y + 0.09, top + 1.5), "white", bottom=True)
    deco.box((-0.05, -0.05, top), (0.05, 0.05, top + 2.4), "steel")
    deco.cylinder(0, 0, top + 2.4, top + 2.62, 0.13, "red", 8, cap=0.08)
    return kit.finish(name, body, deco, materials)
