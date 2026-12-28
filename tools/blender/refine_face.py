"""Gives a character the face from its design sheet.

The head is a CC0 anime-style sample (assets/cc0_head.npz), reshaped by lib/head_shape.py to the
landmarks in lib/face_refs.py. This module turns it into Blender objects: skin with the painted
colours of the sheet, eyes, lid lines, lashes and brows.

Used by build_ao.py and build_scarlett.py. Previews are compared by compare_face.py.
"""
import os

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

from lib import head_shape, materials
from lib.cloth import apply_modifier, bind_like, finish, positions
from lib.face_paint import paint_head
from lib.face_refs import FACES, height, sideways
from lib.images import load_pixels, make_image, to_srgb
from lib.shapes import hermite, mesh_object

ASSETS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "assets")
EYE_PIXELS = 512
# Half width of the iris picture in iris radii.
IRIS_ROOM = 1.08
EYE_HOLLOW = 0.007
IRIS_FORWARD = 0.0005


def _hex(color):
    return np.array(materials.srgb(color)[:3])


def _textured(name, image, roughness, alpha=False, coat=0.0):
    material = bpy.data.materials.new(name)
    n = materials.Nodes(material)
    texture = n.new("ShaderNodeTexImage")
    texture.image = image
    n.link(texture.outputs["Color"], n.bsdf.inputs["Base Color"])
    n.set("Roughness", roughness)
    if coat:
        n.set("Coat Weight", coat)
        n.set("Coat Roughness", 0.05)
    if alpha:
        n.link(texture.outputs["Alpha"], n.bsdf.inputs["Alpha"])
        material.surface_render_method = "BLENDED"
    material["kind"] = "face"
    return material


def _bind_head(obj):
    obj.vertex_groups.clear()
    obj.vertex_groups.new(name="Head").add(range(len(obj.data.vertices)), 1.0, "REPLACE")
    return obj


def _object(name, part):
    """Mesh object from a head part, UVs included."""
    corners = part["uv"].reshape(-1, 2)
    obj = mesh_object(name, part["co"], [tuple(int(i) for i in f) for f in part["faces"]])
    layer = obj.data.uv_layers.active or obj.data.uv_layers.new(name="UVMap")
    layer.data.foreach_set("uv", corners.astype(np.float32).ravel())
    return obj


def _mask_image(label, color):
    """Dark strokes with the sample's hand-painted transparency."""
    mask = load_pixels(os.path.join(ASSETS, f"cc0_{label}.png"))[::-1]
    out = np.ones_like(mask)
    ink = np.array([int(color[i:i + 2], 16) / 255 for i in (1, 3, 5)])
    out[..., :3] = ink + mask[..., :3] * 0.06
    # Light strokes are thin hairs; the solid ones are the lid itself.
    out[..., 3] = mask[..., 3] * (1 - 0.15 * mask[..., :3].mean(axis=-1))
    return make_image(f"{label.capitalize()}Ink", out)


def _grid():
    line = (np.arange(EYE_PIXELS) + 0.5) / EYE_PIXELS
    return np.meshgrid(line, line)


def _step(value, low, high):
    return np.clip((value - low) / (high - low), 0, 1)[..., None]


