"""Lofts, strips and Bezier locks for everything that is not cut from the body."""
import math
import os

import bpy
import numpy as np
from mathutils import Vector

from .cloth import activate, finish, link


def mesh_object(name, vertices, faces, uvs=None):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([tuple(map(float, v)) for v in vertices], [], faces)
    if uvs is not None:
        layer = mesh.uv_layers.new(name="UVMap")
        for loop in mesh.loops:
            layer.data[loop.index].uv = uvs[loop.vertex_index]
    mesh.update()
    return link(name, mesh)


def loft(name, rings, material, cap_start=False, cap_end=False):
    """Skins closed rings of equal point count."""
    rings = np.asarray(rings)
    rows, count, _ = rings.shape
    faces = []
    for i in range(rows - 1):
        for j in range(count):
            k = (j + 1) % count
            faces.append((i * count + j, i * count + k, (i + 1) * count + k, (i + 1) * count + j))
    if cap_start:
        faces.append(tuple(reversed(range(count))))
    if cap_end:
        faces.append(tuple((rows - 1) * count + j for j in range(count)))
    obj = mesh_object(name, rings.reshape(-1, 3), faces)
    recalculate_normals(obj)
    return finish(obj, material)


def recalculate_normals(obj):
    activate(obj)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode="OBJECT")


def hermite(points, count):
    """Catmull-Rom resampling of a polyline to `count` points, even in arc length."""
    p = np.asarray(points, dtype=float)
    padded = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    fine = []
    for i in range(1, len(padded) - 2):
        a, b, c, d = padded[i - 1:i + 3]
        for t in np.linspace(0, 1, 16, endpoint=False):
            fine.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    fine = np.array(fine + [p[-1]])
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(fine, axis=0), axis=1))])
    return np.stack([np.interp(np.linspace(0, s[-1], count), s, fine[:, k]) for k in range(3)], axis=1)


def strip(name, path, widths, side, material, rows=20, columns=6, fold=0.0, thickness=0.0025):
    """Cloth band along `path`; `side` is its width direction and `fold` the depth of its pleats."""
    centre = hermite(path, rows)
    ts = np.linspace(0, 1, rows)
    half = np.interp(ts, np.linspace(0, 1, len(widths)), widths) / 2
    vertices, uvs = [], []
    for i, c in enumerate(centre):
        tangent = centre[min(i + 1, rows - 1)] - centre[max(i - 1, 0)]
        across = np.asarray(side(ts[i]) if callable(side) else side, dtype=float)
        across = across - tangent * (across @ tangent) / max(1e-9, tangent @ tangent)
        across /= np.linalg.norm(across)
        outward = np.cross(across, tangent)
        outward /= max(1e-9, np.linalg.norm(outward))
        for j in range(columns + 1):
            u = j / columns
            ripple = math.sin(u * math.pi * 3 + ts[i] * 2.0) * fold * ts[i] ** 0.6
            vertices.append(c + across * (u * 2 - 1) * half[i] + outward * ripple)
            uvs.append((u, 1 - ts[i]))
    stride = columns + 1
    faces = [(i * stride + j, i * stride + j + 1, (i + 1) * stride + j + 1, (i + 1) * stride + j) for i in range(rows - 1) for j in range(columns)]
    obj = mesh_object(name, vertices, faces, uvs)
    solid = obj.modifiers.new("Solid", "SOLIDIFY")
    solid.thickness, solid.offset = thickness, 0
    activate(obj)
    bpy.ops.object.modifier_apply(modifier="Solid")
    return finish(obj, material)


