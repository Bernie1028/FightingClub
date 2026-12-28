"""Boots, bracers, gloves, belts and hanging cloth."""
import math

import numpy as np

from .cloth import bind_like, bind_rigid, cut, finish, inflate, positions, set_positions, thicken
from .fit import hull, ray_to_hull, smooth_rings
from .shapes import loft, mesh_object, recalculate_normals

SIDES = (("Left", 1), ("Right", -1))


def unit(v):
    v = np.asarray(v, dtype=float)
    return v / np.linalg.norm(v)


def smoothstep(x, low, high):
    t = np.clip((x - low) / (high - low), 0, 1)
    return t * t * (3 - 2 * t)


def stripe(line, half_width):
    """Two cuts that keep a strip on either side of line(xyz) = 0."""
    return [lambda p: half_width - line(p), lambda p: half_width + line(p)]


# --- belts and skirts ----------------------------------------------------------

def belt(sections, name, heights, offset, material, ripple=0.0, count=64):
    """Closed band round the waist; the ends turn inward so no gap shows."""
    def ring(z, extra, k=0):
        wave = lambda a: extra + ripple * math.sin(k * 2.1 + 3 * a) * 0.5 + ripple * math.sin(k * 1.7)
        return sections.ring((0, 0, z), (1, 0, 0), (0, 1, 0), wave, count, keep=lambda p: np.abs(p[:, 0]) < 0.24)
    rings = [ring(heights[0], 0.001)]
    rings += [ring(z, offset, k) for k, z in enumerate(np.linspace(heights[0], heights[1], heights[2]))]
    rings.append(ring(heights[1], 0.001))
    return loft(name, rings, material)


def hanging_panel(sections, name, top, bottom, half_width, front, offset, material, rows=22, columns=14, flare=0.02):
    """Loincloth that lies over the convex outline of hips and thighs."""
    vertices, uvs = [], []
    for i in range(rows + 1):
        t = i / rows
        z = top + (bottom - top) * t
        ring = sections.ring((0, 0, z), (1, 0, 0), (0, 1, 0), offset, 128, keep=lambda p: np.abs(p[:, 0]) < 0.24)
        middle = (ring[:, 1].min() + ring[:, 1].max()) / 2
        half = ring[ring[:, 1] < middle] if front else ring[ring[:, 1] > middle]
        half = half[np.argsort(half[:, 0])]
        width = half_width(t)
        for j in range(columns + 1):
            u = j / columns
            x = (u * 2 - 1) * width
            y = float(np.interp(x, half[:, 0], half[:, 1]))
            fold = 0.0035 * t * math.sin(u * 9.5 + 0.6)
            vertices.append((x, y + (-1 if front else 1) * (flare * t * t + fold), z))
            uvs.append((u, 1 - t))
    # Lift the lower rows clear of whatever bulges above them.
    grid = np.array(vertices).reshape(rows + 1, columns + 1, 3)
    limit = np.minimum.accumulate if front else np.maximum.accumulate
    grid[:, :, 1] = grid[:, :, 1] * 0.4 + limit(grid[:, :, 1], axis=0) * 0.6
    stride = columns + 1
    faces = [(i * stride + j, i * stride + j + 1, (i + 1) * stride + j + 1, (i + 1) * stride + j) for i in range(rows) for j in range(columns)]
    if front:
        faces = [tuple(reversed(f)) for f in faces]
    obj = mesh_object(name, grid.reshape(-1, 3), faces, uvs)
    return finish(obj, material)


# --- arms ----------------------------------------------------------------------

class Forearm:
    """Coordinates along one forearm: 0 at the elbow, 1 at the wrist."""

    def __init__(self, rig, side):
        bones = rig.data.bones
        self.side = side
        self.elbow = np.array(bones[f"{side}ForeArm"].head_local)
        self.wrist = np.array(bones[f"{side}Hand"].head_local)
        self.length = np.linalg.norm(self.wrist - self.elbow)
        self.axis = (self.wrist - self.elbow) / self.length
        sign = 1 if side == "Left" else -1
        # Outer side of the arm: away from the body and up, in the rest pose.
        self.out = unit(np.array([sign, 0.25, 0.6]) - self.axis * (np.array([sign, 0.25, 0.6]) @ self.axis))
        self.across = np.cross(self.axis, self.out)

    def along(self, p):
        return (p - self.elbow) @ self.axis

    def distance(self, p):
        d = p - self.elbow
        return np.linalg.norm(d - np.outer(d @ self.axis, self.axis), axis=1)

    def angle(self, p):
        d = p - self.elbow
        return np.arctan2(d @ self.across, d @ self.out)

    def ring(self, sections, s, offset, count=32):
        origin = self.elbow + self.axis * self.length * s
        return sections.ring(origin, self.out, self.across, offset, count, keep=lambda p: np.linalg.norm(p - origin, axis=1) < 0.09)


