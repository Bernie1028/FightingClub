"""Fits the CC0 anime body onto the measured skeleton and joins it to the dummy's head.

The MPFB body has the drawn joint positions, so garments and animation keep working. Only its
head stays (ears, skull for the hair); everything below the neck is replaced.
"""
import os

import bmesh
import bpy
import numpy as np
from mathutils import Vector

from .cloth import positions, set_positions

ASSET = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "assets", "cc0_body.npz")
SOLE = 0.035
FINGERS = (("Index", "Index"), ("Middle", "Middle"), ("Ring", "Ring"), ("Little", "Pinky"), ("Thumb", "Thumb"))
JOINTS = ("Proximal", "Intermediate", "Distal")
# Free corner of the anime body's UV map, for what stays of the dummy: left, bottom, size.
HEAD_UV = (0.37, 0.27, 0.22)
# Height on the UV map of the strip that joins both necks.
SEAM_UV = 0.004
# The body ends this far below the head part; a flat joining strip would have no clear outside.
SEAM_GAP = 0.006
# Above the cut the dummy's neck eases back to its own shape.
NECK_BLEND = 0.045


def _limb_names():
    names = {}
    for side, long in (("L", "Left"), ("R", "Right")):
        names.update({f"UpperLeg_{side}": f"{long}UpLeg", f"LowerLeg_{side}": f"{long}Leg", f"Foot_{side}": f"{long}Foot", f"Toe_{side}": f"{long}ToeBase",
                      f"UpperArm_{side}": f"{long}Arm", f"LowerArm_{side}": f"{long}ForeArm", f"Hand_{side}": f"{long}Hand"})
        for ours, theirs in FINGERS:
            names.update({f"{ours}{joint}_{side}": f"{long}Hand{theirs}{i + 1}" for i, joint in enumerate(JOINTS)})
    return names


LIMBS = _limb_names()


def _load(shape):
    """Positions with the chosen shape keys, and weights with helper bones merged into their limb."""
    data = np.load(ASSET)
    keys = list(data["keys"])
    co = data["co"].astype(float)
    for key, amount in shape.items():
        co = co + data["deltas"][keys.index(key)] * amount
    names = list(data["groups"])
    weights = data["weights"].astype(float)
    for i, name in enumerate(names):
        target = "Chest" if name.startswith("Breast") else name.replace("_Twist", "")
        if target != name:
            weights[:, names.index(target)] += weights[:, i]
            weights[:, i] = 0
    weights /= weights.sum(axis=1, keepdims=True)
    lift = np.array([0, 0, SOLE])
    joints = {n: (j[:3] - lift, j[3:] - lift) for n, j in zip(names, data["joints"].astype(float))}
    return data, co - lift, names, weights, joints


def _unit(v):
    return v / np.linalg.norm(v)


def _turn(a, b):
    """Smallest rotation from direction a to b."""
    a, b = _unit(a), _unit(b)
    axis, c = np.cross(a, b), a @ b
    k = np.array([[0, -axis[2], axis[1]], [axis[2], 0, -axis[0]], [-axis[1], axis[0], 0]])
    return np.eye(3) + k + k @ k / (1 + c)


def _flat(source, goal):
    """The goal's heading with the source's own slope, so soles stay on the floor."""
    level = np.linalg.norm(source[:2]) * _unit(goal[:2])
    return np.array([*level, source[2]])


def _hand_turn(source, target):
    """Best rotation between two fans of finger roots."""
    u, _, vt = np.linalg.svd(np.array(source).T @ np.array(target))
    flip = np.diag([1, 1, np.sign(np.linalg.det(vt.T @ u.T))])
    return vt.T @ flip @ u.T


def _parent(name):
    base, side = name.rsplit("_", 1)
    chains = (("UpperLeg", "LowerLeg", "Foot", "Toe"), ("UpperArm", "LowerArm", "Hand"))
    for chain in chains:
        if base in chain:
            i = chain.index(base)
            return f"{chain[i - 1]}_{side}" if i else None
    for i, joint in enumerate(JOINTS):
        if base.endswith(joint):
            return f"{base[:-len(joint)]}{JOINTS[i - 1]}_{side}" if i else f"Hand_{side}"
    return None