def tube(name, path, radius, material, count=None, ring=8, closed=False):
    points = np.asarray(path, dtype=float) if count is None else hermite(path, count)
    n = len(points)
    rings, reference = [], np.array([0.0, 0.0, 1.0])
    for i in range(n):
        ahead = points[(i + 1) % n] if closed else points[min(i + 1, n - 1)]
        behind = points[i - 1] if closed or i else points[0]
        tangent = ahead - behind
        tangent /= max(1e-9, np.linalg.norm(tangent))
        if abs(tangent @ reference) > 0.95:
            reference = np.array([1.0, 0.0, 0.0])
        u = np.cross(tangent, reference)
        u /= np.linalg.norm(u)
        v = np.cross(tangent, u)
        reference = -np.cross(tangent, u)
        r = radius(i / max(1, n - 1)) if callable(radius) else radius
        rings.append([points[i] + (u * math.cos(a) + v * math.sin(a)) * r for a in np.linspace(0, 2 * math.pi, ring, endpoint=False)])
    if closed:
        rings.append(rings[0])
    return loft(name, rings, material, not closed, not closed)


# --- hair --------------------------------------------------------------------

def _taper_object():
    """Curve that narrows every lock to a point, as used by Curve > Taper Object."""
    existing = bpy.data.objects.get("LockTaper")
    if existing:
        return existing
    data = bpy.data.curves.new("LockTaper", "CURVE")
    data.dimensions = "2D"
    spline = data.splines.new("BEZIER")
    shape = [(0.0, 0.55), (0.25, 1.0), (0.65, 0.82), (1.0, 0.02)]
    spline.bezier_points.add(len(shape) - 1)
    for point, (x, y) in zip(spline.bezier_points, shape):
        point.co = (x, y, 0)
        point.handle_left_type = point.handle_right_type = "AUTO"
    return link("LockTaper", data)


def _profile_object(width, depth):
    name = f"LockProfile_{width:.4f}_{depth:.4f}"
    existing = bpy.data.objects.get(name)
    if existing:
        return existing
    data = bpy.data.curves.new(name, "CURVE")
    data.dimensions = "2D"
    spline = data.splines.new("POLY")
    ring = 8
    spline.points.add(ring - 1)
    for i, point in enumerate(spline.points):
        a = 2 * math.pi * i / ring
        point.co = (math.cos(a) * width / 2, math.sin(a) * depth / 2, 0, 1)
    spline.use_cyclic_u = True
    return link(name, data)


def hair_lock(name, points, outward, width, depth, resolution=5):
    """One tapered Bezier strand. `outward(point)` is the direction its flat side should face."""
    data = bpy.data.curves.new(name, "CURVE")
    data.dimensions = "3D"
    data.twist_mode = "Z_UP"
    data.resolution_u = resolution
    data.bevel_mode = "OBJECT"
    data.bevel_object = _profile_object(width, depth)
    data.taper_object = _taper_object()
    data.use_map_taper = False
    spline = data.splines.new("BEZIER")
    spline.bezier_points.add(len(points) - 1)
    for point, co in zip(spline.bezier_points, points):
        point.co = co
        point.handle_left_type = point.handle_right_type = "AUTO"
    obj = link(name, data)
    _face_outward(obj, points, outward)
    activate(obj)
    bpy.ops.object.convert(target="MESH")
    _strand_uv(bpy.context.view_layer.objects.active, resolution, len(points))
    return bpy.context.view_layer.objects.active


def _face_outward(obj, points, outward):
    """Tilts every control point so the lock lies flat against the head."""
    spline = obj.data.splines[0]
    count = len(points)
    previous = 0.0
    for i, point in enumerate(spline.bezier_points):
        tangent = (Vector(points[min(i + 1, count - 1)]) - Vector(points[max(i - 1, 0)])).normalized()
        # With Z_UP twisting the profile's x axis is horizontal and its y axis leans to +Z.
        across = tangent.cross(Vector((0, 0, 1)))
        if across.length < 1e-4:
            across = Vector((1, 0, 0))
        across.normalize()
        up = across.cross(tangent)
        want = Vector(outward(points[i]))
        want = (want - tangent * want.dot(tangent)).normalized()
        angle = math.atan2(want.dot(across), want.dot(up))
        # The profile is symmetric, so half turns can be dropped to avoid twisting.
        while angle - previous > math.pi / 2:
            angle -= math.pi
        while angle - previous < -math.pi / 2:
            angle += math.pi
        point.tilt = angle
        previous = angle


