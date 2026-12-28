"""Builds public/models/ao_kannazuki.glb.

Run: blender --background --python tools/blender/build_ao.py [-- --draft]
"""
import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import cloth, export, face, gear, hair, human, materials, rig as rigging, shapes  # noqa: E402
from lib.cloth import garment, profile  # noqa: E402
from lib.fit import Sections, Skull  # noqa: E402

NAME = "ao_kannazuki"
# How the anime body is fitted; the numbers come from the outlines on the design sheet.
ANIME = {
    "shape": {"Nail_Off": 1.0, "All_M": 0.5, "Breasts_L": 0.38},
    "size": 1.29, "neck": 1.372, "neck_fade": 0.1, "neck_reach": 0.085,
    # Hip and shoulder joint: height in the source, height here.
    "levels": [(0.661, 0.844), (0.983, 1.276)],
    # Height, then scale sideways and in depth, and shift in depth.
    "torso": [(0.8, 1.16, 1.5, 0.0), (0.95, 1.3, 1.4, 0.0), (1.05, 1.36, 1.4, 0.002), (1.2, 1.42, 1.55, -0.005), (1.28, 1.52, 1.6, -0.012), (1.33, 1.66, 1.65, -0.012), (1.4, 1.66, 1.65, -0.012)],
    "widths": {"UpperLeg": 1.38, "LowerLeg": 1.34, "UpperArm": 1.4, "LowerArm": 1.36},
}
BODY = {"height": 1.62, "anime": ANIME,
 "macro": {"gender": 0.0,
           "age": 0.45,
           "muscle": 0.58,
           "weight": 0.4,
           "proportions": 0.9,
           "height": 0.5,
           "cupsize": 0.68,
           "firmness": 0.9,
           "race": {"asian": 0.6, "caucasian": 0.4, "african": 0.0}},
 "details": {"torso-scale-depth-incr": 0.8, "lr-upperleg-scale-depth-incr": 0.65, "hip-scale-depth-incr": 0.1, "lr-lowerleg-scale-depth-incr": 0.2,
        "breast-trans-up": 0.5,
             "breast-point-decr": 0.8,
             "breast-volume-vert-down": 0.35,
             "measure-waist-circ-decr": 0.3,
             "head-trans-backward": 0.6,
             "neck-trans-backward": 0.3,
             "measure-shoulder-dist-decr": 1.0,
             "torso-scale-horiz-decr": 0.25,
             "lr-upperarm-fat-decr": 0.6,
             "lr-upperarm-shoulder-muscle-decr": 0.6,
             "lr-upperleg-fat-decr": 0.4}}
HAIR = {
    "seed": 11, "tie": (180, 57), "volume": 0.007, "swept": 84, "wave": 0.0, "curls": 0.0,
    "hairline": [(0, 30), (18, 30), (25, 30), (50, 25), (72, 8), (84, 12), (106, 12), (118, -26), (132, -38), (180, -46)],
    # Azimuth round the head, then the tip's distance from the middle and height, from the design sheet.
    "fringe": [(24, 0.027, 1.52), (30, 0.031, 1.499), (36, 0.041, 1.501), (42, 0.051, 1.487), (48, 0.057, 1.471), (55, 0.054, 1.438), (62, 0.057, 1.413), (68, 0.063, 1.385), (74, 0.071, 1.373), (80, 0.08, 1.397)],
    "fringe_width": 0.088, "fringe_lift": 0.032, "fringe_lock": 0.031, "fringe_wave": 0.0, "fringe_turn": 0.3, "part_drop": 0.012,
    "tail": [(0, 0, 0), (0, 0.05, 0.022), (0, 0.11, -0.03), (0, 0.145, -0.16), (0, 0.15, -0.32), (0, 0.175, -0.5)],
    "tail_locks": 34, "tail_radius": 0.042,
}
HEM = 1.106
# Where the standing collar meets the top, its height, and how much it rises toward the nape.
COLLAR_SEAM, COLLAR_HEIGHT, COLLAR_TILT = 1.368, 0.052, 0.34