def _solve_limbs(joints, bones):
    """Per limb bone: rotation, joint before turning (straight pose) and joint in the final rest pose."""
    result = {}
    for name in LIMBS:
        head, tail = joints[name]
        goal = np.array(bones[LIMBS[name]].head_local)
        goal_tail = np.array(bones[LIMBS[name]].tail_local)
        up = _parent(name)
        before = result[up]["turn"] if up else np.eye(3)
        if name.startswith("Hand_"):
            side = name[-1]
            roots = [f"{f}Proximal_{side}" for f, _ in FINGERS[:4]]
            source = [_unit(joints[r][0] - head) for r in roots] + [_unit(np.cross(joints[roots[0]][0] - head, joints[roots[3]][0] - head))]
            theirs = [np.array(bones[LIMBS[r]].head_local) - goal for r in roots]
            turn = _hand_turn(source, [_unit(t) for t in theirs] + [_unit(np.cross(theirs[0], theirs[3]))])
            stretch = np.mean([np.linalg.norm(t) for t in theirs]) / np.mean([np.linalg.norm(joints[r][0] - head) for r in roots])
        else:
            heading = _flat(tail - head, goal_tail - goal) if name.startswith(("Foot_", "Toe_")) else goal_tail - goal
            turn = _turn(before @ (tail - head), heading) @ before
            stretch = np.linalg.norm(goal_tail - goal) / np.linalg.norm(tail - head)
        straight = result[up]["straight"] + before.T @ (goal - result[up]["goal"]) if up else goal
        result[name] = {"turn": turn, "straight": straight, "goal": goal, "head": head, "axis": _unit(tail - head), "length": np.linalg.norm(tail - head), "stretch": stretch}
    return result


def _torso(co, recipe):
    """Height by joint levels, width and depth by the character's own profile."""
    z = np.interp(co[:, 2], *zip(*recipe["levels"]))
    low, high = recipe["levels"][0], recipe["levels"][-1]
    z = np.where(co[:, 2] < low[0], low[1] + (co[:, 2] - low[0]) * recipe["size"], z)
    z = np.where(co[:, 2] > high[0], high[1] + (co[:, 2] - high[0]) * recipe["size"], z)
    pick = lambda index: np.interp(z, [row[0] for row in recipe["torso"]], [row[index] for row in recipe["torso"]])
    return np.stack([co[:, 0] * pick(1), co[:, 1] * pick(2) + pick(3), z], axis=1)


def _limb(co, bone, width):
    """`width` is one factor, or one for each end of the bone."""
    d = co - bone["head"]
    distance = d @ bone["axis"]
    along = distance[:, None] * bone["axis"]
    width = np.interp(distance / bone["length"], (0, 1), np.broadcast_to(width, 2))[:, None]
    return bone["straight"] + along * bone["stretch"] + (d - along) * width


def _quaternion(m):
    w = np.sqrt(max(0, 1 + np.trace(m))) / 2
    return np.array([w, (m[2, 1] - m[1, 2]) / (4 * w), (m[0, 2] - m[2, 0]) / (4 * w), (m[1, 0] - m[0, 1]) / (4 * w)])


def _multiply(a, b):
    w, v, w2, v2 = a[..., :1], a[..., 1:], b[..., :1], b[..., 1:]
    return np.concatenate([w * w2 - (v * v2).sum(-1, keepdims=True), w * v2 + w2 * v + np.cross(v, v2)], axis=-1)


def _bend(co, weights, turns, moves):
    """Dual quaternion skinning, which keeps the volume of shoulders and hips."""
    real = np.array([_quaternion(t) for t in turns])
    dual = 0.5 * _multiply(np.concatenate([np.zeros((len(moves), 1)), moves], axis=1), real)
    r, d = weights @ real, weights @ dual
    size = np.linalg.norm(r, axis=1, keepdims=True)
    r, d = r / size, d / size
    conjugate = r * [1, -1, -1, -1]
    point = np.concatenate([np.zeros((len(co), 1)), co], axis=1)
    return (_multiply(_multiply(r, point), conjugate) + 2 * _multiply(d, conjugate))[:, 1:]


def _fitted(co, names, weights, joints, bones, recipe):
    limbs = _solve_limbs(joints, bones)
    straight = np.zeros_like(co)
    torso = _torso(co, recipe)
    turns, moves = [], []
    for i, name in enumerate(names):
        if name in limbs:
            bone = limbs[name]
            width = recipe["widths"].get(name.rsplit("_", 1)[0], recipe["size"])
            straight += _limb(co, bone, width) * weights[:, i:i + 1]
            turns.append(bone["turn"])
            moves.append(bone["goal"] - bone["turn"] @ bone["straight"])
        else:
            straight += torso * weights[:, i:i + 1]
            turns.append(np.eye(3))
            moves.append(np.zeros(3))
    return _bend(straight, weights, turns, np.array(moves))


