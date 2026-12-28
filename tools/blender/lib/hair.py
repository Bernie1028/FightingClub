"""Pulled-back hair with a high ponytail, built from layered Bezier locks."""
import math
import random

import numpy as np
from mathutils import Vector

from .cloth import bind_rigid, finish, join
from .shapes import flat_lock, hair_lock, hermite, mesh_object, styled_lock

ROOT_DEPTH = 0.02
TAIL_BONES = ("HairTail_01", "HairTail_02", "HairTail_03")


def _slerp(a, b, t):
    angle = a.angle(b)
    if angle < 1e-4:
        return a.copy()
    return (a * math.sin((1 - t) * angle) + b * math.sin(t * angle)) / math.sin(angle)


def hairline(style, azimuth):
    """Elevation where hair starts, for azimuth -180..180."""
    points = style["hairline"]
    return float(np.interp(abs(azimuth), [p[0] for p in points], [p[1] for p in points]))


def _cap(skull, style, tie, material):
    """Closed scalp under the locks."""
    columns, rows = 72, 14
    vertices, uvs = [], []
    for i in range(rows + 1):
        t = i / rows
        for j in range(columns + 1):
            azimuth = -180 + 360 * j / columns
            start = skull.direction(azimuth, hairline(style, azimuth))
            lift = style["volume"] * math.sin(math.pi * min(1, t * 1.05)) ** 0.7 + 0.004 + 0.0015 * t
            vertices.append(skull.surface(_slerp(start, tie, t * 0.985), lift))
            uvs.append((j / columns * 9, 1 - t))
    stride = columns + 1
    faces = [(i * stride + j, i * stride + j + 1, (i + 1) * stride + j + 1, (i + 1) * stride + j) for i in range(rows) for j in range(columns)]
    obj = mesh_object("HairCap", vertices, faces, uvs)
    from .shapes import recalculate_normals
    recalculate_normals(obj)
    return finish(obj, material)


def _swept_locks(skull, style, tie, rng):
    """Strands combed from the hairline to the tie."""
    locks = []
    count = style["swept"]
    for i in range(count):
        azimuth = -180 + 360 * (i + rng.uniform(-0.3, 0.3)) / count
        start = skull.direction(azimuth, hairline(style, azimuth) + rng.uniform(-1.5, 2.5))
        lift = rng.uniform(0.0, 0.003)
        points = []
        for t in np.linspace(0, 0.97, 7):
            rise = style["volume"] * math.sin(math.pi * min(1, t * 1.05)) ** 0.7
            points.append(skull.surface(_slerp(start, tie, t), 0.0035 + rise + lift + 0.0015 * t))
        locks.append(flat_lock(f"Swept{i}", points, skull.outward, rng.uniform(0.018, 0.026), 0.0035, rows=13))
    return locks


class FringeShell:
    """Smooth surface the fringe hangs on: an ellipse round the head that closes over the crown."""

    def __init__(self, skull, style):
        self.centre = skull.centre
        self.half_width = style["fringe_width"]
        forehead = skull.face(0.0, skull.centre.z + 0.03).y
        self.reach = skull.centre.y - forehead + style["fringe_lift"]
        self.rise = skull.crown - skull.centre.z + 0.012

    def point(self, azimuth, z, inset=0.0):
        up = max(0.0, z - self.centre.z) / self.rise
        shrink = math.sqrt(max(0.02, 1 - up * up))
        a = math.radians(azimuth)
        return np.array([math.sin(a) * (self.half_width * shrink - inset), self.centre.y - math.cos(a) * (self.reach * shrink - inset), z])


def _smooth(t):
    t = min(1.0, max(0.0, t))
    return t * t * (3 - 2 * t)


def _clear_of(skull, p, gap):
    """Moves a point outward so the strand never dips into the cheek or temple."""
    away = Vector((p[0], p[1] - skull.centre.y, 0))
    distance = away.length
    away.normalize()
    hit = skull.tree.ray_cast(Vector((0, skull.centre.y, p[2])) + away * 0.4, -away, 0.4)[0]
    needed = (hit - Vector((0, skull.centre.y, p[2]))).length + gap if hit else 0
    return p if distance >= needed else np.array([*(Vector((0, skull.centre.y, 0)) + away * needed)[:2], p[2]])


