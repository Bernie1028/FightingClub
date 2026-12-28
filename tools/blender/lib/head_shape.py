"""Reshapes the CC0 sample head to one character's face.

The MakeHuman head has already been fitted to the design sheet, so it serves as a measuring dummy:
heights and widths come from the sheet, depths from the dummy, and one smooth warp carries skin,
lids, lashes and eyes there together.
"""
import os

import numpy as np
from mathutils import Vector

from .cloth import positions
from .face_refs import height, sideways

ASSET = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "assets", "cc0_head.npz")
PARTS = ("skin", "line", "lash", "white", "iris")
# Above this elevation, seen from the middle of the skull, the sample takes the shape of the dummy.
SKULL_FROM = 25
LANDMARK_ROOM = 0.008
EAR_GAP = 0.002
# Underside of the jaw: level for this far behind the chin, then climbing at this slope.
CHIN_LENGTH = 0.012
JAW_RISE = 0.3
# Lets landmarks miss by a fraction of a millimetre for a smoother surface.
STIFFNESS = 0.0003
# Rounds the bend off at the landmarks, in metres, so none of them shows as a crease.
ROUNDING = 0.015
# The edge of the mask lies on the dummy, a hair above it.
EDGE_LIFT = 0.0006


def load():
    with np.load(ASSET) as data:
        return {part: {k: data[f"{part}_{k}"].astype(np.float64 if k != "faces" else np.int64) for k in ("co", "faces", "uv")} for part in PARTS}


def boundary_loops(faces):
    """Vertex sets of every open edge loop."""
    counts = {}
    for face in faces:
        for a, b in zip(face, np.roll(face, -1)):
            key = (min(a, b), max(a, b))
            counts[key] = counts.get(key, 0) + 1
    near = {}
    for (a, b), n in counts.items():
        if n == 1:
            near.setdefault(a, set()).add(b)
            near.setdefault(b, set()).add(a)
    loops, seen = [], set()
    for start in near:
        if start in seen:
            continue
        stack, loop = [start], []
        while stack:
            v = stack.pop()
            if v not in seen:
                seen.add(v)
                loop.append(v)
                stack += near[v]
        loops.append(np.array(loop))
    return loops


def _warp(source, target):
    """Affine map plus the smoothest bend through all points (multiquadric)."""
    n = len(source)
    kernel = lambda a, b: np.sqrt(((a[:, None] - b[None]) ** 2).sum(axis=2) + ROUNDING ** 2)
    flat = np.hstack([np.ones((n, 1)), source])
    system = np.block([[kernel(source, source) - np.eye(n) * STIFFNESS, flat], [flat.T, np.zeros((4, 4))]])
    solution = np.linalg.solve(system, np.vstack([target, np.zeros((4, 3))]))
    return lambda p: kernel(p, source) @ solution[:n] + np.hstack([np.ones((len(p), 1)), p]) @ solution[n:]


def _sample_landmarks(skin, loops):
    """Landmarks of the untouched sample head, left side of the character."""
    co = skin["co"]
    middle = co[(np.abs(co[:, 0]) < 0.001) & (co[:, 1] < -0.06)]
    on_middle = lambda z: middle[np.argmin(np.abs(middle[:, 2] - z))]
    nearest = lambda p: co[np.argmin(np.linalg.norm(co - p, axis=1))]
    eye = co[next(l for l in loops if len(l) == 24 and co[l][:, 0].min() > 0)]
    lips = co[next(l for l in loops if np.ptp(co[l][:, 2]) < 0.003)]
    return {
        "eye_inner": eye[eye[:, 0].argmin()], "eye_outer": eye[eye[:, 0].argmax()],
        "eye_top": eye[eye[:, 2].argmax()], "eye_bottom": eye[eye[:, 2].argmin()],
        "nose_tip": on_middle(1.4457), "nose_base": on_middle(1.4363), "nose_wing": nearest([0.008, -0.095, 1.441]),
        "bridge": on_middle(1.4751), "forehead": on_middle(1.5441),
        "mouth_corner": lips[lips[:, 0].argmax()], "mouth_line": on_middle(1.4210), "mouth_top": on_middle(1.4265), "mouth_bottom": on_middle(1.4154),
        "chin_front": on_middle(1.4013), "chin": on_middle(1.3908),
    }


