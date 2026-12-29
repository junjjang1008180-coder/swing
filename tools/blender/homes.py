"""주택가 건물 세 종류: home-low, home-mid, home-high.

블렌더 안에서 이 파일을 실행한 뒤 make("home-mid")를 부르면 같은 이름의 장면에 모델이
만들어지고, export(경로)로 내보낸다. 모습은 STYLES에서 고친다.

크기는 docs/MODELS.md의 표와 같다. 옥상은 충돌과 같은 평평한 면이고, 창과 베란다는
벽 안쪽으로 파서 상자 밖으로 나가지 않는다. 옥상 장식은 deco 물체에 모은다.
"""
import math
from dataclasses import dataclass
from typing import Callable

import bpy
import numpy as np

SIDE = 19.4
HALF = SIDE / 2
SIZE = 1024
WALL_TILE = 2.4
rng = np.random.default_rng(7)


# ---------- 텍스처 ----------
def noise(height, width, cells, octaves=4):
    """이어 붙여도 티가 나지 않는 부드러운 잡음(0~1)"""
    total = np.zeros((height, width))
    weight = 0.0
    for octave in range(octaves):
        n = cells * 2**octave
        grid = rng.random((n, n))
        y = np.arange(height) / height * n
        x = np.arange(width) / width * n
        y0, x0 = y.astype(int), x.astype(int)
        fy, fx = y - y0, x - x0
        fy, fx = (fy * fy * (3 - 2 * fy))[:, None], (fx * fx * (3 - 2 * fx))[None, :]
        y1, x1 = (y0 + 1) % n, (x0 + 1) % n
        y0, x0 = y0 % n, x0 % n
        low = grid[np.ix_(y0, x0)] * (1 - fx) + grid[np.ix_(y0, x1)] * fx
        high = grid[np.ix_(y1, x0)] * (1 - fx) + grid[np.ix_(y1, x1)] * fx
        total += (low * (1 - fy) + high * fy) * 0.5**octave
        weight += 0.5**octave
    return total / weight


def rgb(*color):
    return np.array(color, dtype=float) / 255


def mix(a, b, t):
    t = np.asarray(t)[..., None]
    return a * (1 - t) + b * t


def brick_texture(dark_brick, light_brick, joint_color):
    v, u = np.mgrid[0:SIZE, 0:SIZE] / SIZE
    course = np.floor(v * 36).astype(int)
    along = u * 12 + (course % 2) * 0.5
    column = np.floor(along).astype(int) % 12
    fu, fv = along % 1, (v * 36) % 1
    gap_u = np.minimum(fu, 1 - fu) * 200
    gap_v = np.minimum(fv, 1 - fv) * 66.7
    mortar = 1 - np.clip((np.minimum(gap_u, gap_v) - 4.0) / 2.5, 0, 1)
    tone = rng.random((36, 12))[course, column]
    base = mix(dark_brick, light_brick, tone)
    dark = rng.random((36, 12))[course, column] > 0.9
    base = np.where(dark[..., None], base * 0.7, base)
    base = base * (0.86 + 0.28 * noise(SIZE, SIZE, 32, 3))[..., None]
    joint = joint_color * (0.85 + 0.3 * noise(SIZE, SIZE, 64, 2))[..., None]
    return mix(base, joint, mortar) * (0.93 + 0.14 * noise(SIZE, SIZE, 3, 2))[..., None]


def tile_texture(color, joint_color):
    """한 변이 10cm인 외벽 타일"""
    v, u = np.mgrid[0:SIZE, 0:SIZE] / SIZE * 24
    tone = rng.random((24, 24))[v.astype(int), u.astype(int)]
    fu, fv = u % 1, v % 1
    gap = np.minimum(np.minimum(fu, 1 - fu), np.minimum(fv, 1 - fv)) * SIZE / 24
    joint = 1 - np.clip((gap - 1.2) / 1.5, 0, 1)
    base = color * (0.88 + 0.18 * tone)[..., None]
    grime = 0.9 + 0.2 * noise(SIZE, SIZE, 3, 4)
    return mix(base, joint_color, joint) * grime[..., None]


