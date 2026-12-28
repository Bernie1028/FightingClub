"""Builds public/models/scarlett_walker.glb.

Run: blender --background --python tools/blender/build_scarlett.py [-- --draft]
"""
import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import cloth, export, face, gear, hair, human, materials, rig as rigging, shapes  # noqa: E402
from lib.cloth import garment, profile  # noqa: E402
from lib.fit import Sections, Skull  # noqa: E402

NAME = "scarlett_walker"
# How the anime body is fitted; the numbers come from the outlines on the design sheet.
ANIME = {
    "shape": {"Nail_Off": 1.0, "All_M": 0.5, "Breasts_L": 0.38},
    "size": 1.38, "neck": 1.466, "neck_fade": 0.1, "neck_reach": 0.125,
    # Hip and shoulder joint: height in the source, height here.
    "levels": [(0.661, 0.905), (0.983, 1.363)],
    # Height, then scale sideways and in depth, and shift in depth.
    "torso": [(0.855, 1.12, 1.75, 0.0), (1.0, 1.38, 1.6, 0.0), (1.12, 1.5, 1.7, 0.002), (1.2, 1.54, 1.72, 0.0), (1.28, 1.66, 1.75, -0.003), (1.37, 1.68, 1.9, -0.008), (1.415, 1.95, 1.95, -0.012), (1.44, 2.2, 2.05, -0.012), (1.5, 2.2, 2.05, -0.012)],
    "widths": {"UpperLeg": (1.34, 1.52), "LowerLeg": 1.45, "UpperArm": 1.52, "LowerArm": 1.48},
}
BODY = {"height": 1.73, "anime": ANIME,
 "macro": {"gender": 0.0,
           "age": 0.5,
           "muscle": 0.75,
           "weight": 0.45,
           "proportions": 0.9,
           "height": 0.6,
           "cupsize": 0.68,
           "firmness": 0.9,
           "race": {"asian": 0.0, "caucasian": 1.0, "african": 0.0}},
 "details": {"torso-scale-depth-incr": 0.8, "lr-upperleg-scale-depth-incr": 0.8, "hip-scale-depth-incr": 0.4, "lr-lowerleg-scale-depth-incr": 0.4,
        "breast-trans-up": 0.5,
             "breast-point-decr": 0.8,
             "breast-volume-vert-down": 0.35,
             "measure-waist-circ-decr": 0.3,
             "measure-shoulder-dist-decr": 1.0,
             "torso-scale-horiz-decr": 0.1,
             "lr-upperarm-shoulder-muscle-decr": 0.7,
             "lr-upperarm-fat-decr": 0.7,
             "lr-lowerarm-fat-decr": 0.4,
             "measure-neck-circ-decr": 0.7}}
HAIR = {
    "seed": 5, "tie": (180, 47), "volume": 0.015, "swept": 78, "wave": 0.011, "curls": 15.0,
    "hairline": [(0, 28), (18, 30), (25, 32), (50, 25), (72, 8), (84, 12), (106, 12), (118, -26), (132, -38), (180, -44)],
    "fringe": [(22, 0.038, 1.616), (30, 0.049, 1.603), (38, 0.059, 1.588), (46, 0.064, 1.563), (54, 0.07, 1.533), (62, 0.076, 1.499), (70, 0.082, 1.472), (78, 0.089, 1.445)],
    "fringe_width": 0.097, "fringe_lift": 0.03, "fringe_lock": 0.031, "fringe_wave": 0.006, "fringe_turn": 0.3, "part_drop": 0.008,
    "tail": [(0, 0, 0), (0, 0.055, 0.03), (0, 0.105, -0.02), (0, 0.125, -0.13), (0, 0.12, -0.25), (0, 0.135, -0.37)],
    "tail_locks": 44, "tail_radius": 0.068,
}
HEM, WAIST = 1.18, 1.03


def palette():
    m = materials
    return {
        "black": m.leather("BlackLeather", "#232529", 0.38),
        "red": m.leather("RedLeather", "#a62426", 0.36),
        "rib": m.canvas("RibbedElastic", "#1f2124", 0.65),
        "wrap": m.canvas("RedWrap", "#a8272a", 0.72),
        "lace": m.canvas("RedLace", "#b02a2d", 0.7),
        "sole": m.canvas("RubberSole", "#2a2422", 0.75),
        "steel": m.metal("Steel", "#b9bcc2"),
        "gold": m.metal("Gold", "#e0b050", 0.22),
        "hair": m.hair("HairGold", "#cda068"),
        "band": m.canvas("HairBand", "#2a1f1a", 0.7),
    }


# --- cut lines -----------------------------------------------------------------

