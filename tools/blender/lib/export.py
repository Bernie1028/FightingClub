"""Last step of both builds: previews, baking and the .glb file.

--draft  only renders previews of the procedural materials
"""
import os
import sys

import bpy

import render_preview

from . import bake, reference
from . import rig as rigging
from .cloth import join
from .sheet import WORK_DIR

MODELS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "..", "public", "models")
# Small parts carry more triangles than anyone can see at fighting distance.
GARMENT_RATIO = 0.55
WORTH_SIMPLIFYING = 1500
# Fine relief that simplifying would iron flat.
DETAILED = ("Waistband",)
SHEEN = {"Sheen_Weight": 0.4, "Sheen_Roughness": 0.35}


def _by_kind(parts):
    groups = {"cloth": [], "gear": []}
    for part in parts:
        groups["cloth" if part.active_material["kind"] == "cloth" else "gear"].append(part)
    return groups


def _by_material(objects):
    groups = {}
    for obj in objects:
        groups.setdefault(obj.active_material.name, []).append(obj)
    return groups


def _merge(name, body, parts, hair_parts, faces):
    """One mesh per material: few draw calls, and the game can restyle each kind."""
    result = [body]
    bake.bake_skin(body, name)
    for kind, group in _by_kind(parts).items():
        if not group:
            continue
        for part in group:
            if len(part.data.polygons) > WORTH_SIMPLIFYING and part.name not in DETAILED:
                bake.simplify(part, GARMENT_RATIO)
        merged = join(group, kind.capitalize())
        bake.bake_atlas(merged, f"{name}_{kind}", kind, **(SHEEN if kind == "cloth" else {}))
        merged.active_material.name = kind.capitalize()
        result.append(merged)
    for label, group in _by_material(faces).items():
        result.append(join(group, label))
    result += hair_parts
    for obj in result:
        obj.data.name = obj.name
    return result


def _export(rig, objects, path):
    bpy.ops.object.select_all(action="DESELECT")
    for obj in (rig, *objects):
        obj.select_set(True)
    bpy.context.view_layer.objects.active = rig
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=path, export_format="GLB", use_selection=True, export_apply=False, export_yup=True,
        export_texcoords=True, export_normals=True, export_tangents=True, export_materials="EXPORT",
        export_image_format="AUTO", export_animations=False, export_skins=True, export_extras=True,
        export_def_bones=False, export_rest_position_armature=True,
    )
    print("GLB", path, round(os.path.getsize(path) / 1e6, 2), "MB")


def finish(name, rig, body, parts, hair_parts, faces):
    draft = "--draft" in sys.argv
    objects = [body, *parts, *hair_parts, *faces] if draft else _merge(name, body, parts, hair_parts, faces)
    print("TRIS", {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in objects})
    rigging.attach(rig, objects)
    if draft:
        render_preview.preview(rig, os.path.join(WORK_DIR, name), name)
        return
    reference.save_working_file(name)
    _export(rig, objects, os.path.normpath(os.path.join(MODELS, f"{name}.glb")))