# 아틀라스 안의 자리: x, y(위에서부터), 너비, 높이
REGIONS = {
    "roof": (0, 0, 512, 512),
    "balcony_a": (512, 0, 512, 214),
    "balcony_b": (512, 214, 512, 214),
    "window_a": (512, 428, 200, 200),
    "window_b": (712, 428, 200, 200),
    "stairs": (0, 512, 266, 200),
    "door": (266, 512, 220, 286),
    "concrete": (0, 800, 1024, 96),
    "tank": (512, 640, 128, 128),
    "rust": (640, 640, 64, 64),
    "aircon": (712, 640, 160, 120),
    "gray": (880, 640, 64, 64),
    "pipe": (944, 640, 64, 64),
    "shutter": (0, 896, 384, 128),
    "cloth": (384, 896, 128, 128),
    "jar": (512, 896, 128, 128),
}


def glass(height, width):
    """해 질 녘 하늘이 비친 유리: 위는 밝고 아래는 어둡다."""
    v = np.linspace(0, 1, height)[:, None] * np.ones((1, width))
    return mix(rgb(118, 128, 150), rgb(38, 46, 60), np.clip(v * 1.3, 0, 1))


def rect(image, x0, y0, x1, y1, color):
    h, w = image.shape[:2]
    image[round(y0 * h) : round(y1 * h), round(x0 * w) : round(x1 * w)] = color


def sash(width, height, panes, curtain, bright):
    """흰 새시 창. curtain은 커튼이 가린 칸들"""
    image = glass(height, width)
    frame = rgb(214, 210, 200)
    for i in range(panes):
        a, b = i / panes, (i + 1) / panes
        if i in curtain:
            folds = 0.86 + 0.1 * np.sin(np.linspace(0, 40, round((b - a) * width)))
            cloth = (rgb(236, 196, 128) if bright else rgb(176, 166, 150)) * folds[None, :, None]
            x0 = round(a * width)
            top, bottom = round(0.05 * height), round(0.95 * height)
            image[top:bottom, x0 : x0 + cloth.shape[1]] = cloth[:, : width - x0]
    pixel = 1 / width
    for i in range(panes + 1):
        x = i / panes
        rect(image, max(0, x - 5 * pixel), 0, min(1, x + 5 * pixel), 1, frame)
    rect(image, 0, 0, 1, 0.045, frame)
    rect(image, 0, 0.955, 1, 1, frame * 0.9)
    return image


