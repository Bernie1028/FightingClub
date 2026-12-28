"""Swaps the dummy head for the character's own and removes skin nobody can see."""
import os

import bmesh
import numpy as np
from mathutils import Vector

import refine_face

from . import materials
from .cloth import bvh_of, finish, positions
from .face_paint import paint_body

# Collarbones, knees and hands of the anime body.
BODY_NORMAL = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "assets", "cc0_body_normal.png")
# How far under a garment the skin still exists, so hems never show a gap.
HEM_MARGIN = 0.006
# How far the dummy head may stick out of the new one.
PROUD = 0.05
# Depth of the dummy's eyes, nose and mouth, measured from the tip of the nose.
FEATURE_DEPTH = 0.055


def _behind_face(body, head):
    """Per vertex: whether the new face covers it, seen from the middle of the head outward."""
    co = positions(body.data)
    tree = bvh_of(head)
    face = positions(head.data)
    middle = Vector((0, face[:, 1].max() - 0.03, 0))
    chin = face[face[:, 1] < face[:, 1].min() + 0.035][:, 2].min() - 0.004
    neck = body.vertex_groups["Neck"].index
    is_neck = [any(g.group == neck and g.weight > 0.5 for g in v.groups) for v in body.data.vertices]
    covered = np.zeros(len(co), dtype=bool)
    for i in np.where(co[:, 2] > face[:, 2].min() - 0.01)[0]:
        p = Vector(co[i])
        away = Vector((p.x, p.y - middle.y, p.z - max(face[:, 2].min() + 0.05, min(p.z, face[:, 2].max() - 0.09)))).normalized()
        # The dummy's cheeks stand up to a few centimetres proud of the slimmer face; its neck does not.
        inside = PROUD if p.z > chin and not is_neck[i] else HEM_MARGIN * 2
        covered[i] = tree.ray_cast(p - away * inside, away, inside + 0.05)[0] is not None
    # Lids and lips of the dummy would show through the openings of the new face.
    behind_openings = (co[:, 1] < face[:, 1].min() + FEATURE_DEPTH) & (co[:, 2] > chin) & (co[:, 2] < face[:, 2].max() - 0.05)
    ears = body.vertex_groups["ears"].index
    is_ear = np.array([any(g.group == ears and g.weight > 0.2 for g in v.groups) for v in body.data.vertices])
    return (covered | behind_openings) & ~is_ear


def _remove(body, hidden):
    bm = bmesh.new()
    bm.from_mesh(body.data)
    bm.verts.ensure_lookup_table()
    # Whole faces only, or the hole would reach past the hem.
    doomed = [f for f in bm.faces if all(hidden[v.index] for v in f.verts)]
    bmesh.ops.delete(bm, geom=doomed, context="FACES")
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    bm.to_mesh(body.data)
    bm.free()


def finish_head(body, name, head, covered, skull):
    """`head` comes from human.create_human; returns the new head's objects."""
    parts = refine_face.build_head(body, name, head["marks"], skull)
    texture = paint_body(body, name)
    co = positions(body.data)
    under_clothes = np.max([field(co) for field in covered], axis=0) > HEM_MARGIN
    _remove(body, under_clothes | _behind_face(body, parts[0]))
    finish(body, materials.skin("Skin", texture, BODY_NORMAL))
    return parts