def palette():
    m = materials
    return {
        "silk": m.silk("IceSilk", "#b4d5e9", "#cfe5f2"),
        "white": m.silk("WhiteSilk", "#dfe5ee", "#f2f6fa", 0.4),
        "navy": m.silk("NavySilk", "#1f2f4c", "#2c4167", 0.42),
        "blue": m.silk("BlueCord", "#33569a", "#4a72b8", 0.45),
        "leather": m.leather("NavyLeather", "#1a2136", 0.4),
        "boot": m.canvas("TabiCanvas", "#27304e"),
        "sole": m.canvas("TabiSole", "#4a3627", 0.8),
        "silver": m.metal("Silver", "#c4c9d2"),
        "hair": m.hair("HairIndigo", "#33365a"),
    }


# --- cut lines -----------------------------------------------------------------

def keyhole(p):
    """Negative inside the drop-shaped opening on the chest."""
    top, bottom, widest = 1.32, 1.178, 0.041
    t = np.clip((top - p[:, 2]) / (top - bottom), 0, 1)
    half = widest * np.sin(np.pi * t ** 1.4)
    distance = (np.abs(p[:, 0]) - half) * 0.9
    outside = np.maximum(p[:, 2] - top, bottom - p[:, 2])
    distance = np.where(outside > 0, np.hypot(np.abs(p[:, 0]), outside), distance)
    return np.where(p[:, 1] < -0.01, distance, 1.0)


def armhole(p):
    return profile(p[:, 2], [(1.10, 0.17), (1.18, 0.165), (1.205, 0.146), (1.235, 0.122), (1.30, 0.104), (1.345, 0.082), (1.40, 0.07)]) - np.abs(p[:, 0])


def top_field(p):
    return np.minimum.reduce([p[:, 2] - HEM, armhole(p), 0.006 - collar_base(p), keyhole(p)])


def shorts_field(rig):
    hip = np.array(rig.data.bones["LeftUpLeg"].head_local)
    knee = np.array(rig.data.bones["LeftLeg"].head_local)
    axis = gear.unit(knee - hip)

    def field(p):
        q = np.array(p)
        q[:, 0] = np.abs(q[:, 0])
        along = (q - hip) @ axis
        hem = 0.082 - 0.32 * np.maximum(0, q[:, 0] - 0.12) - along
        vent = (np.hypot((q[:, 0] - 0.122) / 0.03, (q[:, 2] - 0.992) / 0.042) - 1) * 0.03
        vent = np.where(q[:, 1] < 0.015, vent, 1.0)
        return np.minimum.reduce([1.03 - q[:, 2], hem, vent, 0.24 - q[:, 0]])

    return field


# --- parts ---------------------------------------------------------------------

def build_top(base, tree, sections, body, m):
    draped = cloth.drape(base, HEM, (1.17, 1.25), 0.008)
    parts = [garment(draped, tree, top_field, "Top", m["silk"], offset=0.004, smoothing=12)]
    cloth.bpy.data.objects.remove(draped)
    edge = lambda p: np.minimum(armhole(p), keyhole(p))
    in_front = lambda p: np.where(p[:, 1] < 0, 1.0, -1.0)
    seam = lambda p: np.abs(p[:, 0]) - profile(p[:, 2], [(1.12, 0.062), (1.2, 0.088), (1.3, 0.104)])
    lap = lambda p: p[:, 0] - (1.182 - p[:, 2]) * 0.62
    trims = {
        "TopEdge": [lambda p: 0.0105 - edge(p)],
        "TopHem": [lambda p: HEM + 0.021 - p[:, 2]],
        "TopSeam": [in_front, *gear.stripe(seam, 0.0014)],
        # The left side laps over the right below the opening.
        "TopLap": [in_front, lambda p: 1.19 - p[:, 2], lambda p: p[:, 2] - HEM - 0.018, *gear.stripe(lap, 0.0055)],
    }
    shell = parts[0]
    for name, field in trims.items():
        lift = 0.0008 if name == "TopSeam" else 0.0012
        parts.append(gear.overlay(shell, field, name, m["navy"], lift=lift, thickness=0.0016))
    parts += build_collar(sections, m)
    for part in parts:
        cloth.level_hem(part, HEM - 0.001)
    gear.bind_all(parts, body)
    return parts