def atlas_texture(style):
    atlas = np.ones((SIZE, SIZE, 3)) * rgb(120, 116, 110)

    def put(name, image):
        x, y, w, h = REGIONS[name]
        atlas[y : y + h, x : x + w] = image

    # 방수 페인트. 한 판의 가장자리에 이음선이 있어 여러 장을 이어도 자연스럽다.
    n = 512
    paint = mix(*style.roof, noise(n, n, 3, 5))
    worn = np.clip((noise(n, n, 5, 5) - 0.6) * 7, 0, 1)
    paint = mix(paint, style.roof_worn, worn * 0.35)
    stain = np.clip((noise(n, n, 4, 4) - 0.56) * 5, 0, 1)
    paint = paint * (1 - 0.1 * stain)[..., None] * (0.94 + 0.12 * rng.random((n, n)))[..., None]
    v, u = np.mgrid[0:n, 0:n]
    edge = np.minimum(np.minimum(u, n - 1 - u), np.minimum(v, n - 1 - v))
    put("roof", paint * (1 - 0.35 * np.clip(1 - edge / 4, 0, 1))[..., None])

    put("balcony_a", sash(512, 214, 4, {0, 3}, False))
    put("balcony_b", sash(512, 214, 4, {1, 2}, True))
    put("window_a", sash(200, 200, 2, {0}, False))
    put("window_b", sash(200, 200, 2, {1}, True))
    put("stairs", sash(266, 200, 3, set(), False))

    door = np.ones((286, 220, 3)) * rgb(70, 74, 78)
    for x0, x1 in ((0.05, 0.49), (0.51, 0.95)):
        rect(door, x0, 0.04, x1, 0.97, rgb(126, 128, 126))
        pane = glass(286, 220) * 0.9
        a, b, c, d = round(0.1 * 286), round(0.86 * 286), round((x0 + 0.05) * 220), round((x1 - 0.05) * 220)
        door[a:b, c:d] = pane[a:b, c:d]
    rect(door, 0.44, 0.48, 0.46, 0.62, rgb(220, 214, 196))
    rect(door, 0.54, 0.48, 0.56, 0.62, rgb(220, 214, 196))
    put("door", door)

    concrete = rgb(166, 158, 146) * (0.84 + 0.26 * noise(SIZE, SIZE, 12, 4)[:96])[..., None]
    streak = np.repeat(np.clip((noise(SIZE, SIZE, 48, 2)[:1] - 0.58) * 4, 0, 1), 96, axis=0)
    put("concrete", concrete * (1 - 0.25 * streak * np.linspace(0.3, 1, 96)[:, None])[..., None])

    rows = np.linspace(0, 1, 128)
    ribs = 0.9 + 0.1 * np.cos(rows * math.pi * 2 * 6)
    tank = style.tank * ribs[:, None, None] * (0.86 + 0.22 * noise(128, 128, 4, 3))[..., None]
    put("tank", tank)
    put("rust", mix(rgb(92, 54, 38), rgb(158, 88, 50), noise(64, 64, 6, 3)))
    put("gray", rgb(150, 150, 148) * (0.9 + 0.15 * noise(64, 64, 4, 2))[..., None])
    put("pipe", rgb(196, 176, 122) * (0.9 + 0.15 * noise(64, 64, 4, 2))[..., None])

    unit = np.ones((120, 160, 3)) * rgb(206, 202, 190)
    y, x = np.mgrid[0:120, 0:160]
    distance = np.hypot(x - 62, y - 60)
    ring = distance < 48
    unit[ring] = rgb(64, 66, 68)
    unit[ring & (distance % 8 < 2)] = rgb(150, 150, 146)
    put("aircon", unit * (0.92 + 0.12 * noise(120, 160, 4, 3))[..., None])

    if style.extras:
        slats = 0.8 + 0.2 * np.abs(np.sin(np.linspace(0, math.pi * 16, 128)))
        put("shutter", rgb(156, 160, 162) * slats[:, None, None] * (0.86 + 0.2 * noise(128, 384, 3, 4))[..., None])
        # 빨래: 가로로 네 장이 이어진 무늬
        cloth = np.repeat(np.array([rgb(226, 222, 212), rgb(120, 146, 176), rgb(206, 132, 122), rgb(232, 214, 170)]), 32, axis=0)
        put("cloth", np.repeat(cloth[None], 128, axis=0) * (0.9 + 0.12 * noise(128, 128, 6, 2))[..., None])
        shine = 0.75 + 0.4 * np.exp(-(((np.linspace(0, 1, 128) - 0.35) / 0.12) ** 2))
        put("jar", rgb(104, 62, 42) * shine[None, :, None] * (0.9 + 0.15 * noise(128, 128, 4, 3))[..., None])
    return atlas


def make_image(name, pixels):
    old = bpy.data.images.get(name)
    if old:
        bpy.data.images.remove(old)
    image = bpy.data.images.new(name, SIZE, SIZE, alpha=False)
    rgba = np.ones((SIZE, SIZE, 4), dtype=np.float32)
    rgba[..., :3] = np.clip(pixels[::-1], 0, 1)
    image.pixels.foreach_set(rgba.ravel())
    image.pack()
    return image


def make_material(name, pixels, roughness):
    old = bpy.data.materials.get(name)
    if old:
        bpy.data.materials.remove(old)
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    # 면의 바깥쪽만 그리게 한다.
    material.use_backface_culling = True
    nodes = material.node_tree.nodes
    shader = next(node for node in nodes if node.type == "BSDF_PRINCIPLED")
    texture = nodes.new("ShaderNodeTexImage")
    texture.image = make_image(name, pixels)
    material.node_tree.links.new(texture.outputs[0], shader.inputs["Base Color"])
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Metallic"].default_value = 0
    return material


# ---------- 모양 ----------
WALL, ATLAS = 0, 1


def region_uv(name, a, b):
    """영역 안의 비율(a는 왼쪽부터, b는 아래부터)을 텍스처 좌표로 바꾼다. 옆 영역이 번지지 않게 조금 안쪽을 쓴다."""
    x, y, w, h = REGIONS[name]
    inset = 2
    return (
        (x + inset + a * (w - 2 * inset)) / SIZE,
        1 - (y + h - inset - b * (h - 2 * inset)) / SIZE,
    )