def neckline(p):
    front = 1.314 + 0.07 * (np.abs(p[:, 0]) / 0.066) ** 5 - p[:, 2]
    back = 1.275 - p[:, 2]
    blend = gear.smoothstep(p[:, 1], -0.03, 0.03)
    return front * (1 - blend) + back * blend


def armhole(p):
    return profile(p[:, 2], [(1.17, 0.19), (1.24, 0.18), (1.268, 0.155), (1.30, 0.128), (1.34, 0.107), (1.40, 0.092)]) - np.abs(p[:, 0])


def top_field(p):
    return np.minimum.reduce([p[:, 2] - HEM, armhole(p), neckline(p), 1.392 - p[:, 2]])


def shorts_field(rig):
    hip = np.array(rig.data.bones["LeftUpLeg"].head_local)
    axis = gear.unit(np.array(rig.data.bones["LeftLeg"].head_local) - hip)

    def field(p):
        q = np.array(p)
        q[:, 0] = np.abs(q[:, 0])
        along = (q - hip) @ axis
        return np.minimum.reduce([WAIST - q[:, 2], 0.122 - along, 0.25 - q[:, 0]])

    return field


# --- parts ---------------------------------------------------------------------

def build_top(base, tree, sections, body, m):
    draped = cloth.drape(base, HEM, (1.24, 1.34), 0.004)
    top = garment(draped, tree, top_field, "Top", m["black"], offset=0.004, smoothing=20)
    cloth.bpy.data.objects.remove(draped)
    side = lambda p: np.where(p[:, 1] < 0.0, 1.0, -1.0)
    inner = lambda p: np.abs(p[:, 0]) - profile(p[:, 2], [(1.20, 0.026), (1.26, 0.03), (1.34, 0.046), (1.39, 0.06)])
    # Measured as an angle round the body, which stays an even line over the curve of the chest.
    outer = lambda p: 0.1 * (np.radians(profile(p[:, 2], [(1.20, 44), (1.25, 52), (1.30, 56), (1.34, 58), (1.39, 62)])) - np.arctan2(np.abs(p[:, 0]), -p[:, 1]))
    back_panel = lambda p: 0.045 - np.abs(np.abs(p[:, 0]) - 0.1)
    above_band = lambda p: p[:, 2] - HEM - 0.03
    parts = [top]
    parts.append(gear.overlay(top, [side, above_band, inner, outer], "TopRed", m["red"], lift=0.0004, thickness=0.0012))
    parts.append(gear.overlay(top, [lambda p: p[:, 1] - 0.03, above_band, back_panel], "TopBack", m["red"], lift=0.0004, thickness=0.0012))
    parts.append(gear.overlay(top, [lambda p: HEM + 0.029 - p[:, 2]], "TopBand", m["rib"], lift=0.0012, thickness=0.0022))
    parts.append(gear.overlay(top, [lambda p: 0.0055 - np.minimum(neckline(p), armhole(p))], "TopEdge", m["black"], lift=0.0012, thickness=0.0018))
    for part in parts:
        cloth.level_hem(part, HEM - 0.001)
    gear.bind_all(parts, body)
    return parts + build_straps(tree, body, m)


def surface(tree, point, direction, lift):
    """Nearest skin hit from outside along `direction`, moved out by `lift`."""
    from mathutils import Vector
    d = Vector(direction).normalized()
    hit, normal, _, _ = tree.ray_cast(Vector(point) + d * 0.4, -d, 0.8)
    return np.array(hit + normal * lift)