def collar_base(p):
    """Height above the plane the collar stands on, which rises toward the nape."""
    return p[:, 2] - COLLAR_SEAM - COLLAR_TILT * p[:, 1]


def notch_edge(rings, half, s):
    """Where the collar's rings meet the notch on one side, from the seam up."""
    edge = []
    for ring in rings:
        front = ring[(ring[:, 1] < -0.02) & (ring[:, 0] * s > -0.012)]
        front = front[np.argsort(front[:, 0] * s)]
        gap = front[:, 0] * s - half(front)
        i = np.argmax(gap > 0)
        t = gap[i] / (gap[i] - gap[i - 1])
        edge.append(front[i] + (front[i - 1] - front[i]) * t)
    return np.array(edge)


def build_collar(sections, m):
    """Standing collar with a small notch at the throat, piped along its whole free edge."""
    keep = lambda p: np.hypot(p[:, 0], p[:, 1]) < 0.105
    ring = lambda t, offset: sections.ring((0, 0, COLLAR_SEAM + COLLAR_HEIGHT * t), (1, 0, 0), (0, 1, COLLAR_TILT), offset, 96, keep=keep)
    rings = gear.smooth_rings([ring(t, 0.0085 + 0.0025 * t) for t in np.linspace(0, 1, 7)])
    half = lambda p: np.maximum(0, collar_base(p) - 0.016) * 0.42 + 0.0015
    tube = shapes.loft("CollarTube", rings, m["silk"])
    collar = cloth.cut(tube, lambda p: np.where(p[:, 1] < -0.02, np.abs(p[:, 0]) - half(p), 1.0), "Collar")
    cloth.thicken(collar, 0.003)
    cloth.finish(collar, m["silk"])
    cloth.bpy.data.objects.remove(tube)
    left, right = (notch_edge(rings, half, s) for s in (1, -1))
    top = rings[-1]
    top = top[(top[:, 1] > -0.02) | (np.abs(top[:, 0]) > half(top) + 0.003)]
    # From the notch's left side round the nape to the right one.
    top = top[np.argsort(-np.arctan2(top[:, 0], top[:, 1]))]
    outward = lambda p: p + np.column_stack([p[:, 0], p[:, 1], np.zeros(len(p))]) * 0.03
    piping = shapes.tube("CollarRim", outward(np.vstack([left, top, right[::-1]])), 0.0034, m["navy"], count=130)
    seam = shapes.tube("CollarSeam", ring(0, 0.009), 0.0016, m["silk"], closed=True)
    return [collar, piping, seam] + build_clasp((left[0] + right[0]) / 2 + [0, -0.004, 0.003], m)


def build_clasp(at, m):
    """Silver frog fastener: a centre knot with two looped wings."""
    parts = [shapes.tube("ClaspKnot", [at + [0, -0.004, 0.004], at + [0, -0.007, 0], at + [0, -0.004, -0.004]], lambda t: 0.0022 + 0.0035 * math.sin(math.pi * t), m["silver"], count=7)]
    for s in (1, -1):
        for size, shift in ((0.010, 0.012), (0.0062, 0.026)):
            loop = [at + [s * (shift + size * math.cos(a)), -0.004 + 0.22 * (shift + size * math.cos(a)), 0.55 * size * math.sin(a)] for a in np.linspace(0, 2 * math.pi, 16, endpoint=False)]
            parts.append(shapes.tube(f"ClaspLoop{s}{size}", loop, 0.0015, m["silver"], ring=6, closed=True))
    return parts


def build_lower(base, tree, sections, body, rig, m):
    field = shorts_field(rig)
    shorts = garment(base, tree, field, "Shorts", m["silk"], offset=0.0035, smoothing=4)
    trim = gear.overlay(shorts, [lambda p: 0.011 - field(p), lambda p: 1.004 - p[:, 2]], "ShortsTrim", m["navy"])
    sash = gear.belt(sections, "Sash", (0.99, 1.06, 10), 0.0155, m["white"], ripple=0.0022)
    gear.bind_all([shorts, trim, sash], body)
    parts = [shorts, trim, sash]
    parts += build_panels(sections, rig, m)
    parts += build_sash_ends(sections, rig, m)
    return parts