class Builder:
    def __init__(self):
        self.vertices, self.faces, self.uvs, self.slots = [], [], [], []

    def face(self, points, uvs, slot):
        first = len(self.vertices)
        self.vertices += points
        self.faces.append(tuple(range(first, first + len(points))))
        self.uvs += uvs
        self.slots.append(slot)

    def patch(self, points, name, spans=((0, 0), (1, 0), (1, 1), (0, 1))):
        self.face(points, [region_uv(name, a, b) for a, b in spans], ATLAS)

    def box(self, low, high, name, front=None, bottom=False):
        (x0, y0, z0), (x1, y1, z1) = low, high
        sides = [
            ([(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)], front or name),
            ([(x1, y0, z0), (x1, y1, z0), (x1, y1, z1), (x1, y0, z1)], name),
            ([(x1, y1, z0), (x0, y1, z0), (x0, y1, z1), (x1, y1, z1)], name),
            ([(x0, y1, z0), (x0, y0, z0), (x0, y0, z1), (x0, y1, z1)], name),
            ([(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)], name),
        ]
        if bottom:
            sides.append(([(x0, y1, z0), (x1, y1, z0), (x1, y0, z0), (x0, y0, z0)], name))
        for points, region in sides:
            self.patch(points, region)

    def cylinder(self, x, y, z0, z1, radius, name, count, cap=0.0):
        ring = [(math.cos(2 * math.pi * i / count), math.sin(2 * math.pi * i / count)) for i in range(count)]
        for i, (cx, cy) in enumerate(ring):
            nx, ny = ring[(i + 1) % count]
            a, b = (x + cx * radius, y + cy * radius), (x + nx * radius, y + ny * radius)
            u0, u1 = i / count, (i + 1) / count
            self.patch(
                [(*a, z0), (*b, z0), (*b, z1), (*a, z1)], name, ((u0, 0), (u1, 0), (u1, 1), (u0, 1))
            )
            self.patch([(*a, z1), (*b, z1), (x, y, z1 + cap)], name, ((u0, 0.9), (u1, 0.9), (0.5, 1)))

    def build(self, name, scene, materials):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(self.vertices, [], self.faces)
        layer = mesh.uv_layers.new(name="UVMap")
        layer.data.foreach_set("uv", np.array(self.uvs, dtype=np.float32).ravel())
        for material in materials:
            mesh.materials.append(material)
        # 재질이 하나뿐인 물체는 그 재질만 쓴다.
        slots = self.slots if len(materials) > 1 else [0] * len(self.slots)
        mesh.polygons.foreach_set("material_index", slots)
        mesh.update()
        item = bpy.data.objects.new(name, mesh)
        scene.collection.objects.link(item)
        return item


@dataclass(frozen=True)
class Style:
    """집 한 종류의 모습. rows는 벽을 나누는 높이로, 네 면이 모두 같아야 모서리에 틈이 생기지 않는다."""

    height: float
    rows: list
    concrete_rows: set
    floors: list
    wall: Callable
    roof: tuple
    roof_worn: np.ndarray
    tank: np.ndarray
    openings: Callable
    decorate: Callable
    extras: bool = True


# 구멍은 (왼쪽, 오른쪽, 아래, 위, 깊이, 그림)이다.
def side_windows(style, side, columns, every=7):
    return [
        (u0, u1, z0, z1, 0.14, "window_b" if (i * 3 + f * 2 + side) % every == 0 else "window_a")
        for f, (z0, z1) in enumerate(style.floors)
        for i, (u0, u1) in enumerate(columns)
    ]


def mid_openings(style, side):
    if side % 2 == 1:
        return side_windows(style, side, [(2.0, 3.5), (5.6, 7.1), (8.95, 10.45), (12.3, 13.8), (15.9, 17.4)])
    found = []
    for f, (z0, z1) in enumerate(style.floors):
        warm = (f + side) % 3 == 1
        found += [
            (1.2, 2.7, z0, z1, 0.14, "window_a"),
            (3.7, 7.3, z0, z1, 0.7, "balcony_b" if warm else "balcony_a"),
            (12.1, 15.7, z0, z1, 0.7, "balcony_a" if warm or f == 0 else "balcony_b"),
            (16.7, 18.2, z0, z1, 0.14, "window_b" if f == 1 else "window_a"),
        ]
        if side == 0 and f == 0:
            found.append((8.7, 10.7, 0, 2.6, 0.6, "door"))
        else:
            found.append((8.7, 10.7, z0, z1, 0.14, "stairs"))
    return found


