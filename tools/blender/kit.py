"""건물 모델을 만드는 공용 도구: 텍스처, 도형, 장면, 내보내기.

블렌더 안에서 쓰는 법(midrises.py, offices.py, towers.py, sites.py, antenna.py,
cranes.py가 모두 같다):

    import sys; sys.path.insert(0, "<이 폴더>")
    import midrises
    midrises.make("home-mid")               # 같은 이름의 장면에 모델을 만든다
    midrises.export("<...>/home-mid.glb")   # 그 장면만 내보낸다
"""
import math

import bpy
import numpy as np

SIZE = 1024
rng = np.random.default_rng(7)


def seed(value):
    """같은 값이면 늘 같은 무늬가 나온다."""
    global rng
    rng = np.random.default_rng(value)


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


def glass(height, width):
    """해 질 녘 하늘이 비친 유리: 위는 밝고 아래는 어둡다."""
    v = np.linspace(0, 1, height)[:, None] * np.ones((1, width))
    return mix(rgb(118, 128, 150), rgb(38, 46, 60), np.clip(v * 1.3, 0, 1))


def rect(image, x0, y0, x1, y1, color):
    h, w = image.shape[:2]
    image[round(y0 * h) : round(y1 * h), round(x0 * w) : round(x1 * w)] = color


def make_image(name, pixels):
    old = bpy.data.images.get(name)
    if old:
        bpy.data.images.remove(old)
    image = bpy.data.images.new(name, pixels.shape[1], pixels.shape[0], alpha=False)
    rgba = np.ones((*pixels.shape[:2], 4), dtype=np.float32)
    rgba[..., :3] = np.clip(pixels[::-1], 0, 1)
    image.pixels.foreach_set(rgba.ravel())
    image.pack()
    return image


def make_material(name, pixels, roughness, glow=0.0):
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
    if glow > 0:
        # 그늘에서도 제 색이 보이게 한다.
        material.node_tree.links.new(texture.outputs[0], shader.inputs["Emission Color"])
        shader.inputs["Emission Strength"].default_value = glow
    return material


# ---------- 모양 ----------
WALL, ATLAS = 0, 1


def region_uv(regions, name, a, b):
    """영역 안의 비율(a는 왼쪽부터, b는 아래부터)을 텍스처 좌표로 바꾼다. 옆 영역이 번지지 않게 조금 안쪽을 쓴다."""
    x, y, w, h = regions[name]
    inset = 2
    return (
        (x + inset + a * (w - 2 * inset)) / SIZE,
        1 - (y + h - inset - b * (h - 2 * inset)) / SIZE,
    )


class Builder:
    def __init__(self, regions):
        self.regions = regions
        self.vertices, self.faces, self.uvs, self.slots = [], [], [], []

    def face(self, points, uvs, slot):
        first = len(self.vertices)
        self.vertices += points
        self.faces.append(tuple(range(first, first + len(points))))
        self.uvs += uvs
        self.slots.append(slot)

    def patch(self, points, name, spans=((0, 0), (1, 0), (1, 1), (0, 1))):
        self.face(points, [region_uv(self.regions, name, a, b) for a, b in spans], ATLAS)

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


def beam(body, at, start, end, width, name, depth, lift=0.0, upper=True):
    """한 면 위의 두 점 (u, v)를 잇는 납작한 철골. 뒷면은 만들지 않는다.

    at(u, 안쪽 깊이, v)는 그 면의 자리를 알려 준다. 바깥 면은 lift만큼, 옆면은 depth까지 들어간다.
    upper가 거짓이면 위쪽 옆면을 뺀다. 바닥과 같은 높이에서 겹쳐 깜빡이는 것을 막는다.
    """
    (u0, v0), (u1, v1) = start, end
    length = np.hypot(u1 - u0, v1 - v0)
    along = ((u1 - u0) / length, (v1 - v0) / length)
    du, dv = -along[1] * width / 2, along[0] * width / 2
    front = [(u0 - du, v0 - dv), (u1 - du, v1 - dv), (u1 + du, v1 + dv), (u0 + du, v0 + dv)]
    body.patch([at(u, lift, v) for u, v in front], name)
    for (ua, va), (ub, vb) in ((front[0], front[1]), (front[2], front[3]))[: 2 if upper else 1]:
        body.patch([at(ua, depth, va), at(ub, depth, vb), at(ub, lift, vb), at(ua, lift, va)], name)


def finish(name, body, deco, materials):
    """같은 이름의 장면을 비우고 몸체와 장식을 놓는다. 장식은 마지막 재질만 쓴다."""
    scene = bpy.data.scenes.get(name) or bpy.data.scenes.new(name)
    for item in list(scene.objects):
        bpy.data.objects.remove(item, do_unlink=True)
    items = [body.build("body", scene, materials)]
    if deco.faces:
        items.append(deco.build("deco_roof", scene, materials[-1:]))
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