def build_panels(sections, rig, m):
    parts = []
    for label, front, bottom, width in (("Front", True, 0.715, 0.088), ("Back", False, 0.735, 0.09)):
        top = 1.02
        half = lambda t, w=width: w * (0.93 + 0.12 * t)
        panel = gear.hanging_panel(sections, f"Panel{label}", top, bottom, half, front, 0.0085, m["silk"])
        height = top - bottom
        distance = lambda p, h=height, b=bottom: np.minimum(half((top - p[:, 2]) / h) - np.abs(p[:, 0]), p[:, 2] - b)
        pieces = [panel]
        border = cloth.cut(panel, lambda p: 0.0165 - distance(p), f"Panel{label}Trim")
        line = cloth.cut(panel, [lambda p, b=bottom: b + 0.075 - p[:, 2], lambda p: np.abs(p[:, 0]) - 0.028, *gear.stripe(lambda p: distance(p) - 0.024, 0.0011)], f"Panel{label}Line")
        for obj, material, lift in ((border, m["navy"], 0.0016), (line, m["blue"], 0.0012)):
            cloth.inflate(obj, lift)
            cloth.thicken(obj, 0.0012, 0)
            pieces.append(cloth.finish(obj, material))
        cloth.thicken(panel, 0.0022, 0, lining=60)
        cloth.finish(panel, m["silk"])
        co = cloth.positions(panel.data)
        ys = [co[np.abs(co[:, 2] - z) < 0.012][:, 1].mean() for z in np.linspace(top - 0.012, bottom + 0.012, 4)]
        points = [(0, y, z) for y, z in zip(ys, np.linspace(top, bottom, 4))]
        names = [f"Panel{label}_0{i}" for i in (1, 2, 3)]
        rigging.add_chain(rig, names, points, "Hips")
        for obj in pieces:
            rigging.bind_chain(obj, names, "Hips", points)
        parts += pieces
    return parts


def build_sash_ends(sections, rig, m):
    ring = sections.ring((0, 0, 1.03), (1, 0, 0), (0, 1, 0), 0.013, 64, keep=lambda p: np.abs(p[:, 0]) < 0.24)
    front, back = ring[:, 1].min(), ring[:, 1].max()
    parts = [knot("SashKnot", (0, front - 0.008, 1.03), 0.024, m["white"])]
    gear.bind_rigid_all(parts, "Hips")
    for s, label, drop, lean in ((1, "L", 0.215, 0.05), (-1, "R", 0.18, 0.045)):
        path = [(0.006 * s, front - 0.012, 1.03), (0.02 * s, front - 0.026, 0.985), (lean * 0.8 * s, front - 0.034, 0.92), (lean * s, front - 0.04, 1.03 - drop)]
        tail = shapes.strip(f"KnotTail{label}", path, [0.024, 0.034, 0.042, 0.05], (1, 0, 0.1 * s), m["white"], rows=16, fold=0.003)
        names = [f"KnotTail_{label}_0{i}" for i in (1, 2)]
        points = rigging.even_points(shapes.hermite(path, 30), 3)
        rigging.add_chain(rig, names, points, "Hips")
        rigging.bind_chain(tail, names, "Hips", points)
        parts.append(tail)
    parts += build_bow(back, rig, m)
    return parts


def knot(name, at, size, material):
    at = np.array(at)
    path = [at + [0, 0.002, size * 0.72], at + [0, -0.004, 0], at + [0, 0.002, -size * 0.72]]
    return shapes.tube(name, path, lambda t: size * (0.62 + 0.42 * math.sin(math.pi * t)), material, count=9, ring=14)


