"""Takes the head and a few grey masks out of the CC0 sample model HairSample_Female.vrm.

Only needed to recreate tools/blender/assets/. See README.md for the source and its licence.
Run: blender --background --python tools/blender/extract_head.py -- <copy of the .vrm named .glb>
"""
import os
import sys

import bmesh
import bpy
import numpy as np

ASSETS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "assets")
PARTS = {"skin": "Face_00_SKIN", "line": "FaceEyeline", "lash": "FaceEyelash", "white": "EyeWhite", "iris": "EyeIris"}
MASKS = {"line": "FaceEyeline_00", "lash": "FaceEyelash_00", "hair": "Hair_00_01"}
WELD = 1e-5
# Fringe and side locks with split tips, told apart by the lowest point of each (see _locks).
LOCK_TIPS = ((0.011, -0.109, 1.469), (-0.010, -0.109, 1.480), (0.078, -0.073, 1.471), (0.066, -0.068, 1.410), (0.075, -0.055, 1.418), (0.065, -0.068, 1.399))
HEAD_CENTRE = (0.0, 0.01, 1.53)


def part_arrays(face, slot):
    """Welded vertices, faces and per-corner UVs of one material, turned to look along -Y."""
    bm = bmesh.new()
    bm.from_mesh(face.data)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index != slot], context="FACES")
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=WELD)
    bm.verts.index_update()
    layer = bm.loops.layers.uv.active
    vertices = np.array([(-v.co.x, -v.co.y, v.co.z) for v in bm.verts], dtype=np.float32)
    faces = np.array([[loop.vert.index for loop in f.loops] for f in bm.faces], dtype=np.int32)
    uvs = np.array([[loop[layer].uv[:] for loop in f.loops] for f in bm.faces], dtype=np.float32)
    bm.free()
    return vertices, faces, uvs


def _locks(bm):
    """Connected pieces of the hair mesh, keyed by their lowest point."""
    seen, pieces = set(), []
    for start in bm.verts:
        if start in seen:
            continue
        stack, piece = [start], []
        while stack:
            v = stack.pop()
            if v not in seen:
                seen.add(v)
                piece.append(v)
                stack += [e.other_vert(v) for e in v.link_edges]
        pieces.append((min(piece, key=lambda v: v.co.z).co.copy(), piece))
    return pieces


def lock_template(bm, piece):
    """One lock straightened: per vertex the share of the way to the tip, and offsets across and outward."""
    layer = bm.loops.layers.uv.active
    index = {v: i for i, v in enumerate(piece)}
    co = np.array([v.co[:] for v in piece])
    faces = sorted({f for v in piece for f in v.link_faces}, key=lambda f: f.index)
    uv = np.zeros((len(piece), 2))
    for f in faces:
        for loop in f.loops:
            uv[index[loop.vert]] = loop[layer].uv
    along = (uv[:, 1].max() - uv[:, 1]) / np.ptp(uv[:, 1])
    if co[along > 0.95][:, 2].mean() > co[along < 0.05][:, 2].mean():
        along = 1 - along
    steps = np.linspace(0, 1, 9)
    near = [np.exp(-(((along - t) / 0.07) ** 2)) for t in steps]
    line = np.array([(co * w[:, None]).sum(0) / w.sum() for w in near])
    offsets = np.empty((len(piece), 3))
    for i, p in enumerate(co):
        centre = np.array([np.interp(along[i], steps, line[:, k]) for k in range(3)])
        ahead = np.array([np.interp(min(1, along[i] + 0.06), steps, line[:, k]) - np.interp(max(0, along[i] - 0.06), steps, line[:, k]) for k in range(3)])
        ahead /= np.linalg.norm(ahead)
        out = centre - HEAD_CENTRE
        out -= ahead * (out @ ahead)
        out /= np.linalg.norm(out)
        offsets[i] = along[i], (p - centre) @ np.cross(ahead, out), (p - centre) @ out
    # Half width 1, thickness 1 from back to front.
    offsets[:, 1] /= np.abs(offsets[:, 1]).max()
    offsets[:, 2] /= np.ptp(offsets[:, 2])
    return offsets, np.array([[index[v] for v in f.verts] for f in faces])


def add_locks(arrays):
    hair = bpy.data.objects["Hair001"]
    hair.data.transform(hair.matrix_world)
    bm = bmesh.new()
    bm.from_mesh(hair.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=WELD)
    for v in bm.verts:
        v.co = (-v.co.x, -v.co.y, v.co.z)
    pieces = _locks(bm)
    for number, tip in enumerate(LOCK_TIPS):
        _, piece = min(pieces, key=lambda item: np.linalg.norm(np.array(item[0]) - tip))
        for kind, values in zip(("co", "faces"), lock_template(bm, piece)):
            arrays[f"lock{number}_{kind}"] = values.astype(np.int32 if kind == "faces" else np.float32)
        print("PART lock", number, len(piece), "vertices, depth", round(float(np.ptp(arrays[f"lock{number}_co"][:, 2])), 3))
    bm.free()


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=sys.argv[sys.argv.index("--") + 1])
    face = bpy.data.objects["Face"]
    face.data.transform(face.matrix_world)
    os.makedirs(ASSETS, exist_ok=True)
    arrays = {}
    for label, key in PARTS.items():
        slot = next(i for i, s in enumerate(face.material_slots) if key in s.name)
        for kind, values in zip(("co", "faces", "uv"), part_arrays(face, slot)):
            arrays[f"{label}_{kind}"] = values
        print("PART", label, len(arrays[f"{label}_co"]), "vertices", len(arrays[f"{label}_faces"]), "faces")
    add_locks(arrays)
    np.savez_compressed(os.path.join(ASSETS, "cc0_head.npz"), **arrays)
    for label, key in MASKS.items():
        image = next(i for i in bpy.data.images if key in i.name and "nml" not in i.name)
        image.filepath_raw, image.file_format = os.path.join(ASSETS, f"cc0_{label}.png"), "PNG"
        image.save()


if __name__ == "__main__":
    main()
