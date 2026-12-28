"""Chooses MPFB face morphs so that measured landmarks meet the design sheet."""
import math
import os
from collections import namedtuple

import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

from .cloth import positions, set_positions
from .face_refs import FACES, height, sideways
from .human import mpfb

MORPH_FOLDERS = ("head", "forehead", "cheek", "chin", "eyes", "nose", "mouth", "ears")
# Morphs that age the face or change features no landmark controls.
SKIPPED = ("age", "bag", "double", "cleft", "septum", "dimples", "laugh", "philtrum", "asym", "jaw-drop", "cheek-inner", "cheek-trans", "cheek-volume")
MAX_WEIGHT = 1.1
# Price of using a morph at full strength, against squared metres of error.
RIDGE = 6.0e-6
LIP_WEIGHT, LIP_OVERLAP = 3.0, 0.0004
# The sheet's height includes the hair, so the skull ends a little lower.
HAIR_DEPTH = 0.021
# Only the chin itself, not the jaw behind it.
CHIN_DEPTH = 0.028
BALL_GROWTH = 0.2
Term = namedtuple("Term", "vertex axis target weight group")
Fit = namedtuple("Fit", "marks inner factor floor")
# Depth behind the chin up to which the jaw is slimmed, and the length of the transition.
JAW_REACH, JAW_FADE = 0.088, 0.03


def _morph_names():
    base = os.path.join(mpfb("locationservice", "LocationService").get_mpfb_data(""), "targets")
    names = []
    for folder in MORPH_FOLDERS:
        for file in sorted(os.listdir(os.path.join(base, folder))):
            name = file.split(".")[0]
            # Unpaired in/out morphs push the feature to one side of the face.
            lopsided = not name.startswith("l-") and name.endswith(("trans-in", "trans-out", "angle-in", "angle-out"))
            if file.endswith(".target.gz") and not name.startswith("r-") and not lopsided and not any(s in name for s in SKIPPED):
                names.append(name)
    return names


def _morph_deltas(body):
    """Vertex offsets of every face morph at full strength; left and right are joined."""
    service = mpfb("targetservice", "TargetService")
    base = positions(body.data)
    deltas = {}
    for name in _morph_names():
        sides = [name, "r-" + name[2:]] if name.startswith("l-") else [name]
        total = np.zeros_like(base)
        for side in sides:
            service.load_target(body, service.target_full_path(side), weight=1.0)
            key = body.data.shape_keys.key_blocks[-1]
            co = np.empty(len(base) * 3)
            key.data.foreach_get("co", co)
            total += co.reshape(-1, 3) - base
        deltas[name] = total
    body.shape_key_clear()
    set_positions(body.data, base)
    return base, deltas


def _group(body, name):
    index = body.vertex_groups[name].index
    return np.array([v.index for v in body.data.vertices if any(g.group == index and g.weight > 0.5 for g in v.groups)])


def _polygons(body, indices):
    wanted = set(indices.tolist())
    return [tuple(p.vertices) for p in body.data.polygons if all(i in wanted for i in p.vertices)]


def eye_opening(co, skin_faces, ball_centre, ball_radius, side=1, step=0.0005):
    """Points of the visible eyeball seen from the front, as (x, z) columns -> (low, high)."""
    tree = BVHTree.FromPolygons([tuple(p) for p in co], skin_faces)
    columns = {}
    for x in np.arange(-ball_radius, ball_radius, step):
        for z in np.arange(-ball_radius, ball_radius, step):
            d2 = ball_radius ** 2 - x * x - z * z
            if d2 <= 0:
                continue
            ball_y = ball_centre[1] - math.sqrt(d2)
            px, pz = ball_centre[0] + x, ball_centre[2] + z
            hit = tree.ray_cast(Vector((px, -2, pz)), Vector((0, 1, 0)), 4)[0]
            if hit is None or hit.y > ball_y:
                low, high = columns.get(px, (pz, pz))
                columns[px] = (min(low, pz), max(high, pz))
    return columns


def _ball(co, indices):
    """Eyeball centre and radius: MakeHuman's, enlarged behind the same front to fill wide lids."""
    points = co[indices]
    centre = (points.min(axis=0) + points.max(axis=0)) / 2
    radius = np.ptp(points[:, 0]) / 2
    return centre + [0, radius * BALL_GROWTH, 0], radius * (1 + BALL_GROWTH)


