"""Creates a female base mesh, face parts and skeleton with the MPFB add-on."""
import importlib
import os
import sys

import addon_utils
import bpy
import numpy as np

from mathutils import Vector

from .rig import add_twist_bones

MPFB_MODULE = "bl_ext.user_default.mpfb"
BONE_PREFIX = "mixamorig:"


def mpfb(service, name):
    if MPFB_MODULE not in sys.modules:
        addon_utils.enable(MPFB_MODULE)
    if MPFB_MODULE not in sys.modules:
        raise SystemExit("MPFB is not installed. See tools/blender/README.md.")
    return getattr(importlib.import_module(f"{MPFB_MODULE}.services.{service}"), name)


def asset(*parts):
    path = os.path.join(mpfb("locationservice", "LocationService").get_user_data(), *parts)
    if not os.path.exists(path):
        raise SystemExit(f"Missing MakeHuman system asset: {path}. See tools/blender/README.md.")
    return path


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    addon_utils.enable(MPFB_MODULE)
    addon_utils.enable("io_scene_gltf2")


def _expand(details):
    """'lr-x' stands for the left and the right version of a target."""
    for name, weight in details.items():
        if name.startswith("lr-"):
            yield "l-" + name[3:], weight
            yield "r-" + name[3:], weight
        else:
            yield name, weight


def _apply_targets(body, details):
    targets = mpfb("targetservice", "TargetService")
    for name, weight in _expand(details):
        path = targets.target_full_path(name)
        if not path:
            raise SystemExit(f"Unknown body target: {name}")
        targets.load_target(body, path, weight=weight)
    targets.bake_targets(body)


def _delete_helpers(body):
    keep = body.vertex_groups["body"].index
    doomed = [v.index for v in body.data.vertices if all(g.group != keep for g in v.groups)]
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(body.data)
    bm.verts.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[bm.verts[i] for i in doomed], context="VERTS")
    bm.to_mesh(body.data)
    bm.free()


def _place(objects, factor, floor):
    """Puts the soles at z = 0 and converts to metres."""
    for obj in objects:
        data = obj.data
        if obj.type == "ARMATURE":
            bpy.context.view_layer.objects.active = obj
            bpy.ops.object.mode_set(mode="EDIT")
            # Read everything first: moving a tail also moves the head of a connected child.
            ends = [(bone, bone.head.copy(), bone.tail.copy()) for bone in data.edit_bones]
            down = Vector((0, 0, floor))
            for bone, head, tail in ends:
                bone.head, bone.tail = (head - down) * factor, (tail - down) * factor
            bpy.ops.object.mode_set(mode="OBJECT")
        else:
            for v in data.vertices:
                v.co.z -= floor
                v.co *= factor


def _strip_modifiers(obj):
    for modifier in list(obj.modifiers):
        obj.modifiers.remove(modifier)


def _soften_chest(body, reach=0.045, passes=300):
    """Rounds the front of the chest, so garments fall smoothly over it."""
    from .cloth import positions, set_positions
    co = positions(body.data)
    top = co[:, 2].max()
    edges = np.array([e.vertices[:] for e in body.data.edges])
    amount = np.zeros(len(co))
    for side in (1, -1):
        chest = np.where((co[:, 0] * side > 0.02) & (np.abs(co[:, 0]) < 0.13) & (co[:, 2] > top * 0.68) & (co[:, 2] < top * 0.82))[0]
        peak = co[chest[np.argmin(co[chest][:, 1])]]
        amount = np.maximum(amount, np.clip(1.4 - np.linalg.norm(co - peak, axis=1) / reach, 0, 1))
    count = np.bincount(edges.ravel(), minlength=len(co))[:, None]
    for _ in range(passes):
        total = np.zeros_like(co)
        np.add.at(total, edges[:, 0], co[edges[:, 1]])
        np.add.at(total, edges[:, 1], co[edges[:, 0]])
        co = co + (total / np.maximum(count, 1) - co) * amount[:, None] * 0.5
    set_positions(body.data, co)


def create_human(name, spec):
    """Returns (body, rig, face) in the rest pose, soles at z = 0, facing -Y.

    `face` carries what refine_face needs later: the landmark vertices.
    """
    from . import face_fit
    service = mpfb("humanservice", "HumanService")
    macro = {**mpfb("targetservice", "TargetService").get_default_macro_info_dict(), **spec["macro"]}
    body = service.create_human(macro_detail_dict=macro)
    _apply_targets(body, spec["details"])
    fit = face_fit.fit_morphs(body, name, spec["height"])
    rig = service.add_builtin_rig(body, "mixamo")
    _strip_modifiers(body)
    body.parent = None
    # Body vertices come first, so their numbers survive the removal of the helpers.
    _delete_helpers(body)
    factor, floor = fit.factor, fit.floor
    _place([body, rig], factor, floor)
    for bone in rig.data.bones:
        bone.name = bone.name.replace(BONE_PREFIX, "")
    for group in body.vertex_groups:
        group.name = group.name.replace(BONE_PREFIX, "")
    body.name = "Body"
    rig.name = "Armature"
    add_twist_bones(rig, body)
    _soften_chest(body)
    marks = face_fit.remove_vertices(body, fit.inner, fit.marks)
    return body, rig, {"marks": marks}