def build_straps(tree, body, m):
    """Halter straps from the cups round the back of the neck, with buckles."""
    parts = []
    for s in (1, -1):
        guide = [((0.077, -0.05, 1.37), (0, -1, 0.1)), ((0.071, -0.04, 1.41), (0, -1, 0.6)), ((0.058, -0.01, 1.43), (0.3, -0.3, 1)),
                 ((0.046, 0.025, 1.445), (0.8, 0.5, 0.6)), ((0.024, 0.05, 1.452), (0.3, 1, 0.2)), ((0, 0.05, 1.454), (0, 1, 0.1))]
        path = [surface(tree, (x * s, y, z), (dx * s, dy, dz), 0.005) for (x, y, z), (dx, dy, dz) in guide]
        across = lambda t, s=s: np.array([1.0, 0.25 * s, 0.0]) * (1 - t) + np.array([0.0, 0.0, 1.0]) * t
        parts.append(shapes.strip(f"Strap{s}", path, [0.024, 0.022, 0.02, 0.019, 0.019], across, m["red"], rows=24, columns=3, thickness=0.0032))
        tab = [surface(tree, (x * s, -0.05, z), (0, -1, 0.1), 0.0105) for x, z in ((0.082, 1.338), (0.079, 1.36), (0.077, 1.382))]
        parts.append(shapes.strip(f"StrapTab{s}", tab, [0.018, 0.027, 0.027], (1, 0, 0), m["black"], rows=8, columns=3, thickness=0.0035))
        middle = surface(tree, (0.077 * s, -0.05, 1.386), (0, -1, 0.1), 0.0115)
        frame = [middle + [0.0155 * x, -0.001, 0.011 * z] for x, z in ((1, 1), (0, 1), (-1, 1), (-1, 0), (-1, -1), (0, -1), (1, -1), (1, 0))]
        parts.append(shapes.tube(f"Buckle{s}", frame, 0.0021, m["steel"], ring=6, closed=True))
        parts.append(shapes.tube(f"BucklePin{s}", [middle + [0, -0.002, 0.011], middle + [0, -0.003, -0.012]], 0.0015, m["steel"], ring=6))
        stud = surface(tree, (0.08 * s, -0.05, 1.355), (0, -1, 0.1), 0.0125)
        parts.append(shapes.tube(f"Stud{s}", [stud + [0, 0.001, 0], stud - [0, 0.001, 0], stud - [0, 0.0024, 0]], lambda t: 0.0042 * (1 - 0.6 * t * t), m["steel"], ring=10))
    gear.bind_all(parts, body)
    return parts


def build_shorts(base, tree, sections, body, rig, m):
    field = shorts_field(rig)
    shorts = garment(base, tree, field, "Shorts", m["black"], offset=0.0065, smoothing=24)
    middle = np.mean(sections.ring((0, 0, 0.92), (1, 0, 0), (0, 1, 0), 0, 32, keep=lambda p: np.abs(p[:, 0]) < 0.24)[:, 1])
    outside = lambda p: np.abs(p[:, 0]) - 0.085
    lateral = lambda p: p[:, 1] - middle + 0.012
    parts = [
        shorts,
        gear.overlay(shorts, [outside, *gear.stripe(lateral, 0.03)], "ShortsStripe", m["red"], lift=0.0006, thickness=0.0014),
        gear.overlay(shorts, [lambda p: 0.0075 - field(p), lambda p: 0.95 - p[:, 2]], "ShortsHem", m["black"], lift=0.0008, thickness=0.0014),
        gear.overlay(shorts, [lambda p: -p[:, 1], lambda p: p[:, 2] - 0.885, *gear.stripe(lambda p: p[:, 0] - 0.008, 0.0012)], "ShortsFly", m["rib"], lift=0.0003, thickness=0.0008, bevel=0),
        gear.overlay(shorts, [lambda p: -p[:, 1], lambda p: 0.13 - np.abs(p[:, 0]), lambda p: np.abs(p[:, 0]) - 0.07, *gear.stripe(lambda p: p[:, 2] - 0.965 - 0.9 * (np.abs(p[:, 0]) - 0.1), 0.0012)], "ShortsPocket", m["rib"], lift=0.0003, thickness=0.0008, bevel=0),
        ribbed_waistband(sections, m),
    ]
    gear.bind_all(parts, body)
    return parts + build_buckle(sections, m)


def ribbed_waistband(sections, m):
    keep = lambda p: np.abs(p[:, 0]) < 0.24
    rings = []
    for z, base in ((1.0, 0.002), (1.0, 0.0115), (1.008, 0.0145), (1.022, 0.0125), (1.028, 0.0145), (1.042, 0.0145), (1.053, 0.0115), (1.053, 0.002)):
        rib = 0.0014 if base > 0.01 else 0
        rings.append(sections.ring((0, 0, z), (1, 0, 0), (0, 1, 0), lambda a, b=base, r=rib: b + r * math.sin(a * 80), 320, keep))
    return shapes.loft("Waistband", rings, m["rib"])


def build_buckle(sections, m):
    front = sections.ring((0, 0, 1.027), (1, 0, 0), (0, 1, 0), 0.0165, 64, keep=lambda p: np.abs(p[:, 0]) < 0.24)[:, 1].min()
    at = np.array([0, front - 0.001, 1.027])
    outline = [at + [0.021 * x, 0, 0.0145 * z] for x, z in ((1, 0.7), (0.7, 1), (-0.7, 1), (-1, 0.7), (-1, -0.7), (-0.7, -1), (0.7, -1), (1, -0.7))]
    parts = [shapes.tube("BeltBuckle", outline, 0.0028, m["steel"], ring=6, closed=True),
             shapes.tube("BeltBar", [at + [0, -0.001, 0.014], at + [0, -0.001, -0.014]], 0.002, m["steel"], ring=6)]
    gear.bind_rigid_all(parts, "Hips")
    return parts