def _spine_shares(z, bones):
    """Three spine bones share what the anime body gives to two."""
    levels = [bones[n].head_local.z for n in ("Spine", "Spine1", "Spine2")]
    ramp = [np.clip((z - level) / 0.07 + 0.5, 0, 1) for level in levels[1:]]
    return {"Spine": 1 - ramp[0], "Spine1": ramp[0] - ramp[1], "Spine2": ramp[1]}


def _groups(co, names, weights, bones):
    groups = {"Hips": weights[:, names.index("Hips")], "Neck": weights[:, names.index("Neck")], "Head": weights[:, names.index("Head")]}
    trunk = weights[:, names.index("Spine")] + weights[:, names.index("Chest")]
    groups.update({bone: trunk * share for bone, share in _spine_shares(co[:, 2], bones).items()})
    for side, long in (("L", "Left"), ("R", "Right")):
        groups[f"{long}Shoulder"] = weights[:, names.index(f"Shoulder_{side}")]
    groups.update({theirs: weights[:, names.index(ours)] for ours, theirs in LIMBS.items()})
    return groups


def _build(co, data, groups):
    mesh = bpy.data.meshes.new("AnimeBody")
    starts = np.concatenate([[0], np.cumsum(data["sizes"])[:-1]])
    mesh.from_pydata(co.tolist(), [], [data["loops"][s:s + n].tolist() for s, n in zip(starts, data["sizes"])])
    mesh.uv_layers.new(name="UVMap").data.foreach_set("uv", data["uv"].ravel())
    obj = bpy.data.objects.new("AnimeBody", mesh)
    bpy.context.scene.collection.objects.link(obj)
    for name, values in groups.items():
        group = obj.vertex_groups.new(name=name)
        for i in np.where(values > 0.002)[0]:
            group.add([int(i)], float(values[i]), "REPLACE")
    return obj


def _cut(obj, level, above):
    """Keeps one side of the neck and returns the vertices on the clean edge."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    geometry = bm.verts[:] + bm.edges[:] + bm.faces[:]
    bmesh.ops.bisect_plane(bm, geom=geometry, plane_co=(0, 0, level), plane_no=(0, 0, -1 if above else 1), clear_outer=True)
    bm.to_mesh(obj.data)
    bm.free()


def _to_corner(body):
    layer = body.data.uv_layers[0]
    uv = np.empty(len(body.data.loops) * 2)
    layer.data.foreach_get("uv", uv)
    left, bottom, size = HEAD_UV
    layer.data.foreach_set("uv", (uv.reshape(-1, 2) * size + [left, bottom]).ravel())
    layer.name = "UVMap"


def _outline(co, level):
    """Neck outline by angle: distance from the axis at the given height."""
    ring = co[np.abs(co[:, 2] - level) < 1e-4]
    middle = np.array([0, (ring[:, 1].min() + ring[:, 1].max()) / 2])
    angle = np.arctan2(ring[:, 0], ring[:, 1] - middle[1])
    order = np.argsort(angle)
    reach = np.linalg.norm(ring[:, :2] - middle, axis=1)
    return middle, lambda a: np.interp(a, angle[order], reach[order], period=2 * np.pi)


def _ease(x):
    x = np.clip(x, 0, 1)
    return x * x * (3 - 2 * x)


def _meet(anime, body, level, fade, reach):
    """Brings both necks together at the cut: the anime neck moves over, the dummy's takes its outline.

    `reach` is how far from its middle the dummy still counts as neck; the chin lies farther out.
    """
    ours, theirs = positions(anime.data), positions(body.data)
    middle, outline = _outline(ours, level - SEAM_GAP)
    goal = _outline(theirs, level)[0]
    ours[:, :2] += (goal - middle) * _ease(1 - (level - SEAM_GAP - ours[:, 2]) / fade)[:, None]
    set_positions(anime.data, ours)
    offset = theirs[:, :2] - goal
    angle = np.arctan2(offset[:, 0], offset[:, 1])
    share = _ease(1 - (theirs[:, 2] - level) / NECK_BLEND)[:, None]
    distance = np.linalg.norm(offset, axis=1)
    # Straight onto the outline: scaling would fold the dummy's shoulder slope into its neck.
    fitted = goal + offset * (outline(angle) / np.maximum(distance, 1e-6))[:, None]
    near = distance[:, None] < reach
    theirs[:, :2] = np.where(near, theirs[:, :2] * (1 - share) + fitted * share, theirs[:, :2])
    set_positions(body.data, theirs)


def _seam_weights(anime, level):
    """Mean weight per bone where the anime neck ends."""
    rim = [v for v in anime.data.vertices if v.co.z > level - SEAM_GAP - 1e-4]
    totals = {}
    for v in rim:
        for g in v.groups:
            name = anime.vertex_groups[g.group].name
            totals[name] = totals.get(name, 0) + g.weight
    whole = sum(totals.values())
    return {name: value / whole for name, value in totals.items()}


def _free_from_shoulders(anime, body, level, reach):
    """The dummy's lower neck was its shoulder slope; it must follow the neck, not the arms."""
    goal = _seam_weights(anime, level)
    middle = Vector((0, _outline(positions(body.data), level)[0][1]))
    bones = {g.index: g.name for g in body.vertex_groups if g.name.startswith(("Spine", "Neck", "Head", "Left", "Right")) and g.name not in ("Left", "Right")}
    for v in body.data.vertices:
        share = float(_ease(1 - (v.co.z - level) / NECK_BLEND))
        if share == 0 or (v.co.xy - middle).length > reach:
            continue
        old = {bones[g.group]: g.weight for g in v.groups if g.group in bones}
        whole = sum(old.values())
        head = old.get("Head", 0) / whole
        own = {"Head": head, "Neck": 1 - head}
        for name in {*old, *own, *goal}:
            weight = own.get(name, 0) * (1 - share) + goal.get(name, 0) * share
            (body.vertex_groups.get(name) or body.vertex_groups.new(name=name)).add([v.index], weight, "REPLACE")