def build_bow(back, rig, m):
    """Large bow at the back with two long ribbons."""
    bow = [knot("BowKnot", (0, back + 0.012, 1.03), 0.026, m["white"])]
    for s in (1, -1):
        path = [(0.01 * s, back + 0.014, 1.035), (0.06 * s, back + 0.035, 1.07), (0.15 * s, back + 0.045, 1.062), (0.168 * s, back + 0.04, 1.015), (0.085 * s, back + 0.045, 0.99), (0.01 * s, back + 0.018, 1.02)]
        bow.append(shapes.strip(f"BowLoop{s}", path, [0.028, 0.06, 0.074, 0.074, 0.058, 0.028], (0, 0.9, 0.45), m["white"], rows=26, fold=0.004))
    gear.bind_rigid_all(bow, "Hips")
    for s, label in ((1, "L"), (-1, "R")):
        path = [(0.012 * s, back + 0.02, 1.02), (0.07 * s, back + 0.055, 0.93), (0.14 * s, back + 0.07, 0.76), (0.19 * s, back + 0.085, 0.58), (0.245 * s, back + 0.105, 0.43)]
        ribbon = shapes.strip(f"Ribbon{label}", path, [0.03, 0.05, 0.062, 0.074, 0.084], (1, 0.35 * s, 0.1 * s), m["white"], rows=30, fold=0.007)
        names = [f"Ribbon_{label}_0{i}" for i in (1, 2)]
        points = rigging.even_points(shapes.hermite(path, 40), 3)
        rigging.add_chain(rig, names, points, "Hips")
        rigging.bind_chain(ribbon, names, "Hips", points)
        bow.append(ribbon)
    return bow


def build_arms(base, tree, sections, body, rig, m):
    parts, covers = [], []
    for side, _ in gear.SIDES:
        arm = gear.Forearm(rig, side)
        field = gear.glove_field(rig, arm, 0.86, 0.75, 0.55)
        covers.append(field)
        glove = garment(base, tree, field, f"Glove{side}", m["leather"], offset=0.0018, thickness=0.0016, smoothing=1, bevel=0.0006)
        guard = gear.sleeve(sections, arm, f"Bracer{side}", 0.2, 0.98, lambda s: 0.0055 + 0.002 * (1 - s), m["leather"], rows=16)
        plate_field = lambda p, a=arm: np.minimum.reduce([
            (0.95 - np.abs(a.angle(p))) * 0.035,
            a.along(p) - a.length * 0.17 - 0.02 * np.abs(a.angle(p)),
            a.length * 0.86 - a.along(p) - 0.012 * np.abs(a.angle(p)),
        ])
        plate = gear.overlay(guard, plate_field, f"Plate{side}", m["leather"], lift=0.0022, thickness=0.003)
        rim = gear.overlay(plate, lambda p, f=plate_field: 0.0032 - f(p), f"PlateRim{side}", m["silver"], lift=0.0006, thickness=0.0014, bevel=0)
        cords = []
        for index, s in enumerate((0.24, 0.3, 0.84, 0.9)):
            ring = arm.ring(sections, s, 0.0105 - 0.001 * index, 28)
            cords.append(shapes.tube(f"Cord{side}{index}", ring, 0.0046, m["blue"], ring=8, closed=True))
        objects = [glove, guard, plate, rim, *cords]
        gear.bind_all(objects, body)
        parts += objects
    return parts, covers


def build_boots(sections, body, rig, m):
    parts = []
    for side, sign in gear.SIDES:
        foot = gear.Foot(rig, sections, side, sign)
        rings = gear.split_toe(gear.boot_rings(sections, foot, 0.222, 0.0075, count=56, slouch=0.0028), foot)
        shoe = gear.boot(rings, f"Tabi{side}", m["boot"])
        bottom = gear.sole(shoe, f"TabiSole{side}", 0.011, 0.0028, m["sole"])
        ankle = gear.overlay(shoe, gear.stripe(lambda p: p[:, 2] - 0.12, 0.008), f"TabiStrap{side}", m["boot"], lift=0.001, thickness=0.002)
        seam = gear.overlay(shoe, [lambda p: p[:, 2] - 0.012, *gear.stripe(lambda p, f=foot: (p - f.ankle) @ f.forward - 0.075 - 0.35 * p[:, 2], 0.0016)], f"TabiSeam{side}", m["navy"], lift=0.0004, thickness=0.0009, bevel=0)
        cuff = shapes.tube(f"TabiCuff{side}", rings[0], 0.0034, m["boot"], ring=8, closed=True)
        objects = [shoe, bottom, ankle, seam, cuff]
        gear.bind_all(objects, body)
        parts += objects
    return parts