def _targets(ref, dummy, marks):
    """The same landmarks on the character: sheet for width and height, dummy for depth."""
    eye, nose, mouth = ref["eye"], ref["nose"], ref["mouth"]
    drawn = {
        "eye_inner": eye["inner"], "eye_outer": eye["outer"], "eye_top": eye["top"], "eye_bottom": eye["bottom"],
        "nose_tip": nose["tip"], "nose_base": nose["base"], "nose_wing": nose["wing"],
        "mouth_corner": mouth["corner"], "mouth_line": mouth["line"], "mouth_top": mouth["top"], "mouth_bottom": mouth["bottom"], "chin": ref["chin"],
    }
    result = {}
    for name in ("bridge", "forehead", "chin_front", *drawn):
        point = dummy[marks[name]].copy()
        if name in drawn:
            point[[0, 2]] = sideways(ref, drawn[name][0]), height(ref, drawn[name][1])
        result[name] = point
    return result


def _main_island(faces, uv):
    """Marks the faces of the largest piece of the texture layout; the ears are pieces of their own."""
    corners = np.concatenate([faces.reshape(-1, 1), np.round(uv.reshape(-1, 2) * 8192)], axis=1)
    label = np.unique(corners, axis=0, return_inverse=True)[1].reshape(faces.shape)
    while True:
        lowest = np.full(label.max() + 1, label.max() + 1)
        np.minimum.at(lowest, label.ravel(), np.repeat(label.min(axis=1), faces.shape[1]))
        spread = lowest[label]
        if (spread == label).all():
            break
        label = spread
    islands, sizes = np.unique(label[:, 0], return_counts=True)
    return label[:, 0] == islands[sizes.argmax()]


def _without_ears(skin):
    """The dummy keeps its own ears, which already match the sheet; they stick out through this hole."""
    keep = _main_island(skin["faces"], skin["uv"])
    faces = skin["faces"][keep]
    used, compact = np.unique(faces, return_inverse=True)
    print("HEAD ear faces left out:", int((~keep).sum()))
    return {"co": skin["co"][used], "faces": compact.reshape(faces.shape), "uv": skin["uv"][keep]}


def _outline(co, z):
    """Widest point of the head at one height as seen from the front."""
    row = co[(np.abs(co[:, 2] - z) < 0.007) & (co[:, 0] > 0)]
    return row[row[:, 0].argmax()]


def _jaw_pairs(ref, sample, source, target):
    """Matches the sample's jaw line with the drawn one at equal shares of the way from chin to eye."""
    pairs = []
    low, high = source["chin"][2], source["eye_bottom"][2]
    goal_low, goal_high = target["chin"][2], target["eye_bottom"][2]
    for x, y in [*ref["jaw"], ref["chin_side"]]:
        z = height(ref, y)
        mine = _outline(sample, low + (high - low) * (z - goal_low) / (goal_high - goal_low))
        pairs.append((mine, np.array([sideways(ref, x), target["chin"][1] + mine[1] - source["chin"][1], z])))
    return pairs


def _close_lips(skin, loops):
    """Joins the two edges of the mouth slit, which the game never opens."""
    lips = next(l for l in loops if np.ptp(skin["co"][l][:, 2]) < 0.003)
    order = lips[np.argsort(skin["co"][lips][:, 0])]
    swap = np.arange(len(skin["co"]))
    co = skin["co"].copy()
    for a, b in zip(order[1:-1:2], order[2:-1:2]):
        co[a] = (co[a] + co[b]) / 2
        swap[b] = a
    faces = swap[skin["faces"]]
    whole = np.array([len(set(f)) == 3 for f in faces])
    return {"co": co, "faces": faces[whole], "uv": skin["uv"][whole]}


def _eye_pairs(ref, rim, dummy, marks):
    """Every point of the eye opening on the drawn lids, which arch from corner to corner."""
    eye = ref["eye"]
    at = {k: np.array([sideways(ref, x), height(ref, y)]) for k, (x, y) in eye.items()}
    depth = {k: dummy[marks[f"eye_{k}"]][1] for k in eye}
    inner, outer = rim[rim[:, 0].argmin()], rim[rim[:, 0].argmax()]
    targets = []
    for p in rim:
        share = (p[0] - inner[0]) / (outer[0] - inner[0])
        upper = p[2] > inner[2] + (outer[2] - inner[2]) * share
        apex = at["top"] if upper else at["bottom"]
        x = at["inner"][0] + share * (at["outer"][0] - at["inner"][0])
        corner = at["inner"] if x < apex[0] else at["outer"]
        rise = np.sin(np.pi / 2 * min(1.0, (x - corner[0]) / (apex[0] - corner[0]))) ** 0.85
        middle = (depth["top"] + depth["bottom"]) / 2
        y = np.interp(share, [0, 0.5, 1], [depth["inner"], middle, depth["outer"]])
        targets.append([x, y, corner[1] + (apex[1] - corner[1]) * rise])
    return list(zip(rim, np.array(targets)))