def low_openings(style, side):
    if side % 2 == 1:
        return side_windows(style, side, [(2.4, 4.2), (7.0, 8.8), (10.6, 12.4), (15.2, 17.0)], 5)
    found = []
    for f, (z0, z1) in enumerate(style.floors):
        found += [
            (1.4, 5.8, z0, z1, 0.7, "balcony_b" if (f + side) % 3 == 0 else "balcony_a"),
            (12.0, 16.4, z0, z1, 0.7, "balcony_b" if (f + side) % 3 == 1 else "balcony_a"),
        ]
        if side == 0 and f == 0:
            found.append((7.9, 9.9, 0, z1, 0.6, "door"))
        else:
            found.append((7.9, 9.9, z0, z1, 0.14, "window_b" if side == 2 and f == 1 else "window_a"))
    return found


def high_openings(style, side):
    if side % 2 == 1:
        return side_windows(style, side, [(1.8, 3.2), (4.8, 6.2), (9.0, 10.4), (13.2, 14.6), (16.2, 17.6)], 6)
    found = []
    for f, (z0, z1) in enumerate(style.floors):
        if side == 0 and f == 0:
            found += [
                (1.2, 4.4, 0, z1, 0.35, "shutter"),
                (5.0, 8.2, 0, z1, 0.35, "shutter"),
                (8.9, 10.5, 0, z1, 0.6, "door"),
                (11.2, 14.4, 0, z1, 0.35, "shutter"),
                (15.0, 18.2, 0, z1, 0.35, "shutter"),
            ]
            continue
        found += [
            (1.2, 4.4, z0, z1, 0.7, "balcony_b" if (f + side) % 4 == 1 else "balcony_a"),
            (5.4, 6.8, z0, z1, 0.14, "window_b" if f == 2 else "window_a"),
            (8.9, 10.5, z0, z1, 0.14, "stairs"),
            (12.6, 14.0, z0, z1, 0.14, "window_a"),
            (15.0, 18.2, z0, z1, 0.7, "balcony_b" if (f + side) % 4 == 3 else "balcony_a"),
        ]
    return found


def place(side, u, depth, z):
    """side 면을 밖에서 볼 때 왼쪽에서 u만큼, 안쪽으로 depth만큼 들어간 자리"""
    along, inward = u - HALF, HALF - depth
    return [(along, -inward, z), (inward, along, z), (-along, inward, z), (-inward, -along, z)][side]


def concrete_uv(u0, u1, z0, z1):
    a = (u0 % 4) / 8
    b = a + (u1 - u0) / 8
    top = min(1, (z1 - z0) / 0.75)
    return ((a, 0), (b, 0), (b, top), (a, top))


def build_walls(body, style):
    for side in range(4):
        holes = style.openings(style, side)
        columns = sorted({0, SIDE, *(edge for hole in holes for edge in hole[:2])})
        for z0, z1 in zip(style.rows, style.rows[1:]):
            for u0, u1 in zip(columns, columns[1:]):
                u, z = (u0 + u1) / 2, (z0 + z1) / 2
                if any(a < u < b and c < z < d for a, b, c, d, *_ in holes):
                    continue
                points = [place(side, *p) for p in ((u0, 0, z0), (u1, 0, z0), (u1, 0, z1), (u0, 0, z1))]
                if (z0, z1) in style.concrete_rows:
                    body.patch(points, "concrete", concrete_uv(u0, u1, z0, z1))
                else:
                    shift = side * 5
                    uvs = [((a + shift * 0.2) / WALL_TILE, b / WALL_TILE) for a, b in ((u0, z0), (u1, z0), (u1, z1), (u0, z1))]
                    body.face(points, uvs, WALL)
        for u0, u1, z0, z1, depth, kind in holes:
            at = lambda u, d, z: place(side, u, d, z)
            body.patch([at(u0, depth, z0), at(u1, depth, z0), at(u1, depth, z1), at(u0, depth, z1)], kind)
            frame = concrete_uv(0, 1.5, 0, 0.3)
            body.patch([at(u0, 0, z0), at(u1, 0, z0), at(u1, depth, z0), at(u0, depth, z0)], "concrete", frame)
            body.patch([at(u0, depth, z1), at(u1, depth, z1), at(u1, 0, z1), at(u0, 0, z1)], "concrete", frame)
            body.patch([at(u0, 0, z0), at(u0, depth, z0), at(u0, depth, z1), at(u0, 0, z1)], "concrete", frame)
            body.patch([at(u1, depth, z0), at(u1, 0, z0), at(u1, 0, z1), at(u1, depth, z1)], "concrete", frame)


