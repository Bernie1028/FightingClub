"""Extra bones for cloth and hair, and the final skinning."""
import bpy
import numpy as np

from .cloth import activate


def add_chain(rig, names, points, parent):
    """Bones through `points` (one more than names), parented to an existing bone."""
    activate(rig)
    bpy.ops.object.mode_set(mode="EDIT")
    edit = rig.data.edit_bones
    previous = edit[parent]
    for i, name in enumerate(names):
        bone = edit.new(name)
        bone.head, bone.tail = tuple(points[i]), tuple(points[i + 1])
        bone.parent = previous
        bone.use_connect = i > 0
        previous = bone
    bpy.ops.object.mode_set(mode="OBJECT")


TWIST_BONES = ("LeftArm", "RightArm", "LeftUpLeg", "RightUpLeg")


def add_twist_bones(rig, body):
    """Splits upper arms and thighs, so the game can spread a limb's roll along its length.

    'LeftArm' keeps the shoulder end and 'LeftArmTwist' takes over toward the elbow.
    """
    activate(rig)
    bpy.ops.object.mode_set(mode="EDIT")
    edit = rig.data.edit_bones
    for name in TWIST_BONES:
        source, bone = edit[name], edit.new(f"{name}Twist")
        bone.head, bone.tail, bone.roll = source.head, source.tail, source.roll
        bone.parent = source
    bpy.ops.object.mode_set(mode="OBJECT")
    for name in TWIST_BONES:
        bone = rig.data.bones[name]
        head, axis = np.array(bone.head_local), np.array(bone.tail_local) - np.array(bone.head_local)
        source, twist = body.vertex_groups[name], body.vertex_groups.new(name=f"{name}Twist")
        for v in body.data.vertices:
            weight = next((g.weight for g in v.groups if g.group == source.index), 0)
            if weight <= 0:
                continue
            share = float(np.clip(((np.array(v.co) - head) @ axis) / (axis @ axis) * 1.2 - 0.1, 0, 1))
            source.add([v.index], weight * (1 - share), "REPLACE")
            twist.add([v.index], weight * share, "REPLACE")


def even_points(path, count):
    path = np.asarray(path, dtype=float)
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
    return np.stack([np.interp(np.linspace(0, s[-1], count), s, path[:, k]) for k in range(3)], axis=1)


def bind_chain(obj, names, parent, points):
    """Smooth weights along a chain; the attached end follows `parent`."""
    points = np.asarray(points, dtype=float)
    obj.vertex_groups.clear()
    bones = [parent, *names]
    groups = [obj.vertex_groups.new(name=n) for n in bones]
    middles = [0.0] + [(i + 0.55) / len(names) for i in range(len(names))]
    dense = even_points(points, 60)
    for v in obj.data.vertices:
        t = np.argmin(np.linalg.norm(dense - np.array(v.co), axis=1)) / 59
        for k, group in enumerate(groups):
            weight = float(np.interp(t, middles, np.eye(len(bones))[k]))
            if weight > 0.001:
                group.add([v.index], weight, "REPLACE")


def attach(rig, objects):
    for obj in objects:
        obj.parent = rig
        modifier = obj.modifiers.new("Armature", "ARMATURE")
        modifier.object = rig