def _tuck_seam(faces, layer, upper):
    """Lays the joining strip along the head's side of the UV map; it would otherwise stretch across the body."""
    for face in faces:
        above = [loop for loop in face.loops if loop.vert in upper]
        below = [loop for loop in face.loops if loop.vert not in upper]
        for i, loop in enumerate(below):
            nearest = min(above, key=lambda other: (other.vert.co - loop.vert.co).length)
            loop[layer].uv = nearest[layer].uv + Vector((SEAM_UV * 0.25 * i, -SEAM_UV))


def _smooth_neck(bm, level, middle, reach):
    """Evens out the last bumps of the dummy's shoulders, most of all right at the seam."""
    near = [v for v in bm.verts if (v.co.xy - middle).length < reach]
    for height, passes in ((0.028, 10), (0.018, 20), (0.01, 20)):
        band = [v for v in near if abs(v.co.z - level) < height]
        for _ in range(passes):
            bmesh.ops.smooth_vert(bm, verts=band, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)


def _weld(body, level, upper_count, reach):
    """`upper_count` is the number of vertices of the dummy, which come first."""
    bm = bmesh.new()
    bm.from_mesh(body.data)
    bm.verts.ensure_lookup_table()
    upper = set(bm.verts[:upper_count])
    at = lambda e, z: all(abs(v.co.z - z) < 1e-4 for v in e.verts)
    rim = [e for e in bm.edges if e.is_boundary and (at(e, level) or at(e, level - SEAM_GAP))]
    strip = bmesh.ops.bridge_loops(bm, edges=rim)["faces"]
    _tuck_seam(strip, bm.loops.layers.uv[0], upper)
    seam = [v.co.y for e in rim for v in e.verts]
    _smooth_neck(bm, level, Vector((0, (min(seam) + max(seam)) / 2)), reach)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(body.data)
    bm.free()


def replace_below_neck(body, rig, recipe):
    """Vertex numbers change, so callers have to find landmarks again by position."""
    data, co, names, weights, joints = _load(recipe["shape"])
    bones = rig.data.bones
    co = _fitted(co, names, weights, joints, bones, recipe)
    anime = _build(co, data, _groups(co, names, weights, bones))
    level = recipe["neck"]
    _cut(body, level, True)
    _cut(anime, level - SEAM_GAP, False)
    _to_corner(body)
    _meet(anime, body, level, recipe["neck_fade"], recipe["neck_reach"])
    _free_from_shoulders(anime, body, level, recipe["neck_reach"])
    upper_count = len(body.data.vertices)
    bpy.ops.object.select_all(action="DESELECT")
    anime.select_set(True)
    body.select_set(True)
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.join()
    _weld(body, level, upper_count, recipe["neck_reach"])
    return body
