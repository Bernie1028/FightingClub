"""Measures the body: cross-sections for belts and boots, and the skull for hair."""
import math

import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

from .cloth import positions


def hull(points):
    pts = sorted(map(tuple, points))
    def half(seq):
        out = []
        for p in seq:
            while len(out) > 1 and (out[-1][0] - out[-2][0]) * (p[1] - out[-2][1]) - (out[-1][1] - out[-2][1]) * (p[0] - out[-2][0]) <= 0:
                out.pop()
            out.append(p)
        return out[:-1]
    return np.array(half(pts) + half(reversed(pts)))


class Sections:
    """Convex outlines of the body where a plane cuts it."""

    def __init__(self, body):
        self.co = positions(body.data)
        edges = np.empty(len(body.data.edges) * 2, dtype=np.int64)
        body.data.edges.foreach_get("vertices", edges)
        self.edges = edges.reshape(-1, 2)

    def ring(self, origin, u, v, offset=0.0, count=32, keep=None):
        """`count` points around `origin`; `u` and `v` span the plane. `keep(xyz)` limits it to one limb."""
        origin, u, v = (np.asarray(a, dtype=float) for a in (origin, u, v))
        u = u / np.linalg.norm(u)
        v = v - u * (u @ v)
        v = v / np.linalg.norm(v)
        normal = np.cross(u, v)
        side = (self.co - origin) @ normal
        a, b = self.edges[:, 0], self.edges[:, 1]
        crossing = side[a] * side[b] < 0
        a, b = a[crossing], b[crossing]
        t = (side[a] / (side[a] - side[b]))[:, None]
        points = self.co[a] + (self.co[b] - self.co[a]) * t
        if keep is not None:
            points = points[keep(points)]
        if len(points) < 3:
            raise ValueError(f"No cross-section at {origin}")
        flat = np.stack([(points - origin) @ u, (points - origin) @ v], axis=1)
        outline = hull(flat)
        centre = (outline.min(axis=0) + outline.max(axis=0)) / 2
        ring = []
        for k in range(count):
            angle = 2 * math.pi * k / count
            d = np.array([math.cos(angle), math.sin(angle)])
            reach = ray_to_hull(outline - centre, d) + (offset(angle) if callable(offset) else offset)
            p = centre + d * reach
            ring.append(origin + u * p[0] + v * p[1])
        return np.array(ring)


def ray_to_hull(outline, d):
    best = 0.0
    for p, q in zip(outline, np.roll(outline, -1, axis=0)):
        e = q - p
        det = d[0] * -e[1] + e[0] * d[1]
        if abs(det) < 1e-12:
            continue
        t = (p[0] * -e[1] + e[0] * p[1]) / det
        s = (d[0] * p[1] - d[1] * p[0]) / det
        if -1e-6 <= s <= 1 + 1e-6 and t > best:
            best = t
    return best


def smooth_rings(rings, passes=1):
    rings = np.array(rings)
    for _ in range(passes):
        rings[1:-1] = (rings[:-2] + rings[1:-1] * 2 + rings[2:]) / 4
        rings = (np.roll(rings, 1, axis=1) + rings * 2 + np.roll(rings, -1, axis=1)) / 4
    return rings


class Skull:
    """Head surface in polar form. Azimuth 0 faces forward (-Y), 90 is the character's left."""

    def __init__(self, body, rig):
        co = positions(body.data)
        ears = body.vertex_groups["ears"].index
        neck = rig.data.bones["Head"].head_local.z
        in_head = co[:, 2] > neck - 0.02
        is_ear = np.array([any(g.group == ears and g.weight > 0.5 for g in v.groups) for v in body.data.vertices])
        faces = [tuple(p.vertices) for p in body.data.polygons if all(in_head[i] and not is_ear[i] for i in p.vertices)]
        self.tree = BVHTree.FromPolygons([tuple(p) for p in co], faces)
        head = co[in_head & ~is_ear]
        self.crown = co[:, 2].max()
        upper = head[head[:, 2] > self.crown - 0.12]
        self.centre = Vector((0, (upper[:, 1].min() + upper[:, 1].max()) / 2, self.crown - 0.105))
        ear = co[is_ear]
        self.ear = Vector((ear[:, 0].max(), ear[:, 1].mean(), ear[:, 2].mean()))
        self.lobe = Vector((ear[ear[:, 2] < ear[:, 2].min() + 0.008][:, 0].max(), 0, ear[:, 2].min()))
        low = ear[(ear[:, 2] < ear[:, 2].min() + 0.008) & (ear[:, 0] > 0)]
        self.lobe.y = low[:, 1].mean()
        front = head[np.abs(head[:, 0]) < 0.012]
        # The chin is the most forward point between the neck and the mouth.
        low_front = front[front[:, 2] < self.crown - 0.19]
        self.chin = Vector(low_front[low_front[:, 1].argmin()]) if len(low_front) else Vector((0, -0.1, neck))
        self.half_width = upper[:, 0].max()

    def direction(self, azimuth, elevation):
        a, e = math.radians(azimuth), math.radians(elevation)
        return Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))

    def surface(self, direction, lift=0.0):
        direction = direction.normalized()
        # From outside in, so the inner mouth and eye sockets are never hit.
        start = self.centre + direction * 0.4
        hit = self.tree.ray_cast(start, -direction, 0.4)[0]
        reach = (hit - self.centre).length if hit else 0.085
        return self.centre + direction * (reach + lift)

    def outward(self, point):
        return (Vector(point) - self.centre).normalized()

    def face(self, x, z, lift=0.0):
        """Point in front of the face at the given sideways and vertical position."""
        hit = self.tree.ray_cast(Vector((x, -1, z)), Vector((0, 1, 0)), 2)[0]
        y = hit.y if hit else self.centre.y
        return Vector((x, y - lift, z))
