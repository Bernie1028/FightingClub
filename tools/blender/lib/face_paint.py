"""Blends the painted face from the design sheet into the skin texture."""
import os

import numpy as np

from .cloth import positions
from .face_refs import FACES, height
from .images import load_pixels, make_image
from .sheet import WORK_DIR

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "..")
LUMA = np.array([0.3, 0.59, 0.11])
# The faces are drawn paler and yellower than the limbs; this much of the limbs' hue is taken over.
LIMB_HUE = 0.7
# Painted muscles are only hinted at; the rest of the body carries no painted shading.
TORSO_PAINT = 0.5


def _sample(pixels, x, y):
    x, y = np.clip(x - 0.5, 0, pixels.shape[1] - 1.001), np.clip(y - 0.5, 0, pixels.shape[0] - 1.001)
    x0, y0 = x.astype(int), y.astype(int)
    fx, fy = (x - x0)[:, None], (y - y0)[:, None]
    return (pixels[y0, x0] * (1 - fx) + pixels[y0, x0 + 1] * fx) * (1 - fy) + (pixels[y0 + 1, x0] * (1 - fx) + pixels[y0 + 1, x0 + 1] * fx) * fy


def _inside_distance(polygon, x, y):
    """Signed distance to the polygon in pixels, positive inside."""
    polygon = np.asarray(polygon, dtype=float)
    best = np.full(len(x), np.inf)
    inside = np.zeros(len(x), dtype=bool)
    for (x1, y1), (x2, y2) in zip(polygon, np.roll(polygon, -1, axis=0)):
        t = np.clip(((x - x1) * (x2 - x1) + (y - y1) * (y2 - y1)) / ((x2 - x1) ** 2 + (y2 - y1) ** 2), 0, 1)
        best = np.minimum(best, np.hypot(x - x1 - t * (x2 - x1), y - y1 - t * (y2 - y1)))
        crosses = (y1 > y) != (y2 > y)
        with np.errstate(divide="ignore", invalid="ignore"):
            inside ^= crosses & (x < (x2 - x1) * (y - y1) / (y2 - y1) + x1)
    return np.where(inside, best, -best)


def _texels(body, size, keep):
    """Rasterises the kept faces in UV space: (row, column, position, normal) per texel."""
    mesh = body.data
    co = positions(mesh)
    normal = np.empty(len(mesh.vertices) * 3)
    mesh.vertex_normals.foreach_get("vector", normal)
    normal = normal.reshape(-1, 3)
    uv = mesh.uv_layers[0].data
    rows, columns, points, normals = [], [], [], []
    mesh.calc_loop_triangles()
    for tri in mesh.loop_triangles:
        if not keep[list(tri.vertices)].all():
            continue
        corners = np.array([uv[k].uv for k in tri.loops]) * size
        low, high = np.floor(corners.min(axis=0)).astype(int), np.ceil(corners.max(axis=0)).astype(int)
        x, y = np.meshgrid(np.arange(low[0] - 1, high[0] + 2), np.arange(low[1] - 1, high[1] + 2))
        x, y = x.ravel(), y.ravel()
        a, b, c = corners
        det = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if abs(det) < 1e-9:
            continue
        px, py = x + 0.5 - a[0], y + 0.5 - a[1]
        v = (px * (c[1] - a[1]) - py * (c[0] - a[0])) / det
        w = (py * (b[0] - a[0]) - px * (b[1] - a[1])) / det
        u = 1 - v - w
        # A little beyond the edge, so neighbouring faces leave no seam.
        inside = (u > -0.08) & (v > -0.08) & (w > -0.08) & (x >= 0) & (y >= 0) & (x < size) & (y < size)
        bary = np.stack([u, v, w], axis=1)[inside]
        index = list(tri.vertices)
        rows.append(y[inside])
        columns.append(x[inside])
        points.append(bary @ co[index])
        normals.append(bary @ normal[index])
    return np.concatenate(rows), np.concatenate(columns), np.concatenate(points), np.concatenate(normals)