def _strand_uv(obj, resolution, control_points):
    """u runs round the lock, v along it, so strand textures follow the hair."""
    mesh = obj.data
    ring = 8
    rows = len(mesh.vertices) // ring
    layer = mesh.uv_layers[0] if mesh.uv_layers else mesh.uv_layers.new(name="UVMap")
    layer.name = "UVMap"
    shift = (hash(obj.name) % 97) / 97
    for polygon in mesh.polygons:
        columns = [mesh.loops[k].vertex_index % ring for k in polygon.loop_indices]
        wraps = max(columns) - min(columns) > ring / 2
        for k, column in zip(polygon.loop_indices, columns):
            row = mesh.loops[k].vertex_index // ring
            u = (column + (ring if wraps and column < ring / 2 else 0)) / ring
            layer.data[k].uv = (shift + u * 0.5, row / max(1, rows - 1))
    polygons = len(mesh.polygons)
    mesh.polygons.foreach_set("use_smooth", np.ones(polygons, dtype=bool))


def flat_lock(name, points, outward, width, depth, rows=22):
    """Tapered lock with a lens-shaped section that keeps facing `outward(point)`, however it bends."""
    path = hermite(points, rows)
    section = [(-1, 0), (-0.6, 0.62), (0, 1), (0.6, 0.62), (1, 0), (0, -0.35)]
    vertices, uvs = [], []
    for i, centre in enumerate(path):
        t = i / (rows - 1)
        tangent = path[min(i + 1, rows - 1)] - path[max(i - 1, 0)]
        tangent = tangent / max(1e-9, np.linalg.norm(tangent))
        out = np.asarray(outward(centre), dtype=float)
        out = out - tangent * (out @ tangent)
        out = out / max(1e-9, np.linalg.norm(out))
        across = np.cross(tangent, out)
        # Full width soon after the root, then a long run to a sharp tip.
        size = min(1.0, 0.45 + t * 2.2) * (1 - max(0.0, (t - 0.45) / 0.55) ** 1.7) + 0.012
        for u, v in section:
            vertices.append(centre + across * u * size * width / 2 + out * v * size * depth / 2)
            uvs.append((0.5 + u / 2, 1 - t))
    n = len(section)
    faces = [(i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j) for i in range(rows - 1) for j in range(n)]
    obj = mesh_object(name, vertices, faces, uvs)
    recalculate_normals(obj)
    return obj


_TEMPLATES = {}


def _lock_templates():
    """Locks of the CC0 sample, straightened by extract_head.py."""
    if not _TEMPLATES:
        path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "assets", "cc0_head.npz")
        with np.load(path) as data:
            for name in [k[:-3] for k in data.files if k.startswith("lock") and k.endswith("_co")]:
                _TEMPLATES[name] = {k: data[f"{name}_{k}"] for k in ("co", "faces")}
    return [_TEMPLATES[k] for k in sorted(_TEMPLATES)]


def styled_lock(name, points, outward, width, depth, style):
    """Bends one of the sample's hand-made locks along `points`; keeps its split tips."""
    templates = _lock_templates()
    shape = templates[style % len(templates)]
    steps = 48
    path = hermite(points, steps)
    ahead = np.gradient(path, axis=0)
    ahead /= np.maximum(1e-9, np.linalg.norm(ahead, axis=1))[:, None]
    out = np.array([np.asarray(outward(p), dtype=float) for p in path])
    out -= ahead * (out * ahead).sum(axis=1)[:, None]
    out /= np.maximum(1e-9, np.linalg.norm(out, axis=1))[:, None]
    across = np.cross(ahead, out)
    at = shape["co"][:, 0] * (steps - 1)
    pick = lambda values: np.stack([np.interp(at, np.arange(steps), values[:, k]) for k in range(3)], axis=1)
    vertices = pick(path) + pick(across) * shape["co"][:, 1:2] * width / 2 + pick(out) * shape["co"][:, 2:3] * depth
    uvs = [(0.5 + across_share / 2, 1 - along) for along, across_share, _ in shape["co"]]
    return mesh_object(name, vertices, [tuple(int(i) for i in f) for f in shape["faces"]], uvs)