def _iris_image(ref):
    """One iris with pupil and lights; transparent outside the disc."""
    colors = {k: _hex(v) for k, v in ref["eye_colors"].items()}
    u, v = _grid()
    dx, dz = (u * 2 - 1) * IRIS_ROOM, (v * 2 - 1) * IRIS_ROOM
    r, angle = np.hypot(dx, dz), np.arctan2(dz, dx)
    fibres = 0.5 + 0.5 * np.sin(angle * 37 + 2 * np.sin(angle * 5)) * np.sin(angle * 21 + 1)
    # Dark under the lid, glowing where light leaves the iris at the bottom.
    tone = colors["iris"] * (0.27 + 0.14 * fibres[..., None]) * (1 - 0.7 * _step(dz, -0.35, 0.6))
    tone = tone + colors["glow"] * 0.2 * _step(-dz, 0.05, 0.9) * _step(r, 0.42, 0.62)
    tone = tone * (1 - _step(r, 0.72, 0.95)) + colors["ring"] * _step(r, 0.72, 0.95)
    tone = tone * _step(r, 0.36, 0.46) + 0.004 * (1 - _step(r, 0.36, 0.46))
    # The key light sits up on the viewer's left for both eyes.
    glint = np.clip(1.6 - np.hypot((dx + 0.3) / 0.15, (dz - 0.28) / 0.15), 0, 1) + 0.25 * np.clip(1.3 - np.hypot((dx - 0.34) / 0.16, (dz + 0.42) / 0.12), 0, 1)
    tone = tone + (np.array([0.97, 0.97, 1.0]) - tone) * np.clip(glint, 0, 1)[..., None]
    out = np.ones((EYE_PIXELS, EYE_PIXELS, 4))
    out[..., :3] = to_srgb(tone)
    out[..., 3] = 1 - _step(r, 0.95, 1.03)[..., 0]
    return make_image("Iris", out)


def _sclera_image():
    """Shaded by the lid above and rounding off to the sides."""
    u, v = _grid()
    out = np.ones((EYE_PIXELS, EYE_PIXELS, 4))
    out[..., :3] = to_srgb(np.array([0.46, 0.41, 0.395]) * (1 - 0.7 * _step(v, 0.35, 0.85)) * (1 - 0.35 * _step(np.abs(u - 0.5) * 2, 0.5, 1.0)))
    return make_image("Sclera", out)


def _front_mapped(part, box_of):
    """Maps each eye straight from the front; `box_of(points, side)` gives x0, x1, z0, z1."""
    co, faces = part["co"], part["faces"]
    is_left = co[faces].mean(axis=1)[:, 0] > 0
    uv = np.empty((*faces.shape, 2))
    for side in (1, -1):
        mine = is_left == (side > 0)
        points = co[faces[mine]]
        x0, x1, z0, z1 = box_of(points.reshape(-1, 3), side)
        uv[mine] = np.stack([(points[..., 0] - x0) / (x1 - x0), (points[..., 2] - z0) / (z1 - z0)], axis=-1)
    return {**part, "uv": uv}


def _hollow(white):
    """Sinks the middle of the whites so that they never cut through the iris discs."""
    rim = white["co"][np.concatenate(head_shape.boundary_loops(white["faces"]))]
    co = white["co"].copy()
    distance = np.linalg.norm(co[:, None] - rim[None], axis=2).min(axis=1)
    co[:, 1] += EYE_HOLLOW * np.clip(distance / 0.004, 0, 1)
    return co


def _eyes(ref, white, iris):
    """Recessed whites with the iris on its own disc in front, so it stays put when seen from the side."""
    x, y, radius = ref["iris"]
    centre_x, centre_z, reach = sideways(ref, x), height(ref, y), radius * ref["scale"] * IRIS_ROOM
    whole = lambda p, side: (p[:, 0].min(), p[:, 0].max(), p[:, 2].min(), p[:, 2].max())
    drawn = lambda p, side: (side * centre_x - reach, side * centre_x + reach, centre_z - reach, centre_z + reach)
    co = iris["co"] - [0, IRIS_FORWARD, 0]
    for side in (1, -1):
        mine = co[:, 0] * side > 0
        box, goal = whole(co[mine], side), drawn(None, side)
        co[mine, 0] = goal[0] + (co[mine, 0] - box[0]) / (box[1] - box[0]) * (goal[1] - goal[0])
        co[mine, 2] = goal[2] + (co[mine, 2] - box[2]) / (box[3] - box[2]) * (goal[3] - goal[2])
    whites = _object("Eyes", _front_mapped({**white, "co": _hollow(white)}, whole))
    apply_modifier(whites, "SUBSURF", levels=2, boundary_smooth="PRESERVE_CORNERS")
    discs = _object("Iris", _front_mapped({**iris, "co": co}, drawn))
    return [
        finish(whites, _textured("Eyes", _sclera_image(), 0.35)),
        finish(discs, _textured("Iris", _iris_image(ref), 0.95, alpha=True)),
    ]