def _without_light(drawing, polygon, tone, reach=7.0, strength=0.8):
    """Evens out the drawing's broad shading, so only the engine's lights shape the body."""
    corners = np.asarray(polygon)
    left, top = np.floor(corners.min(axis=0)).astype(int) - 4
    right, bottom = np.ceil(corners.max(axis=0)).astype(int) + 4
    patch = drawing[top:bottom, left:right]
    ys, xs = np.mgrid[top:bottom, left:right]
    inside = (_inside_distance(polygon, xs.ravel() + 0.5, ys.ravel() + 0.5) > 1).reshape(xs.shape)
    luma = patch @ LUMA
    # Eyes, brows and lips are drawing, not shading.
    plain = inside & (luma > tone @ LUMA * 0.72) & (patch[..., 0] - patch[..., 1] < (tone[0] - tone[1]) * 1.9)
    weight, total = plain.astype(float), patch * plain[..., None]
    span = min(int(reach * 2.6), (min(patch.shape[:2]) - 1) // 2)
    kernel = np.exp(-(np.arange(-span, span + 1) / reach) ** 2 / 2)
    for axis in (0, 1):
        weight = np.apply_along_axis(np.convolve, axis, weight, kernel, "same")
        total = np.apply_along_axis(np.convolve, axis, total, kernel, "same")
    broad = np.where(weight[..., None] > 1e-3, total / np.maximum(weight[..., None], 1e-3), tone)
    out = drawing.copy()
    out[top:bottom, left:right] = np.clip(patch * (tone / broad) ** strength, 0, 1)
    return out


def _paint_torso(texture, body, ref, drawing, tone):
    """Blends the painted midriff into the skin; both already share the sheet's proportions."""
    co = positions(body.data)
    area = np.asarray(ref["torso_area"], dtype=float)
    low, high = height(ref, area[:, 1].max()) - 0.03, height(ref, area[:, 1].min()) + 0.03
    keep = (co[:, 2] > low) & (co[:, 2] < high) & (np.abs(co[:, 0]) < 0.17) & (co[:, 1] < 0.02)
    rows, columns, points, normals = _texels(body, texture.shape[0], keep)
    x, y = ref["torso_axis"] + points[:, 0] / ref["scale"], ref["sole"] - points[:, 2] / ref["scale"]
    even = _without_light(drawing, area, tone, reach=26.0, strength=0.9)
    # Hems cover the upper and lower border, so the paint may run a little under them.
    mask = np.clip(_inside_distance(area, x, y) / 8, 0, 1) * np.clip((-normals[:, 1] - 0.1) / 0.5, 0, 1) * TORSO_PAINT
    texture[rows, columns] = texture[rows, columns] * (1 - mask[:, None]) + _sample(even, x, y) * mask[:, None]


def _save_texture(name, texture):
    size = texture.shape[0]
    out = np.ones((size, size, 4))
    out[..., :3] = np.clip(texture, 0, 1)
    image = make_image(name, out)
    path = os.path.join(WORK_DIR, f"{name}.png")
    image.filepath_raw, image.file_format = path, "PNG"
    image.save()
    return path


def _drawing(ref):
    return load_pixels(os.path.join(ROOT, ref["image"]))[..., :3]


def _lit_tone(drawing, polygon):
    ys, xs = np.mgrid[0:drawing.shape[0], 0:drawing.shape[1]]
    area = _inside_distance(polygon, xs.ravel() + 0.5, ys.ravel() + 0.5) > 4
    colors = drawing.reshape(-1, 3)[area]
    luma = colors @ LUMA
    return np.median(colors[luma > np.percentile(luma, 35)], axis=0)


def skin_tone(ref, drawing):
    """One tone for face and body, so the neck shows no seam: the face's brightness, the limbs' warmth."""
    face, limb = _lit_tone(drawing, ref["skin_area"]), _lit_tone(drawing, ref["limb_area"])
    warm = limb * (face @ LUMA) / (limb @ LUMA)
    return np.clip(face * (1 - LIMB_HUE) + warm * LIMB_HUE, 0, 1)


def paint_body(body, name, size=2048):
    """Even skin in the drawing's tone, plus a hint of the painted midriff where the sheet shows one."""
    ref = FACES[name]
    drawing = _drawing(ref)
    tone = skin_tone(ref, drawing)
    texture = np.tile(tone, (size, size, 1))
    if "torso_area" in ref:
        _paint_torso(texture, body, ref, drawing, tone)
    return _save_texture(f"{name}_skin", texture)


def _outside_eyes(ref, x, y):
    """0 on the drawn eyes, whose white and lashes must not end up on the lids."""
    eye = ref["eye"]
    centre_x, centre_y = (eye["inner"][0] + eye["outer"][0]) / 2, (eye["top"][1] + eye["bottom"][1]) / 2
    half_x, half_y = abs(eye["outer"][0] - eye["inner"][0]) / 2 + 1.5, (eye["bottom"][1] - eye["top"][1]) / 2 + 1.5
    mirrored_x = ref["axis"] + np.abs(x - ref["axis"])
    r = np.hypot((mirrored_x - centre_x) / half_x, (y - centre_y) / half_y)
    return np.clip((r - 1) / 0.35, 0, 1)


def paint_head(head, name, size=1024):
    """Projects the painted face straight from the front; the head already has the drawn proportions."""
    ref = FACES[name]
    drawing = _drawing(ref)
    tone = skin_tone(ref, drawing)
    texture = np.tile(tone, (size, size, 1))
    rows, columns, points, normals = _texels(head, size, np.ones(len(head.data.vertices), dtype=bool))
    x, y = ref["axis"] + points[:, 0] / ref["scale"], ref["sole"] - points[:, 2] / ref["scale"]
    painted = _sample(_without_light(drawing, ref["skin_area"], tone), x, y)
    distance = _inside_distance(ref["skin_area"], x, y)
    mask = np.clip(distance / 9, 0, 1)
    # Steep faces are left out at the outline only; folds of nose, lids and lips need their colour.
    facing = np.clip((-normals[:, 1] - 0.12) / 0.4 + np.clip((distance - 9) / 6, 0, 1), 0, 1)
    mask = mask * mask * (3 - 2 * mask) * facing
    # Strands of the fringe that cross the forehead are not skin.
    dark = np.clip((tone @ LUMA * 0.86 - painted @ LUMA) / 0.06, 0, 1)
    mask *= 1 - dark * np.clip((ref["hair_above"] + 6 - y) / 12, 0, 1)
    mask *= _outside_eyes(ref, x, y)
    texture[rows, columns] = tone * (1 - mask[:, None]) + painted * mask[:, None]
    return _save_texture(f"{name}_head", texture)


def covered_texels(body, size, keep):
    """Mask of the texture pixels that the kept vertices' faces use."""
    rows, columns, _, _ = _texels(body, size, keep)
    mask = np.zeros((size, size), dtype=bool)
    mask[rows, columns] = True
    return mask