def eyeball(body):
    return _ball(positions(body.data), _group(body, "helper-l-eye"))


def _pick(co, pool, point):
    return pool[np.argmin(np.linalg.norm(co[pool] - np.asarray(point), axis=1))]


def _find_landmarks(body, co):
    """Vertex per landmark. MakeHuman's vertex order is fixed, so these stay valid while morphing."""
    skin = _group(body, "body")
    face = skin[co[skin][:, 1] < 0.0]
    lips = _group(body, "lips")
    centre, radius = _ball(co, _group(body, "helper-l-eye"))
    columns = eye_opening(co, _polygons(body, skin), centre, radius)
    xs = sorted(columns)
    on_ball = lambda x, z: (x, centre[1] - math.sqrt(max(0, radius ** 2 - (x - centre[0]) ** 2 - (z - centre[2]) ** 2)), z)
    middle = xs[len(xs) // 2]
    found = {
        "eye_inner": _pick(co, face, on_ball(xs[0], sum(columns[xs[0]]) / 2)),
        "eye_outer": _pick(co, face, on_ball(xs[-1], sum(columns[xs[-1]]) / 2)),
        "eye_top": _pick(co, face, on_ball(middle, columns[middle][1])),
        "eye_bottom": _pick(co, face, on_ball(middle, columns[middle][0])),
    }
    mid = face[np.abs(co[face][:, 0]) < 0.002]
    lip_mid = lips[np.abs(co[lips][:, 0]) < 0.002]
    front_lips = lip_mid[co[lip_mid][:, 1] < co[lip_mid][:, 1].min() + 0.012]
    order = front_lips[np.argsort(co[front_lips][:, 2])]
    found["mouth_bottom"], found["mouth_top"] = order[0], order[-1]
    found["mouth_corner"] = lips[np.argmax(co[lips][:, 0])]
    lip_z = (co[order[0]][2] + co[order[-1]][2]) / 2
    found["mouth_line"] = order[np.argmin(np.abs(co[order][:, 2] - lip_z) + 0.3 * (co[order][:, 1] - co[order][:, 1].min()))]
    near = lambda pool, low, high: pool[(co[pool][:, 2] > lip_z + low) & (co[pool][:, 2] < lip_z + high)]
    nose = near(mid, 0.01, 0.07)
    tip = nose[np.argmin(co[nose][:, 1])]
    found["nose_tip"] = tip
    under = nose[(co[nose][:, 2] < co[tip][2]) & (co[nose][:, 2] > lip_z + 0.012)]
    found["nose_base"] = under[np.argmin(np.abs(co[under][:, 1] - co[tip][1] - 0.012))]
    wing = face[(np.abs(co[face][:, 2] - co[tip][2]) < 0.008) & (co[face][:, 0] > 0.009) & (co[face][:, 0] < 0.026) & (co[face][:, 1] < co[tip][1] + 0.028)]
    normal = np.array([body.data.vertices[i].normal for i in wing])
    found["nose_wing"] = wing[np.argmax(normal[:, 0])]
    found.update(_profile_landmarks(co, mid, found, lip_z))
    ear = _group(body, "ears")
    ear = ear[co[ear][:, 0] > 0]
    found["ear_top"], found["ear_lobe"] = ear[np.argmax(co[ear][:, 2])], ear[np.argmin(co[ear][:, 2])]
    return found


def _profile_landmarks(co, mid, found, lip_z):
    """Bridge, forehead and chin, all on the middle line of the face."""
    result = {}
    brow_z = co[found["eye_top"]][2]
    bridge = mid[np.abs(co[mid][:, 2] - co[found["eye_inner"]][2]) < 0.012]
    result["bridge"] = bridge[np.argmax(co[bridge][:, 1])]
    forehead = mid[np.abs(co[mid][:, 2] - brow_z - 0.035) < 0.01]
    result["forehead"] = forehead[np.argmin(co[forehead][:, 1])]
    lip_bottom = co[found["mouth_bottom"]][2] - lip_z
    below = mid[(co[mid][:, 2] > lip_z - 0.06) & (co[mid][:, 2] < lip_z + lip_bottom - 0.009)]
    front = below[np.argmin(co[below][:, 1])]
    result["chin_front"] = front
    lower = below[co[below][:, 1] < co[front][1] + 0.02]
    result["chin"] = lower[np.argmin(co[lower][:, 2])]
    return result


def _jaw_vertices(co, skin, heights, depth=0.06):
    """Vertices on the front outline of the lower face at the given heights."""
    pool = skin[(co[skin][:, 0] > 0) & (co[skin][:, 1] < 0.0)]
    result = []
    for z in heights:
        row = pool[np.abs(co[pool][:, 2] - z) < 0.005]
        # In front of the ear and off the neck.
        row = row[co[row][:, 1] < co[row][:, 1].min() + depth]
        result.append(row[np.argmax(co[row][:, 0])])
    return result


def _terms(ref, marks, jaw):
    """Everything the morphs should achieve: axis 0 sideways, 1 depth, 2 height."""
    terms = []
    def front(mark, point, wx, wz):
        if wx:
            terms.append(Term(marks[mark], 0, sideways(ref, point[0]), wx, None))
        if wz:
            terms.append(Term(marks[mark], 2, height(ref, point[1]), wz, None))
    eye, nose, mouth = ref["eye"], ref["nose"], ref["mouth"]
    front("eye_outer", eye["outer"], 3, 3)
    front("eye_inner", eye["inner"], 3, 3)
    front("eye_top", eye["top"], 0, 3.5)
    front("eye_bottom", eye["bottom"], 0, 3)
    front("nose_tip", nose["tip"], 0, 1.5)
    front("nose_base", nose["base"], 0, 2)
    front("nose_wing", nose["wing"], 2.0, 0)
    front("mouth_corner", mouth["corner"], 2.5, 3)
    front("mouth_line", mouth["line"], 0, 2.5)
    front("mouth_top", mouth["top"], 0, 2)
    front("mouth_bottom", mouth["bottom"], 0, 2)
    front("chin", ref["chin"], 0, 3)
    for vertex, (x, _) in zip(jaw, ref["jaw"]):
        terms.append(Term(vertex, 0, sideways(ref, x), 2.5, None))
    # Only the shape of the profile matters, not where it sits: the group's mean is free.
    for name, mark in (("forehead", "forehead"), ("bridge", "bridge"), ("tip", "nose_tip"), ("upper_lip", "mouth_top"), ("lower_lip", "mouth_bottom"), ("chin", "chin_front")):
        terms.append(Term(marks[mark], 1, -ref["profile"][name][0] * ref["scale"], 1.6, "profile"))
    for part, (x, y) in ref["ear"].items():
        terms.append(Term(marks[f"ear_{part}"], 1, -x * ref["scale"], 0.8, "profile"))
        terms.append(Term(marks[f"ear_{part}"], 2, height(ref, y - ref["side_drop"]), 0.8, None))
    return terms


def _slim_jaw(ref, co, skin, marks):
    """Brings the jaw's outline, as seen from the front, to the drawn one.

    Morphs steer the cheeks, but the corner of the jaw behind them is what shows from the front.
    Only the rim moves: mouth, nose and everything behind the ears stay where they are.
    """
    chin = co[marks["chin"]]
    front = co[marks["chin_front"]][1]
    drawn = sorted((height(ref, y), sideways(ref, x)) for x, y in [*ref["jaw"], ref["chin_side"]])
    head = skin[(co[skin][:, 0] > 0) & (co[skin][:, 1] < front + JAW_REACH) & (co[skin][:, 2] > chin[2] - 0.01)]
    levels, factors, widths = [], [], []
    for z, goal in drawn:
        width = co[head[np.abs(co[head][:, 2] - z) < 0.005]][:, 0].max()
        levels.append(z)
        widths.append(width)
        factors.append(min(1.0, goal / width))
    print("FACE jaw rim", [round(f, 2) for f in factors])
    # Untouched again under the chin and at the cheekbones.
    levels = [chin[2] - JAW_FADE, *levels, height(ref, ref["eye"]["bottom"][1])]
    scale = np.interp(co[:, 2], levels, [1.0, *factors, 1.0])
    width = np.interp(co[:, 2], levels, [widths[0], *widths, widths[-1]])
    ease = lambda v: np.clip(v, 0, 1) ** 2 * (3 - 2 * np.clip(v, 0, 1))
    rim = ease((np.abs(co[:, 0]) / width - 0.35) / 0.65)
    depth = 1 - ease((co[:, 1] - front - JAW_REACH) / JAW_FADE)
    result = co.copy()
    result[:, 0] *= 1 + (scale - 1) * rim * depth
    return result


def _skull_terms(metres, skin, crown):
    """Keeps the hair-covered part of the skull round while the face is being changed."""
    top = metres[skin][:, 2].max()
    terms = [Term(skin[np.argmax(metres[skin][:, 2])], 2, crown, 2.5, None)]
    pool = skin[(metres[skin][:, 0] > 0) & (metres[skin][:, 2] > top - 0.13)]
    for drop in (0.02, 0.045, 0.07, 0.1):
        row = pool[np.abs(metres[pool][:, 2] - top + drop) < 0.007]
        widest, rear = row[np.argmax(metres[row][:, 0])], row[np.argmax(metres[row][:, 1])]
        terms.append(Term(widest, 0, metres[widest][0], 2.5, None))
        terms.append(Term(rear, 1, metres[rear][1], 0.5, None))
    return terms


def _lip_contacts(body, metres):
    """Vertex pairs (upper lip, lower lip) that touch while the mouth is closed."""
    lips = _group(body, "lips")
    normal = np.array([body.data.vertices[i].normal for i in lips])
    front = metres[lips][:, 1] < metres[lips][:, 1].min() + 0.022
    upper, lower = lips[(normal[:, 2] < -0.4) & front], lips[(normal[:, 2] > 0.4) & front]
    pairs = []
    for a in upper:
        gap = np.linalg.norm(metres[lower] - metres[a], axis=1)
        if gap.min() < 0.003:
            pairs.append((a, lower[np.argmin(gap)]))
    return pairs


def _solve(matrix, goal, ridge, steps=4000):
    """Least squares with every weight kept between 0 and MAX_WEIGHT."""
    normal = matrix.T @ matrix + np.eye(matrix.shape[1]) * ridge
    right = matrix.T @ goal
    rate = 1.0 / np.linalg.eigvalsh(normal)[-1]
    w = np.zeros(matrix.shape[1])
    momentum = w.copy()
    for i in range(steps):
        fresh = np.clip(momentum - rate * (normal @ momentum - right), 0, MAX_WEIGHT)
        momentum = fresh + (i / (i + 3)) * (fresh - w)
        w = fresh
    return w


def _opening_error(ref, co, skin_faces, ball):
    """How far the visible eye is from the painted one: {(mark, axis): metres to add}."""
    centre, radius = _ball(co, ball)
    columns = eye_opening(co, skin_faces, centre, radius)
    xs = np.array(sorted(columns))
    low, high = np.array([columns[x][0] for x in xs]), np.array([columns[x][1] for x in xs])
    eye = ref["eye"]
    inner, outer = sideways(ref, eye["inner"][0]), sideways(ref, eye["outer"][0])
    return {
        ("eye_inner", 0): inner - xs[0], ("eye_outer", 0): outer - xs[-1],
        ("eye_top", 2): height(ref, eye["top"][1]) - high.max(), ("eye_bottom", 2): height(ref, eye["bottom"][1]) - low.min(),
        ("eye_inner", 2): height(ref, eye["inner"][1]) - (low[0] + high[0]) / 2, ("eye_outer", 2): height(ref, eye["outer"][1]) - (low[-1] + high[-1]) / 2,
    }


def _hidden_vertices(co, skin_faces, marks):
    """Lining of the mouth and nose, which no viewer can see."""
    tree = BVHTree.FromPolygons([tuple(p) for p in co], skin_faces)
    tip, lip = co[marks["nose_tip"]], co[marks["mouth_bottom"]]
    fan = [Vector((math.sin(yaw), -math.cos(yaw), math.tan(pitch))).normalized() for yaw in np.radians((-60, -30, 0, 30, 60)) for pitch in np.radians((-45, -20, 0, 25))]
    visible, checked = set(marks.values()), set()
    for face in skin_faces:
        points = co[list(face)]
        middle = points.mean(axis=0)
        near = abs(middle[0]) < 0.045 and lip[2] - 0.03 < middle[2] < tip[2] + 0.012 and middle[1] < tip[1] + 0.12
        if near:
            checked.update(face)
        if not near or any(tree.ray_cast(Vector(middle) + d * 2e-4, d, 0.3)[0] is None for d in fan):
            visible.update(face)
    return sorted(checked - visible)


def remove_vertices(body, doomed, marks):
    """Deletes vertices and returns `marks` with their new numbers."""
    import bmesh
    gone = set(doomed)
    kept = [i for i in range(len(body.data.vertices)) if i not in gone]
    renumbered = {old: new for new, old in enumerate(kept)}
    bm = bmesh.new()
    bm.from_mesh(body.data)
    bm.verts.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[bm.verts[i] for i in gone], context="VERTS")
    bm.to_mesh(body.data)
    bm.free()
    return {name: renumbered[int(index)] for name, index in marks.items()}