def build_arms(base, tree, sections, body, rig, m):
    parts, covers = [], []
    for side, _ in gear.SIDES:
        arm = gear.Forearm(rig, side)
        field = gear.glove_field(rig, arm, 0.9, 0.95, 0.75)
        covers.append(field)
        glove = garment(base, tree, field, f"Glove{side}", m["black"], offset=0.0028, thickness=0.0022, smoothing=1, bevel=0.0008)
        wrap = gear.sleeve(sections, arm, f"Wrap{side}", 0.74, 0.97, 0.006, m["wrap"], rows=8, lip=0.0012)
        strap = gear.sleeve(sections, arm, f"WristStrap{side}", 0.84, 0.945, 0.0095, m["red"], rows=6, lip=0.0008)
        pad = gear.overlay(glove, knuckles(rig, side), f"Knuckles{side}", m["black"], lift=0.001, thickness=0.0045, bevel=0.0015)
        band = gear.overlay(glove, gear.stripe(lambda p, a=arm: a.along(p) - a.length * 1.2, 0.011), f"HandStrap{side}", m["red"], lift=0.0008, thickness=0.0016)
        objects = [glove, wrap, strap, pad, band]
        gear.bind_all(objects, body)
        parts += objects
    return parts, covers


def knuckles(rig, side):
    """Padding over the back of the hand, just behind the finger roots."""
    bones = rig.data.bones
    first, last = (np.array(bones[f"{side}Hand{f}1"].head_local) for f in ("Index", "Pinky"))
    wrist = np.array(bones[f"{side}Hand"].head_local)
    ahead = gear.unit((first + last) / 2 - wrist)
    across = gear.unit(first - last)
    back = np.cross(ahead, across)
    # The back of the hand points up and outward in the rest pose.
    sign = 1 if side == "Left" else -1
    back = back if back @ np.array([sign, 0, 1.0]) > 0 else -back
    centre = (first + last) / 2
    width = np.linalg.norm(first - last) / 2 + 0.008
    return [lambda p: (p - centre) @ back - 0.001, lambda p: 0.012 - np.abs((p - centre) @ ahead + 0.004), lambda p: width - np.abs((p - centre) @ across)]


def build_boots(sections, body, rig, m):
    parts = []
    for side, sign in gear.SIDES:
        foot = gear.Foot(rig, sections, side, sign)
        rings = gear.boot_rings(sections, foot, 0.326, 0.0105, count=48, slouch=0.0014, toe_room=0.018)
        shoe = gear.boot(rings, f"Boot{side}", m["black"], lining=0.03)
        ahead = lambda p, f=foot: (p - f.ankle) @ f.forward
        front_line = lambda p, f=foot: np.abs((p - f.ankle) @ f.right - front_offset(f, p))
        placket = lambda p, a=ahead: np.where(p[:, 2] > 0.1, 1.0, 0.115 - a(p))
        facing = lambda p, a=ahead, f=foot: a(p) - shin_line(f, p)
        objects = [
            shoe,
            gear.sole(shoe, f"BootSole{side}", 0.021, 0.004, m["sole"]),
            gear.overlay(shoe, [lambda p: p[:, 2] - 0.292, lambda p: 0.3265 - p[:, 2]], f"BootCuff{side}", m["red"], lift=0.0022, thickness=0.0034, bevel=0.0012),
            gear.overlay(shoe, [placket, facing, lambda p: p[:, 2] - 0.018, lambda p: 0.296 - p[:, 2], lambda p, l=front_line: l(p) - 0.0125, lambda p, l=front_line: 0.0275 - l(p)], f"BootFacing{side}", m["red"], lift=0.0008, thickness=0.002),
            gear.overlay(shoe, [lambda p, a=ahead: -0.012 - a(p), lambda p: 0.085 - p[:, 2], lambda p: p[:, 2] - 0.018], f"BootHeel{side}", m["red"], lift=0.0008, thickness=0.0018),
            gear.overlay(shoe, [lambda p: p[:, 2] - 0.018, *gear.stripe(lambda p, a=ahead, f=foot: a(p) - f.toe_reach + 0.055, 0.0018)], f"BootToeSeam{side}", m["rib"], lift=0.0004, thickness=0.0012, bevel=0),
        ]
        objects += build_laces(rings, side, m)
        gear.bind_all(objects, body)
        parts += objects
    return parts