def build_roof(body, style):
    top = style.height
    border = 0.35
    # 밝은 콘크리트 테두리로 옥상 끝을 알아보기 쉽게 한다. 벽의 세로선과 꼭짓점을 맞춘다.
    for side in range(4):
        inner = sorted({border, SIDE - border, *(e for hole in style.openings(style, side) for e in hole[:2])})
        for u0, u1 in zip(inner, inner[1:]):
            points = [place(side, u0, 0, top), place(side, u1, 0, top), place(side, u1, border, top), place(side, u0, border, top)]
            body.patch(points, "concrete", concrete_uv(u0, u1, 0, border))
        # 귀퉁이는 두 면이 삼각형 하나씩 나눠 갖는다.
        body.patch([place(side, 0, 0, top), place(side, border, 0, top), place(side, border, border, top)], "concrete", ((0, 0), (0.04, 0), (0.04, 0.4)))
        body.patch([place(side, SIDE - border, 0, top), place(side, SIDE, 0, top), place(side, SIDE - border, border, top)], "concrete", ((0, 0), (0.04, 0), (0, 0.4)))
    count = 4
    step = (SIDE - 2 * border) / count
    corners = [(0, 0), (1, 0), (1, 1), (0, 1)]
    for i in range(count):
        for j in range(count):
            x, y = -HALF + border + i * step, -HALF + border + j * step
            points = [(x + a * step, y + b * step, top) for a, b in corners]
            turn = (i * 5 + j * 3 + i * j) % 4
            body.patch(points, "roof", tuple(corners[(k + turn) % 4] for k in range(4)))


def add_tank(deco, top, x, y, radius=0.8, tall=1.52):
    """받침대 위의 물탱크"""
    leg = radius * 0.75
    for dx in (-leg, leg):
        for dy in (-leg, leg):
            deco.box((x + dx - 0.04, y + dy - 0.04, top), (x + dx + 0.04, y + dy + 0.04, top + 0.5), "rust")
    plate = radius - 0.05
    deco.box((x - plate, y - plate, top + 0.5), (x + plate, y + plate, top + 0.58), "rust", bottom=True)
    lid = top + 0.58 + tall
    deco.cylinder(x, y, top + 0.58, lid, radius, "tank", 18, cap=0.22)
    deco.cylinder(x, y, lid + 0.18, lid + 0.28, 0.22, "tank", 10, cap=0.03)


def add_aircons(deco, top, lefts, y=-8.9):
    for x in lefts:
        deco.box((x, y, top + 0.1), (x + 0.85, y + 0.35, top + 0.75), "gray", front="aircon", bottom=True)
        for foot in (x + 0.08, x + 0.69):
            deco.box((foot, y, top), (foot + 0.08, y + 0.35, top + 0.1), "rust")


def add_vents(deco, top, spots):
    for x, y in spots:
        deco.cylinder(x, y, top, top + 0.55, 0.08, "gray", 8)
        deco.cylinder(x, y, top + 0.5, top + 0.6, 0.14, "gray", 8, cap=0.06)


