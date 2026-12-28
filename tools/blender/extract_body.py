"""Makes assets/cc0_body.npz and cc0_body_normal.png from the CC0 'SiroinoSotai' body.

Run: blender --background --disable-autoexec <SiroinoSotai.blend> --python tools/blender/extract_body.py -- <normal map .png>
See README.md for source and licence.
"""
import os
import sys

import bpy
import numpy as np

ASSETS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "assets")
SOURCE = "SiroinoSotai_PC"
KEYS = ("All_Slim", "All_M", "All_L", "Neck_Slim", "Chest_Slim", "Spine_Slim", "Hips_Slim", "UpperArm_Slim", "LowerArm_Slim", "UpperLeg_Slim", "LowerLeg_Slim",
        "UppreArm_M", "Chest_M", "Spine_M", "UpperLeg_M", "LowerLeg_M", "Hips_01_L", "Hips_02_L", "UpperLeg_L", "Breasts_flat", "Breasts_L", "Nail_Off")
NORMAL_PIXELS = 1024


def _key_positions(block):
    co = np.empty(len(block.data) * 3)
    block.data.foreach_get("co", co)
    return co.reshape(-1, 3)


def _quads(obj):
    """The file ships triangles; quads subdivide more evenly."""
    bpy.ops.object.select_all(action="DESELECT")
    obj.hide_set(False)
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.tris_convert_to_quads(face_threshold=0.7, shape_threshold=0.7, uvs=True)
    bpy.ops.object.mode_set(mode="OBJECT")


def main():
    obj = bpy.data.objects[SOURCE]
    _quads(obj)
    mesh, blocks = obj.data, obj.data.shape_keys.key_blocks
    base = _key_positions(blocks[0])
    weights = np.zeros((len(mesh.vertices), len(obj.vertex_groups)), dtype=np.float32)
    for v in mesh.vertices:
        for g in v.groups:
            weights[v.index, g.group] = g.weight
    uv = np.empty(len(mesh.loops) * 2)
    mesh.uv_layers[0].data.foreach_get("uv", uv)
    loops = np.empty(len(mesh.loops), dtype=np.int32)
    mesh.loops.foreach_get("vertex_index", loops)
    sizes = np.array([len(p.vertices) for p in mesh.polygons], dtype=np.int32)
    bones = bpy.data.objects["Armature"].data.bones
    names = [g.name for g in obj.vertex_groups]
    np.savez_compressed(
        os.path.join(ASSETS, "cc0_body.npz"), co=base.astype(np.float32), loops=loops, sizes=sizes, uv=uv.reshape(-1, 2).astype(np.float32),
        groups=names, weights=weights.astype(np.float16), joints=np.array([[*bones[n].head_local, *bones[n].tail_local] for n in names], dtype=np.float32),
        keys=KEYS, deltas=np.array([_key_positions(blocks[k]) - base for k in KEYS], dtype=np.float16))
    image = bpy.data.images.load(sys.argv[sys.argv.index("--") + 1])
    image.scale(NORMAL_PIXELS, NORMAL_PIXELS)
    image.filepath_raw, image.file_format = os.path.join(ASSETS, "cc0_body_normal.png"), "PNG"
    image.save()
    print("BODY", len(base), "vertices", np.bincount(sizes)[3:], "tris/quads")


if __name__ == "__main__":
    main()