def _face_locks(skull, style, rng):
    """Parted fringe. Each entry of style["fringe"] is (azimuth, tip x, tip z) of one lock per side."""
    shell = FringeShell(skull, style)
    top = skull.crown - style["part_drop"]
    locks = []
    for index, (azimuth, tip_x, tip_z) in enumerate(style["fringe"]):
        for side in (1, -1):
            for layer in range(2):
                turn = azimuth + (6 if layer else 0) + rng.uniform(-1.5, 1.5)
                end_z = tip_z + (0.012 if layer else 0) + rng.uniform(-0.004, 0.004)
                points = []
                for t in np.linspace(0, 1, 9):
                    z = top - azimuth * 0.00012 + (end_z - top) * t ** 1.3
                    # Roots dive under the combed-back hair, so their ends never show.
                    inset = 0.004 * layer + ROOT_DEPTH * (1 - _smooth(t / 0.18))
                    p = shell.point(4 + (turn - 4) * _smooth(t / style["fringe_turn"]) ** 0.7, z, inset)
                    # Falls toward its tip instead of following the shell all the way.
                    p[0] += (tip_x - p[0]) * _smooth((t - 0.15) / 0.85)
                    swing = style["fringe_wave"] * _smooth(t * 1.4)
                    p[0] += swing * math.sin(t * 9 + index * 1.3 + layer * 2)
                    p[1] += swing * math.cos(t * 8 + index * 1.3)
                    p = _clear_of(skull, p, 0.005 + 0.003 * (1 - layer))
                    p[0] *= side
                    points.append(Vector(p))
                locks.append(styled_lock(f"Fringe{index}_{side}_{layer}", points, lambda q: (q[0] / shell.half_width, (q[1] - skull.centre.y) / shell.reach, max(0.0, q[2] - skull.centre.z) / shell.rise), style["fringe_lock"] * rng.uniform(0.9, 1.1), 0.009, index + layer * 3))
    return locks


def _tail_curve(skull, style, tie):
    root = skull.surface(tie, 0.008)
    return hermite([root + Vector(p) for p in style["tail"]], 40)


def _tail_locks(style, curve, rng):
    """Locks laid around the tail curve, fullest past the middle."""
    locks = []
    count = style["tail_locks"]
    frames = np.gradient(curve, axis=0)
    for i in range(count):
        angle = i * 2.39996
        radius = math.sqrt((i + 0.5) / count) * style["tail_radius"]
        reach = rng.uniform(0.74, 1.0) if i > count // 4 else 1.0
        phase = rng.uniform(0, 6.28)
        points = []
        for t in np.linspace(0, 1, 8):
            at = min(len(curve) - 1, int(t * reach * (len(curve) - 1)))
            tangent = frames[at] / np.linalg.norm(frames[at])
            across = np.array([1.0, 0.0, 0.0])
            across -= tangent * (across @ tangent)
            across /= np.linalg.norm(across)
            other = np.cross(tangent, across)
            spread = radius * (0.32 + 0.68 * math.sin(min(1, t * 1.5) * math.pi / 2)) * (1 - 0.35 * max(0, t - 0.6) / 0.4)
            swirl = style["wave"] * min(1, t * 2.2)
            a = math.cos(angle) * spread + math.sin(t * style["curls"] + phase) * swirl
            b = math.sin(angle) * spread + math.cos(t * style["curls"] + phase) * swirl
            points.append(Vector(curve[at] + across * a + other * b))
        middle = Vector(curve[len(curve) // 2])
        locks.append(hair_lock(f"Tail{i}", points, lambda p, m=middle: Vector(p) - Vector((m.x, m.y, p[2])), rng.uniform(0.02, 0.032), 0.010, resolution=6 if style["wave"] else 4))
    return locks


def _bind_tail(obj, curve):
    """Blends along the three tail bones by position on the tail curve."""
    obj.vertex_groups.clear()
    groups = [obj.vertex_groups.new(name=n) for n in ("Head", *TAIL_BONES)]
    # Weight peaks: the tie follows the head, then each bone's middle.
    centres = [0.0, 0.2, 0.5, 0.84]
    ts = np.linspace(0, 1, len(curve))
    for v in obj.data.vertices:
        t = ts[np.argmin(np.linalg.norm(curve - np.array(v.co), axis=1))]
        weights = [float(np.interp(t, centres, row)) for row in np.eye(4)]
        for group, weight in zip(groups, weights):
            if weight > 0.001:
                group.add([v.index], weight, "REPLACE")


def build_hair(skull, style, material):
    """Returns (objects, tail curve, tie point)."""
    rng = random.Random(style["seed"])
    tie = skull.direction(*style["tie"])
    cap = _cap(skull, style, tie, material)
    head_hair = join([cap, *_swept_locks(skull, style, tie, rng), *_face_locks(skull, style, rng)], "Hair")
    bind_rigid(head_hair, "Head")
    curve = _tail_curve(skull, style, tie)
    tail = join(_tail_locks(style, curve, rng), "HairTail")
    _bind_tail(tail, curve)
    for obj in (head_hair, tail):
        finish(obj, material)
    return [head_hair, tail], curve, skull.surface(tie, 0.008)