def sleeve(sections, arm, name, start, end, offset, material, rows=12, lip=0.0025):
    """Fitted tube on the forearm with turned-in ends."""
    rings = [arm.ring(sections, start + 0.02, 0.0005)]
    for i, s in enumerate(np.linspace(start, end, rows)):
        edge = lip if i in (0, rows - 1) else 0
        rings.append(arm.ring(sections, s, (offset(s) if callable(offset) else offset) + edge))
    rings.append(arm.ring(sections, end - 0.02, 0.0005))
    return loft(name, smooth_rings(rings), material)


def glove_field(rig, arm, wrist_from, finger_reach, thumb_reach):
    """Positive on the hand up to part of the first finger bones."""
    bones = rig.data.bones
    fingers = []
    for finger, bone, reach in [(f, 1, finger_reach) for f in ("Index", "Middle", "Ring", "Pinky")] + [("Thumb", 2, thumb_reach)]:
        root = bones[f"{arm.side}Hand{finger}{bone}"]
        head, tail = np.array(root.head_local), np.array(root.tail_local)
        fingers.append((head, unit(tail - head), np.linalg.norm(tail - head) * reach))

    def field(p):
        nearest = np.full(len(p), np.inf)
        value = np.full(len(p), np.inf)
        for head, axis, reach in fingers:
            d = p - head
            along = d @ axis
            away = np.linalg.norm(d - np.outer(np.maximum(along, 0), axis), axis=1)
            closer = away < nearest
            nearest[closer] = away[closer]
            value[closer] = (reach - along)[closer]
        return np.minimum.reduce([value, arm.along(p) - arm.length * wrist_from, 0.16 - arm.distance(p)])

    return field


# --- boots ---------------------------------------------------------------------

# Height where the cuts start turning from the shin to the foot.
BEND = 0.085
# Up to this height the shoe counts for the outline of its sole.
SOLE_REACH = 0.04


class Foot:
    def __init__(self, rig, sections, side, sign):
        bones = rig.data.bones
        self.side, self.sign = side, sign
        self.ankle = np.array(bones[f"{side}Foot"].head_local)
        self.knee = np.array(bones[f"{side}Leg"].head_local)
        toe = np.array(bones[f"{side}ToeBase"].tail_local) - self.ankle
        self.forward = unit([toe[0], toe[1], 0])
        self.right = np.cross(self.forward, [0, 0, 1])
        foot = sections.co[(sections.co[:, 0] * sign > 0) & (sections.co[:, 2] < 0.05)]
        self.toe_reach = ((foot - self.ankle) @ self.forward).max()

    def keep(self, p):
        return (p[:, 0] * self.sign > 0.01) & (p[:, 2] < self.knee[2])

    def keep_low(self, p):
        """Without the shin, which the tilted cuts round the heel would also hit."""
        return (p[:, 0] * self.sign > 0.01) & (p[:, 2] < BEND + 0.025)