def add_rails(deco, top, corners, reach=4.0):
    """귀퉁이의 녹슨 난간. 뛰어넘을 가장자리는 비워 둔다. corners는 (x 방향, y 방향)"""
    inset, tall = 0.17, 0.85
    for sx, sy in corners:
        cx, cy = sx * (HALF - inset), sy * (HALF - inset)
        for i in range(5):
            for px, py in {(cx - sx * i * reach / 4, cy), (cx, cy - sy * i * reach / 4)}:
                deco.box((px - 0.025, py - 0.025, top), (px + 0.025, py + 0.025, top + tall), "rust")
        for z in (0.42, tall):
            xs = sorted((cx, cx - sx * reach))
            ys = sorted((cy, cy - sy * reach))
            deco.box((xs[0], cy - 0.025, top + z - 0.04), (xs[1], cy + 0.025, top + z), "rust", bottom=True)
            deco.box((cx - 0.025, ys[0], top + z - 0.04), (cx + 0.025, ys[1], top + z), "rust", bottom=True)


def add_pipes(deco, top, alongs):
    """옆벽의 가스관"""
    for sx in (1, -1):
        for along in alongs:
            y = along - HALF
            xs = sorted((sx * HALF, sx * (HALF + 0.07)))
            deco.box((xs[0], y, 0.3), (xs[1], y + 0.07, top - 0.5), "pipe")


# 장식은 길 안내 화살표(가운데 축, 대각선), 도전 지점, 귀퉁이의 수집품 자리를 피해 가장자리에 둔다.
def mid_decorations(deco, top):
    add_tank(deco, top, 5.2, 7.6)
    add_aircons(deco, top, (-6.4, -5.3))
    add_vents(deco, top, ((-3.4, 8.5), (-2.8, 8.5), (8.4, -3.2)))
    add_rails(deco, top, ((-1, 1), (1, -1)))
    add_pipes(deco, top, (4.6, 11.4))


def low_decorations(deco, top):
    add_tank(deco, top, -5.0, 7.7, 0.85, 1.3)
    # 장독대
    for x, y, size in ((3.3, -8.6, 1.0), (4.1, -8.7, 0.8), (4.85, -8.55, 1.15), (3.75, -8.0, 0.7), (5.6, -8.7, 0.75)):
        r, h = 0.3 * size, 0.62 * size
        deco.cylinder(x, y, top, top + h * 0.55, r, "jar", 12)
        deco.cylinder(x, y, top + h * 0.55, top + h, r * 0.86, "jar", 12)
        deco.cylinder(x, y, top + h, top + h + 0.05, r * 0.95, "jar", 12, cap=0.05)
    # 빨랫줄
    x, start, end = -8.7, -6.2, -2.6
    for y in (start, end):
        deco.box((x - 0.03, y - 0.03, top), (x + 0.03, y + 0.03, top + 1.75), "rust")
    deco.box((x - 0.01, start, top + 1.68), (x + 0.01, end, top + 1.7), "gray", bottom=True)
    for i, (y, wide, long) in enumerate(((-5.8, 0.75, 1.0), (-4.9, 0.6, 0.7), (-4.1, 0.9, 1.1))):
        # 천 한 장마다 무늬의 한 줄만 쓴다.
        a, b = (i + 0.15) / 4, (i + 0.85) / 4
        spans = ((a, 0), (b, 0), (b, 1), (a, 1))
        z0, z1 = top + 1.68 - long, top + 1.68
        for offset, (ya, yb) in ((0.012, (y, y + wide)), (-0.012, (y + wide, y))):
            deco.patch([(x + offset, ya, z0), (x + offset, yb, z0), (x + offset, yb, z1), (x + offset, ya, z1)], "cloth", spans)
    add_aircons(deco, top, (-4.6,))
    add_vents(deco, top, ((3.0, 8.6), (8.6, 3.4)))
    add_rails(deco, top, ((1, 1),), 5.0)
    add_pipes(deco, top, (5.6, 13.6))


def high_decorations(deco, top):
    add_tank(deco, top, -5.4, -7.5, 0.95, 1.7)
    add_aircons(deco, top, (2.8, 3.85, 4.9, 5.95))
    add_vents(deco, top, ((-8.6, 3.2), (-8.6, 3.8), (3.0, 8.6)))
    add_rails(deco, top, ((-1, 1), (1, 1)))
    add_pipes(deco, top, (3.9, 7.6, 15.3))
    # 텔레비전 안테나
    x, y = 8.6, -3.4
    deco.box((x - 0.025, y - 0.025, top), (x + 0.025, y + 0.025, top + 2.2), "gray")
    deco.box((x - 0.02, y - 0.7, top + 2.0), (x + 0.02, y + 0.7, top + 2.04), "gray", bottom=True)
    for i in range(6):
        reach = 0.22 + 0.06 * i
        at = y - 0.6 + i * 0.24
        deco.box((x - reach, at - 0.012, top + 2.04), (x + reach, at + 0.012, top + 2.065), "gray", bottom=True)