def _brow_image(color, size=(256, 64)):
    """Soft tapered brow with fine hairs, dense along the middle."""
    width, rows = size
    u, v = np.meshgrid((np.arange(width) + 0.5) / width, (np.arange(rows) + 0.5) / rows)
    rng = np.random.default_rng(8)
    grain = rng.random((rows, width * 2))
    slant = np.clip((np.arange(width)[None, :] + (v * 34).astype(int)), 0, width * 2 - 1).astype(int)
    hairs = grain[(v * 6).astype(int), slant]
    body = np.clip(1.5 - np.abs(v - 0.5) * 3.4, 0, 1)
    ends = np.clip(u / 0.1, 0, 1) * np.clip((1 - u) / 0.12, 0, 1)
    out = np.ones((rows, width, 4))
    out[..., :3] = [int(color[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    out[..., 3] = np.clip(body * ends * (0.62 + 0.5 * hairs), 0, 1)
    return make_image("BrowHair", out)


def _ribbon(name, lower, upper, material, side, middle=None):
    """Strip between two curves; faces are turned to the front."""
    lower, upper = np.asarray(lower), np.asarray(upper)
    rows = [lower, lower * 0.5 + upper * 0.5 if middle is None else middle, upper]
    count = len(lower)
    vertices = np.concatenate(rows)
    uvs = [(i / (count - 1), k / 2) for k in range(3) for i in range(count)]
    faces = [(k * count + i, k * count + i + 1, (k + 1) * count + i + 1, (k + 1) * count + i) for k in range(2) for i in range(count - 1)]
    if side < 0:
        faces = [tuple(reversed(f)) for f in faces]
    return _bind_head(finish(mesh_object(name, vertices, faces, uvs), material))


def _brow(ref, head, material, side):
    """Card shaped to the brow bone, following the painted brow."""
    co = positions(head.data)
    tree = BVHTree.FromPolygons([tuple(p) for p in co], [tuple(p.vertices) for p in head.data.polygons])
    guide = [(sideways(ref, x), 0, height(ref, y)) for x, y in ref["brow"]]
    curve = hermite(guide, 22)
    t = np.linspace(0, 1, len(curve))
    half = ref["brow_width"] * ref["scale"] * 0.8 * np.interp(t, [0, 0.15, 0.55, 1], [0.85, 1.05, 0.95, 0.4])
    def rail(sign, lift):
        out = []
        for (x, _, z), h in zip(curve, half):
            hit = tree.ray_cast(Vector((x * side, -2, z + sign * h)), Vector((0, 1, 0)), 4)[0]
            out.append((x * side, hit.y - lift, z + sign * h))
        return np.array(out)
    strip = _ribbon(f"Brow{side}", rail(-1, 0.0008), rail(1, 0.0008), material, side, rail(0, 0.0014))
    return strip


def _skin_material(path):
    material = _textured("HeadSkin", bpy.data.images.load(path), 0.5)
    material["kind"] = "skin"
    return material


def build_head(body, name, marks, skull):
    """Returns [skin, whites, irises, lid lines, lashes, brows]; `body` still wears the dummy head."""
    ref = FACES[name]
    parts = head_shape.fit(ref, body, marks, skull)
    skin = _object("HeadSkin", parts["skin"])
    apply_modifier(skin, "SUBSURF", levels=2, boundary_smooth="PRESERVE_CORNERS")
    finish(skin, _skin_material(paint_head(skin, name)))
    bind_like(skin, body)
    lines = finish(_object("LidLine", parts["line"]), _textured("LidLine", _mask_image("line", ref["lash_color"]), 0.6, alpha=True))
    lashes = finish(_object("Lashes", parts["lash"]), _textured("Lashes", _mask_image("lash", ref["lash_color"]), 0.6, alpha=True))
    brow = _textured("Brows", _brow_image(ref["brow_color"]), 0.75, alpha=True)
    features = [*_eyes(ref, parts["white"], parts["iris"]), lines, lashes, *(_brow(ref, skin, brow, side) for side in (1, -1))]
    return [skin, *(_bind_head(f) for f in features)]