def boot_rings(sections, foot, top, offset, count=40, slouch=0.0, toe_room=0.012):
    """Cross-sections from the cuff, round the heel and out to the toes."""
    rings = []
    back = -foot.forward
    leg = foot.knee - foot.ankle
    for i, z in enumerate(np.linspace(top, BEND + 0.012, 12)):
        centre = foot.ankle + leg * ((z - foot.ankle[2]) / leg[2])
        crease = slouch * math.sin(i * 2.4) * smoothstep(i, 1, 4)
        rings.append(sections.ring((centre[0], centre[1], z), foot.right, back, offset + crease, count, foot.keep))
    front = rings[-1][np.argmax((rings[-1] - foot.ankle) @ foot.forward)]
    pivot = np.array([foot.ankle[0], foot.ankle[1], 0]) + foot.forward * ((front - foot.ankle) @ foot.forward + 0.004)
    pivot[2] = BEND
    for phi in np.linspace(0, math.pi / 2, 9)[1:]:
        v = back * math.cos(phi) + np.array([0, 0, -1.0]) * math.sin(phi)
        rings.append(sections.ring(pivot, foot.right, v, offset, count, foot.keep_low))
    start = (pivot - foot.ankle) @ foot.forward
    for reach in np.linspace(start, foot.toe_reach - 0.006, 9)[1:]:
        origin = np.array([foot.ankle[0], foot.ankle[1], 0.03]) + foot.forward * reach
        rings.append(sections.ring(origin, foot.right, (0, 0, -1), offset, count, foot.keep_low))
    tip = rings[-1]
    middle = tip.mean(axis=0)
    for shrink, ahead in ((0.9, 0.45), (0.66, 0.82), (0.3, 1.0)):
        rings.append(middle + (tip - middle) * shrink + foot.forward * toe_room * ahead)
    rings = smooth_rings(rings, 2)
    rings[:, :, 2] = np.where(rings[:, :, 2] < 0.012, 0.0, rings[:, :, 2])
    return rings


def split_toe(rings, foot, depth=0.011):
    """The notch of a tabi boot, between the big toe and the others."""
    rings = np.array(rings)
    reach = (rings - foot.ankle) @ foot.forward
    lateral = (rings - foot.ankle) @ foot.right
    front = reach > foot.toe_reach - 0.07
    # `right` points outward on one foot and inward on the other; the big toe is on the inside.
    inward = -foot.sign * np.sign(foot.right[0])
    span = lateral[front]
    inner = span.max() if inward > 0 else span.min()
    width = span.max() - span.min()
    groove = inner - inward * width * 0.37
    pull = np.exp(-(((lateral - groove) / 0.0055) ** 2)) * smoothstep(reach, foot.toe_reach - 0.055, foot.toe_reach - 0.005) * depth
    upper = smoothstep(rings[:, :, 2], 0.004, 0.018)
    rings[:, :, 2] -= np.minimum(rings[:, :, 2] * 0.6, pull * upper)
    rings -= foot.forward * (pull * smoothstep(reach, foot.toe_reach - 0.02, foot.toe_reach))[:, :, None]
    return rings


def boot(rings, name, material, lining=0.018):
    """Closed toe, open cuff with a visible inside edge."""
    first = rings[0]
    centre = first.mean(axis=0)
    inner = centre + (first - centre) * 0.93
    low = inner - np.array([0, 0, lining])
    return loft(name, np.concatenate([[low], [inner], rings]), material, cap_end=True)


def sole(boot_object, name, height, grow, material):
    """Reaches `grow` past the widest outline of the shoe above it, so no toe hangs over."""
    obj = cut(boot_object, lambda p: height - p[:, 2], name)
    co, shoe = positions(obj.data), positions(boot_object.data)
    centre = co[:, :2].mean(axis=0)
    away = co[:, :2] - centre
    distance = np.maximum(1e-6, np.linalg.norm(away, axis=1))[:, None]
    away = away / distance
    wide = hull(shoe[shoe[:, 2] < SOLE_REACH][:, :2]) - centre
    ground = co[:, 2] < co[:, 2].min() + 0.002
    # The walking surface is narrower than the shoe, so each layer has its own outline.
    edges = {low: hull(co[ground if low else slice(None)][:, :2]) - centre for low in (True, False)}
    ratio = np.array([ray_to_hull(wide, d) / max(1e-6, ray_to_hull(edges[bool(low)], d)) for d, low in zip(away, ground)])[:, None]
    spread = centre + away * (distance * np.maximum(1, ratio) + grow)
    set_positions(obj.data, np.column_stack([spread, co[:, 2]]))
    thicken(obj, 0.0015, 0)
    return finish(obj, material)


def overlay(source, field, name, material, lift=0.0012, thickness=0.002, bevel=0.0007):
    """Extra layer cut from an existing part: trims, plates, stripes."""
    obj = cut(source, field, name)
    inflate(obj, lift)
    thicken(obj, thickness, bevel)
    return finish(obj, material)


def bind_all(objects, body):
    for obj in objects:
        bind_like(obj, body)


def bind_rigid_all(objects, bone):
    for obj in objects:
        bind_rigid(obj, bone)
