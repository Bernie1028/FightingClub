"""Creates a female base mesh, face parts and skeleton with the MPFB add-on."""
import importlib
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


def _with_anime_body(body, rig, marks, recipe):
    """Joining renumbers the vertices, so the landmarks are found again by position."""
    from .anime_body import replace_below_neck
    from .cloth import positions
    places = {name: positions(body.data)[index] for name, index in marks.items()}
    replace_below_neck(body, rig, recipe)
    co = positions(body.data)
    return {name: int(np.argmin(np.linalg.norm(co - place, axis=1))) for name, place in places.items()}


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
    marks = _with_anime_body(body, rig, face_fit.remove_vertices(body, fit.inner, fit.marks), spec["anime"])
    add_twist_bones(rig, body)
    return body, rig, {"marks": marks}