def fit_morphs(body, name, body_height):
    """Bakes the best mix of MPFB face morphs into `body` (still including its helper geometry)."""
    ref = FACES[name]
    base, deltas = _morph_deltas(body)
    skin, ball = _group(body, "body"), _group(body, "helper-l-eye")
    skin_faces = _polygons(body, skin)
    floor = base[skin][:, 2].min()
    # Fixed before the head changes, so the body keeps its proportions.
    factor = body_height / np.ptp(base[skin][:, 2])
    metres = (base - [0, 0, floor]) * factor
    marks = _find_landmarks(body, metres)
    inner = _hidden_vertices(metres, skin_faces, marks)
    pairs = _lip_contacts(body, metres)
    names = list(deltas)
    stack = np.array([deltas[n] for n in names]) * factor
    current, nudge = metres, {}
    fixed = _skull_terms(metres, skin, body_height - HAIR_DEPTH)
    for step in range(7):
        jaw = _jaw_vertices(current, skin, [height(ref, y) for _, y in ref["jaw"]])
        chin_side = _jaw_vertices(current, skin, [height(ref, ref["chin_side"][1])], CHIN_DEPTH)[0]
        terms = _terms(ref, marks, jaw) + [Term(chin_side, 0, sideways(ref, ref["chin_side"][0]), 3.0, None)] + fixed
        label = {v: k for k, v in marks.items()}
        rows = np.array([stack[:, t.vertex, t.axis] for t in terms])
        goal = np.array([t.target + nudge.get((label.get(t.vertex), t.axis), 0) - metres[t.vertex, t.axis] for t in terms])
        grouped = np.array([t.group is not None for t in terms])
        rows[grouped] -= rows[grouped].mean(axis=0)
        goal[grouped] -= goal[grouped].mean()
        scale = np.array([t.weight for t in terms] + [LIP_WEIGHT] * len(pairs))
        # Whatever else moves, the lips stay shut.
        rows = np.vstack([rows, *(stack[:, a, 2] - stack[:, b, 2] for a, b in pairs)])
        goal = np.append(goal, [metres[b, 2] - metres[a, 2] - LIP_OVERLAP for a, b in pairs])
        weights = _solve(rows * scale[:, None], goal * scale, ridge=RIDGE)
        current = metres + np.tensordot(weights, stack, axes=1)
        # The lids overlap the ball, so correct by what is really visible.
        missing = _opening_error(ref, current, skin_faces, ball)
        if step < 6:
            nudge = {k: np.clip(nudge.get(k, 0) + 0.5 * v, -0.005, 0.005) for k, v in missing.items()}
    current = _slim_jaw(ref, current, skin, marks)
    error = (rows @ weights - goal) * 1000
    print("FACE", name, "mean error %.2f mm, worst %.2f mm" % (np.abs(error).mean(), np.abs(error).max()))
    print("FACE residuals", {f"{label.get(t.vertex, 'outline')}.{'xyz'[t.axis]}": round(float(e), 1) for t, e in zip(terms, error) if abs(e) > 1.0})
    print("FACE eye opening", {f"{k[0]}.{'xyz'[k[1]]}": round(float(v) * 1000, 1) for k, v in missing.items()})
    print("FACE morphs", {n: round(float(w), 2) for n, w in zip(names, weights) if w > 0.05})
    set_positions(body.data, current / factor + [0, 0, floor])
    return Fit(marks, inner, factor, floor)