def shin_line(foot, p):
    """Middle of the shin, so only the front half counts as lacing."""
    leg = foot.knee - foot.ankle
    t = np.clip((p[:, 2] - foot.ankle[2]) / leg[2], 0, 1)
    return t * (leg @ foot.forward) + 0.005


def front_offset(foot, p):
    leg = foot.knee - foot.ankle
    t = np.clip((p[:, 2] - foot.ankle[2]) / leg[2], 0, 1)
    return t * (leg @ foot.right)


def build_laces(rings, side, m):
    """Criss-cross lacing with a bow, following the front of the boot."""
    count = rings.shape[1]
    front = count * 3 // 4
    step = 3
    rows = list(range(2, 18, 2))
    outward = lambda i, j: gear.unit(rings[i][j % count] - rings[i].mean(axis=0))
    eye = lambda i, k: rings[i][(front + k) % count] + outward(i, front + k) * 0.0048
    parts = []
    for a, b in zip(rows, rows[1:]):
        for s in (1, -1):
            middle = (rings[a][front] + rings[b][front]) / 2 + (outward(a, front) + outward(b, front)) * (0.0032 + 0.0008 * s)
            parts.append(shapes.tube(f"Lace{side}{a}{s}", [eye(a, step * s), middle, eye(b, -step * s)], 0.0021, m["lace"], count=9, ring=6))
    parts += [shapes.tube(f"LaceBar{side}{i}", [eye(i, -step), rings[i][front] + outward(i, front) * 0.0048, eye(i, step)], 0.0021, m["lace"], count=7, ring=6) for i in rows[-1:]]
    top = rings[1][front] + outward(1, front) * 0.008
    right = gear.unit(rings[1][front + step] - rings[1][front - step])
    ahead = outward(1, front)
    for s in (1, -1):
        loop = [top, top + right * s * 0.022 + ahead * 0.006 + [0, 0, 0.012], top + right * s * 0.038 + ahead * 0.008 + [0, 0, -0.004], top + right * s * 0.02 + ahead * 0.006 + [0, 0, -0.01], top]
        end = [top, top + right * s * 0.014 + ahead * 0.008 + [0, 0, -0.022], top + right * s * 0.02 + ahead * 0.006 + [0, 0, -0.058]]
        parts.append(shapes.tube(f"LaceLoop{side}{s}", loop, 0.0019, m["lace"], count=16, ring=6))
        parts.append(shapes.tube(f"LaceEnd{side}{s}", end, 0.0019, m["lace"], count=9, ring=6))
    return parts


def build_headwear(skull, tie, m):
    tie_point = np.array(tie)
    up = np.array(skull.direction(*HAIR["tie"]))
    side = np.array([1.0, 0, 0])
    other = np.cross(up, side)
    ring = [tie_point + up * 0.012 + (side * math.cos(a) + other * math.sin(a)) * 0.029 for a in np.linspace(0, 2 * math.pi, 24, endpoint=False)]
    parts = [shapes.tube("HairBandRing", ring, 0.0085, m["band"], ring=8, closed=True)]
    for s in (1, -1):
        at = np.array([skull.lobe.x * s * 0.97, skull.lobe.y, skull.lobe.z + 0.003])
        hoop = [at + [0.002 * s, 0.0105 * math.sin(a), -0.0105 + 0.0105 * math.cos(a)] for a in np.linspace(0, 2 * math.pi, 28, endpoint=False)]
        parts.append(shapes.tube(f"Hoop{s}", hoop, 0.0013, m["gold"], ring=7, closed=True))
    gear.bind_rigid_all(parts, "Head")
    return parts


def main():
    human.reset_scene()
    body, rig, head = human.create_human(NAME, BODY)
    m = palette()
    sections, skull = Sections(body), Skull(body, rig)
    base, tree = cloth.subdivided(body), cloth.bvh_of(body)

    parts = build_top(base, tree, sections, body, m)
    parts += build_shorts(base, tree, sections, body, rig, m)
    arms, glove_fields = build_arms(base, tree, sections, body, rig, m)
    parts += arms + build_boots(sections, body, rig, m)
    hair_parts, curve, tie = hair.build_hair(skull, HAIR, m["hair"])
    rigging.add_chain(rig, hair.TAIL_BONES, rigging.even_points(curve, 4), "Head")
    parts += build_headwear(skull, tie, m)

    covered = [top_field, shorts_field(rig), *glove_fields, lambda p: 0.322 - p[:, 2]]
    faces = face.finish_head(body, NAME, head, covered, skull)
    cloth.bpy.data.objects.remove(base)
    export.finish(NAME, rig, body, parts, hair_parts, faces)


if __name__ == "__main__":
    main()