def build_headwear(skull, tie, rig, m):
    tie_point = np.array(tie)
    up = np.array(skull.direction(180, 57))
    side = np.array([1.0, 0, 0])
    other = np.cross(up, side)
    ring = [tie_point + up * 0.01 + (side * math.cos(a) + other * math.sin(a)) * 0.025 for a in np.linspace(0, 2 * math.pi, 22, endpoint=False)]
    parts = [shapes.tube("HairTie", ring, 0.0075, m["silk"], ring=8, closed=True)]
    bun = [tie_point + up * 0.02 + (side * math.cos(a) + other * math.sin(a)) * 0.017 for a in np.linspace(0, 2 * math.pi, 18, endpoint=False)]
    parts.append(shapes.tube("HairRoot", bun, 0.0125, m["hair"], ring=10, closed=True))
    for s, tilt, reach in ((1, 0.34, 0.088), (-1, 0.34, 0.088), (-1, -0.3, 0.095)):
        direction = gear.unit([s, -0.22, tilt])
        near, far = tie_point + up * 0.012 - direction * 0.035, tie_point + up * 0.012 + direction * reach
        parts.append(shapes.tube(f"Pin{s}{tilt}", [near, far], lambda t: 0.0014 + 0.0008 * t, m["silver"], count=8, ring=7))
        bead = lambda t: 0.0016 + 0.0052 * abs(math.sin(math.pi * (t * 2.0 + 0.02))) * (1 - 0.35 * t)
        parts.append(shapes.tube(f"PinHead{s}{tilt}", [far - direction * 0.002, far + direction * 0.026], bead, m["silver"], count=15, ring=9))
    gear.bind_rigid_all(parts, "Head")
    for s, label in ((1, "L"), (-1, "R")):
        root = tie_point + up * 0.008 + side * s * 0.022
        path = [root, root + [0.045 * s, 0.03, -0.022], root + [0.075 * s, 0.055, -0.085], root + [0.11 * s, 0.075, -0.16]]
        ribbon = shapes.strip(f"HairRibbon{label}", path, [0.012, 0.022, 0.024, 0.026], (0.35, 0.5, 1), m["silk"], rows=18, columns=4, fold=0.0025, thickness=0.0016)
        names = [f"HairRibbon_{label}_0{i}" for i in (1, 2)]
        points = rigging.even_points(shapes.hermite(path, 30), 3)
        rigging.add_chain(rig, names, points, "Head")
        rigging.bind_chain(ribbon, names, "Head", points)
        parts.append(ribbon)
    return parts


def main():
    human.reset_scene()
    body, rig, head = human.create_human(NAME, BODY)
    m = palette()
    sections, skull = Sections(body), Skull(body, rig)
    base, tree = cloth.subdivided(body), cloth.bvh_of(body)

    parts = build_top(base, tree, sections, body, m)
    parts += build_lower(base, tree, sections, body, rig, m)
    arms, glove_fields = build_arms(base, tree, sections, body, rig, m)
    parts += arms + build_boots(sections, body, rig, m)
    hair_parts, curve, tie = hair.build_hair(skull, HAIR, m["hair"])
    rigging.add_chain(rig, hair.TAIL_BONES, rigging.even_points(curve, 4), "Head")
    parts += build_headwear(skull, tie, rig, m)

    shorts = shorts_field(rig)
    arms_axes = [gear.Forearm(rig, side) for side, _ in gear.SIDES]
    bracer = lambda p: np.maximum.reduce([np.minimum.reduce([a.along(p) - a.length * 0.2, 0.07 - a.distance(p), a.length * 0.98 - a.along(p)]) for a in arms_axes])
    covered = [top_field, shorts, *glove_fields, bracer, lambda p: 0.222 - p[:, 2], lambda p: np.minimum(p[:, 2] - 1.0, 1.06 - p[:, 2]) - np.where(np.abs(p[:, 0]) < 0.24, 0, 1)]
    faces = face.finish_head(body, NAME, head, covered, skull)
    cloth.bpy.data.objects.remove(base)
    export.finish(NAME, rig, body, parts, hair_parts, faces)


if __name__ == "__main__":
    main()