STYLES = {
    # 2층 밝은 회색 타일 주택
    "home-low": Style(
        height=8,
        rows=[0, 0.5, 1.2, 2.9, 3.6, 3.85, 4.9, 6.6, 7.5, 8],
        concrete_rows={(0, 0.5), (3.6, 3.85), (7.5, 8)},
        floors=[(1.2, 2.9), (4.9, 6.6)],
        wall=lambda: tile_texture(rgb(188, 190, 186), rgb(132, 132, 128)),
        roof=(rgb(136, 134, 128), rgb(168, 164, 154)),
        roof_worn=rgb(92, 122, 104),
        tank=rgb(48, 104, 176),
        openings=low_openings,
        decorate=low_decorations,
    ),
    # 3층 붉은 벽돌 빌라
    "home-mid": Style(
        height=9.5,
        rows=[0, 0.4, 1.1, 2.6, 2.95, 3.2, 4.1, 5.6, 5.95, 6.2, 7.1, 8.6, 9.05, 9.5],
        concrete_rows={(0, 0.4), (2.95, 3.2), (5.95, 6.2), (9.05, 9.5)},
        floors=[(1.1, 2.6), (4.1, 5.6), (7.1, 8.6)],
        wall=lambda: brick_texture(rgb(126, 58, 44), rgb(168, 86, 64), rgb(150, 138, 124)),
        roof=(rgb(58, 112, 84), rgb(84, 142, 106)),
        roof_worn=rgb(128, 134, 120),
        tank=rgb(226, 172, 44),
        openings=mid_openings,
        decorate=mid_decorations,
        extras=False,
    ),
    # 4층 베이지 벽돌 빌라, 1층은 차고
    "home-high": Style(
        height=11.5,
        rows=[0, 0.4, 0.9, 2.3, 2.65, 2.85, 3.7, 5.1, 5.45, 5.65, 6.5, 7.9, 8.25, 8.45, 9.3, 10.7, 11.05, 11.5],
        concrete_rows={(0, 0.4), (2.65, 2.85), (5.45, 5.65), (8.25, 8.45), (11.05, 11.5)},
        floors=[(0.9, 2.3), (3.7, 5.1), (6.5, 7.9), (9.3, 10.7)],
        wall=lambda: brick_texture(rgb(168, 138, 102), rgb(206, 178, 138), rgb(178, 168, 150)),
        roof=(rgb(122, 66, 52), rgb(154, 90, 70)),
        roof_worn=rgb(140, 124, 112),
        tank=rgb(186, 192, 198),
        openings=high_openings,
        decorate=high_decorations,
    ),
}


def make(name):
    """같은 이름의 장면을 비우고 모델을 새로 만든다."""
    global rng
    rng = np.random.default_rng(7)
    style = STYLES[name]
    scene = bpy.data.scenes.get(name) or bpy.data.scenes.new(name)
    for item in list(scene.objects):
        bpy.data.objects.remove(item, do_unlink=True)
    materials = [
        make_material(f"{name}-wall", style.wall(), 0.95),
        make_material(f"{name}-parts", atlas_texture(style), 0.8),
    ]
    body, deco = Builder(), Builder()
    build_walls(body, style)
    build_roof(body, style)
    style.decorate(deco, style.height)
    items = [body.build("body", scene, materials), deco.build("deco_roof", scene, materials[1:])]
    bpy.context.window.scene = scene
    for item in items:
        item.data.calc_loop_triangles()
        print(name, item.name, "triangles", len(item.data.loop_triangles), "size", [round(v, 3) for v in item.dimensions])
    return items


def export(path):
    """이 장면만 GLB로 내보낸다."""
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        use_active_scene=True,
        export_yup=True,
        export_apply=True,
        export_image_format="JPEG",
        export_image_quality=82,
        export_draco_mesh_compression_enable=False,
        export_cameras=False,
        export_lights=False,
        export_animations=False,
    )