def _before_ear(points, ears):
    """Keeps the edge of the face in front of the dummy's ears."""
    result = []
    for p in points:
        side = ears[(ears[:, 0] * p[0] > 0) & (np.abs(ears[:, 2] - p[2]) < 0.008)]
        y = min(p[1], side[:, 1].min() - EAR_GAP) if len(side) else p[1]
        result.append(np.array([p[0], y, p[2]]))
    return result


def _on_skull(co, edge, ears, landmarks, source, target, rough, skull):
    """Pairs that lay scalp, forehead and every open edge on the dummy, so hair, ears and neck fit."""
    shift = np.array([0, skull.centre.y - target["forehead"][1], skull.centre.z - target["eye_top"][2]])
    middle = np.array([0, source["forehead"][1], source["eye_top"][2]]) + shift
    away = co - middle
    elevation = np.degrees(np.arctan2(away[:, 2], np.hypot(away[:, 0], away[:, 1])))
    # Two targets for one spot would fold the surface.
    free = np.linalg.norm(co[:, None] - landmarks[None], axis=2).min(axis=1) > LANDMARK_ROOM
    scalp = (elevation > SKULL_FROM) & free
    edge = np.array([i for i in edge if free[i] and not scalp[i]])
    on_scalp = [np.array(skull.surface(Vector(d), EDGE_LIFT)) for d in away[scalp]]
    on_edge = []
    for p in _before_ear(rough(co[edge]), ears):
        hit, normal, _, _ = skull.tree.find_nearest(Vector(p))
        on_edge.append(np.array(hit) + np.array(normal) * EDGE_LIFT)
    return np.vstack([co[scalp], co[edge]]), np.vstack([on_scalp, on_edge])


def _taper_jaw(ref, co, target):
    """Lifts the underside of the jaw to the drawn line, which rises from the chin to the ears."""
    line = sorted((sideways(ref, x), height(ref, y)) for x, y in [ref["chin"], ref["chin_side"], *ref["jaw"]])
    behind = np.maximum(0, co[:, 1] - target["chin"][1] - CHIN_LENGTH)
    lowest = np.interp(np.abs(co[:, 0]), *zip(*line))
    lowest = np.maximum(lowest, line[0][1] + JAW_RISE * behind)
    lifted = co.copy()
    lifted[:, 2] = np.where(co[:, 2] < line[-1][1], np.maximum(co[:, 2], lowest), co[:, 2])
    return lifted


def mirrored(points):
    points = np.asarray(points, dtype=float)
    return np.vstack([points, points * [-1, 1, 1]])


def fit(ref, body, marks, skull):
    """Returns the sample's parts with their vertices moved onto the character."""
    parts = load()
    skin = parts["skin"] = _without_ears(parts["skin"])
    loops = boundary_loops(skin["faces"])
    dummy = positions(body.data)
    source = _sample_landmarks(skin, loops)
    target = _targets(ref, dummy, marks)
    # The forehead only places the skull; its points are pinned one by one below.
    names = [n for n in source if n != "forehead" and not n.startswith("eye_")]
    pairs = [(source[n], target[n]) for n in names] + _jaw_pairs(ref, skin["co"], source, target)
    opening = skin["co"][next(l for l in loops if len(l) == 24 and skin["co"][l][:, 0].min() > 0)]
    pairs += _eye_pairs(ref, opening, dummy, marks)
    group = body.vertex_groups["ears"].index
    ears = dummy[[any(g.group == group and g.weight > 0.5 for g in v.groups) for v in body.data.vertices]]
    a, b = mirrored([p for p, _ in pairs]), mirrored([q for _, q in pairs])
    rough = _warp(a, b)
    outer = np.concatenate([l for l in loops if np.abs(skin["co"][l][:, 0]).max() > 0.075])
    on_sample, on_dummy = _on_skull(skin["co"], outer, ears, a, source, target, rough, skull)
    warp = _warp(np.vstack([a, on_sample]), np.vstack([b, on_dummy]))
    parts["skin"] = _close_lips(skin, loops)
    for part in parts.values():
        # Both ways round and averaged: the sample is not exactly symmetric.
        flip = np.array([-1, 1, 1])
        part["co"] = (warp(part["co"]) + warp(part["co"] * flip) * flip) / 2
    skin = parts["skin"]
    skin["co"] = _taper_jaw(ref, skin["co"], target)
    print("HEAD pins", len(a), "landmarks,", len(on_sample), "on the skull")
    miss = np.linalg.norm(warp(a) - b, axis=1) * 1000
    print("HEAD landmarks miss by %.2f mm on average, %.2f mm at most" % (miss.mean(), miss.max()))
    return parts
