"""타워 크레인의 기둥 crane-mast와 팔 crane-arm. 로프를 거는 곳이다. 쓰는 법은 kit.py에 있다.

통신탑(antenna.py)과 같은 방법으로, 바깥 면을 충돌 상자에 맞춘 철골 안쪽에 막힌 심을 둔다.
기둥은 팔의 한가운데가 아닌 자리에 놓이고 방향도 자리마다 달라, 팔은 앞뒤가 같게 만든다.
"""
import antenna
import kit
from kit import Builder, beam, export, make_material  # noqa: F401

REGIONS = antenna.REGIONS
HALF = 1.5
CORE = 0.25
POST = 0.36
TIE = 0.3
BRACE = 0.24


def lattice(body, at, start, end, panels):
    """v축(폭 3m)을 가로지르는 띠와 빗대를 u축을 따라 되풀이한다."""
    step = (end - start) / panels
    edge = HALF - POST
    for i in range(panels):
        u = start + i * step
        beam(body, at, (u + TIE / 2, -edge), (u + TIE / 2, edge), TIE, "yellow", CORE)
        a, b = (-edge, edge) if i % 2 == 0 else (edge, -edge)
        beam(body, at, (u + TIE + 0.08, a), (u + step - 0.08, b), BRACE, "yellow", CORE, 0.03)


def mast(body, deco):
    height = 63.5
    inner = HALF - CORE
    body.box((-inner, -inner, 0), (inner, inner, height - 0.1), "core")
    for x in (-HALF, HALF - POST):
        for y in (-HALF, HALF - POST):
            body.box((x, y, 0), (x + POST, y + POST, height - 0.1), "yellow")
    body.box((-HALF, -HALF, height - 0.4), (HALF, HALF, height), "yellow", bottom=True)
    # u는 높이, v는 가로. 바깥에서 볼 때 앞면이 되도록 가로를 뒤집는다.
    for side in range(4):
        def at(u, depth, v, side=side):
            inward = HALF - depth
            return [(-v, -inward, u), (inward, -v, u), (v, inward, u), (-inward, v, u)][side]

        lattice(body, at, 0, height - 0.4, 23)


def arm(body, deco):
    reach, height, panels = 27, 3.0, 18
    inner = HALF - CORE
    body.box((-reach + 0.05, -inner, CORE), (reach - 0.05, inner, height - 0.1), "core", bottom=True)
    for y in (-HALF, HALF - POST):
        for z in (0, height - POST - 0.05):
            # 끝판과 겹쳐 깜빡이지 않게 조금 짧게 한다.
            body.box((-reach + 0.02, y, z), (reach - 0.02, y + POST, z + POST), "yellow", bottom=True)
    for face in (
        lambda u, depth, v: (u, -HALF + depth, HALF + v),
        lambda u, depth, v: (-u, HALF - depth, HALF + v),
        lambda u, depth, v: (u, -v, depth),
    ):
        lattice(body, face, -reach + 0.02, reach - TIE - 0.02, panels)
        end = reach - TIE / 2 - 0.02
        beam(body, face, (end, -HALF + POST), (end, HALF - POST), TIE, "yellow", CORE)
    for x in (-reach, reach):
        points = [(x, -HALF, 0), (x, HALF, 0), (x, HALF, height), (x, -HALF, height)]
        body.patch(points if x > 0 else points[::-1], "yellow")
    # 윗면은 달릴 수 있는 평평한 길이다. 가로줄이 있어 얼마나 빨리 달리는지 보인다.
    step = 2 * reach / panels
    for i in range(panels):
        x0 = -reach + i * step
        for a, b, name in ((x0, x0 + 0.25, "core"), (x0 + 0.25, x0 + step, "yellow")):
            body.patch([(a, -HALF, height), (b, -HALF, height), (b, HALF, height), (a, HALF, height)], name)
    for y in (-HALF, HALF):
        points = [(-reach, y, height - 0.05), (reach, y, height - 0.05), (reach, y, height), (-reach, y, height)]
        body.patch(points if y < 0 else points[::-1], "yellow")
    # 양 끝의 붉은 등
    for x in (-reach + 0.3, reach - 0.3):
        for y in (-1.3, 1.3):
            deco.cylinder(x, y, height, height + 0.25, 0.1, "red", 8, cap=0.06)


SHAPES = {"crane-mast": mast, "crane-arm": arm}


def make(name):
    kit.seed(7)
    materials = [make_material(name, antenna.texture(), 0.7, glow=0.55)]
    body, deco = Builder(REGIONS), Builder(REGIONS)
    SHAPES[name](body, deco)
    return kit.finish(name, body, deco, materials)
