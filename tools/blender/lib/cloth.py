"""Garments cut from the body surface, thickened and bevelled as separate layers."""
import bmesh
import bpy
import numpy as np
from mathutils.bvhtree import BVHTree

EPSILON = 1e-6


def activate(obj):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj


def link(name, mesh):
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def apply_modifier(obj, kind, **settings):
    modifier = obj.modifiers.new(kind, kind)
    for key, value in settings.items():
        setattr(modifier, key, value)
    activate(obj)
    bpy.ops.object.modifier_apply(modifier=modifier.name)


def positions(mesh):
    co = np.empty(len(mesh.vertices) * 3)
    mesh.vertices.foreach_get("co", co)
    return co.reshape(-1, 3)


def set_positions(mesh, co):
    mesh.vertices.foreach_set("co", np.asarray(co, dtype=np.float32).ravel())
    mesh.update()


def normals(mesh):
    out = np.empty(len(mesh.vertices) * 3)
    mesh.vertex_normals.foreach_get("vector", out)
    return out.reshape(-1, 3)


def profile(z, points):
    """Piecewise linear lookup: `points` is [(z, value), ...] in rising z."""
    zs, values = zip(*points)
    return np.interp(z, zs, values)


def subdivided(body, levels=1):
    """Finer copy of the body that garments are cut from."""
    copy = link("ClothBase", body.data.copy())
    for group in body.vertex_groups:
        copy.vertex_groups.new(name=group.name)
    apply_modifier(copy, "SUBSURF", levels=levels)
    return copy


def drape(source, hem, crest, slack):
    """Copy whose front falls straight from the fullest line of the chest to the hem, as woven cloth does.

    `crest` is the height range that holds the fullest line, `slack` the gap left at the hem.
    """
    obj = link(f"{source.name}Draped", source.data.copy())
    for group in source.vertex_groups:
        obj.vertex_groups.new(name=group.name)
    co = positions(obj.data)
    front = co[(co[:, 1] < 0) & (co[:, 2] > hem - 0.02) & (co[:, 2] < crest[1])]
    columns, full, low = [], [], []
    for x in np.linspace(-0.13, 0.13, 53):
        near = front[np.abs(front[:, 0] - x) < 0.012]
        band, edge = near[near[:, 2] > crest[0]], near[np.abs(near[:, 2] - hem) < 0.02]
        # Beside the waist there is no hem to fall to; the nearest column counts there.
        if len(band) and len(edge):
            columns.append(x)
            full.append(band[np.argmin(band[:, 1])][1:])
            low.append(edge[:, 1].min() - slack)
    full = np.array(full)
    top_y, top_z, low_y = (np.interp(co[:, 0], columns, v) for v in (full[:, 0], full[:, 1], low))
    t = np.clip((co[:, 2] - hem) / (top_z - hem), 0, 1)
    line = low_y + (top_y - low_y) * t ** 0.8
    fade = lambda v: np.clip(v, 0, 1) ** 2 * (3 - 2 * np.clip(v, 0, 1))
    # Eases out at the flanks and below the hem, or the edge would tear into steps.
    share = fade((0.135 - np.abs(co[:, 0])) / 0.05) * fade((0.01 - co[:, 1]) / 0.05) * fade((co[:, 2] - hem + 0.08) / 0.05)
    push = np.where(co[:, 2] < top_z, np.minimum(0, line - co[:, 1]) * share, 0)
    edges = _neighbours(obj.data)
    degree = np.maximum(1, np.bincount(edges.ravel(), minlength=len(co)))
    for _ in range(12):
        total = np.zeros(len(co))
        np.add.at(total, edges[:, 0], push[edges[:, 1]])
        np.add.at(total, edges[:, 1], push[edges[:, 0]])
        push = (push + total / degree) / 2
    co[:, 1] += push
    set_positions(obj.data, co)
    return obj


def cut(source, inside, name):
    """Keeps the part of `source` where inside(xyz) > 0, with a clean edge along the zero line.

    `inside` may be a list. The lines are then cut one after another, which keeps bands that are
    narrower than the mesh whole and gives sharp corners.
    """
    obj = source.copy()
    obj.data = source.data.copy()
    obj.name = name
    bpy.context.scene.collection.objects.link(obj)
    for field in inside if isinstance(inside, (list, tuple)) else [inside]:
        _cut_once(obj, field)
    return obj


def _cut_once(obj, inside):
    values = inside(positions(obj.data))
    if not (values > 0).any():
        raise ValueError(f"{obj.name} would be empty: the cut never reaches its source (max {values.max():.4f})")
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.verts.ensure_lookup_table()
    layer = bm.verts.layers.float.new("cut")
    for v, value in zip(bm.verts, values):
        v[layer] = float(value) if abs(value) > EPSILON else EPSILON
    seam = []
    for edge in [e for e in bm.edges if (e.verts[0][layer] > 0) != (e.verts[1][layer] > 0)]:
        a, b = edge.verts
        t = min(0.98, max(0.02, a[layer] / (a[layer] - b[layer])))
        _, fresh = bmesh.utils.edge_split(edge, a, t)
        fresh[layer] = 0.0
        seam.append(fresh)
    bmesh.ops.connect_verts(bm, verts=seam)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v[layer] < 0], context="VERTS")
    loose = [v for v in bm.verts if not v.link_faces]
    bmesh.ops.delete(bm, geom=loose, context="VERTS")
    bm.verts.layers.float.remove(layer)
    bm.to_mesh(obj.data)
    bm.free()


def bvh_of(obj):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    tree = BVHTree.FromBMesh(bm)
    bm.free()
    return tree


def _neighbours(mesh):
    edges = np.empty(len(mesh.edges) * 2, dtype=np.int64)
    mesh.edges.foreach_get("vertices", edges)
    return edges.reshape(-1, 2)


def boundary_vertices(mesh):
    counts = {}
    for polygon in mesh.polygons:
        for key in polygon.edge_keys:
            counts[key] = counts.get(key, 0) + 1
    return np.array(sorted({v for key, n in counts.items() if n == 1 for v in key}), dtype=np.int64)


def relax(obj, iterations, strength=0.5, keep_boundary=True):
    """Laplacian smoothing, so cloth spans hollows instead of following every contour."""
    mesh = obj.data
    edges = _neighbours(mesh)
    co = positions(mesh)
    fixed = boundary_vertices(mesh) if keep_boundary else np.array([], dtype=np.int64)
    degree = np.maximum(1, np.bincount(edges.ravel(), minlength=len(co)))[:, None]
    for _ in range(iterations):
        total = np.zeros_like(co)
        np.add.at(total, edges[:, 0], co[edges[:, 1]])
        np.add.at(total, edges[:, 1], co[edges[:, 0]])
        moved = co + (total / degree - co) * strength
        moved[fixed] = co[fixed]
        co = moved
    set_positions(mesh, co)


def keep_outside(obj, tree, clearance):
    """Pushes vertices that ended up under the skin back out."""
    co = positions(obj.data)
    for i, p in enumerate(co):
        hit, normal, _, _ = tree.find_nearest(p)
        if hit is None:
            continue
        depth = (p[0] - hit.x) * normal.x + (p[1] - hit.y) * normal.y + (p[2] - hit.z) * normal.z
        if depth < clearance:
            co[i] = np.array(hit) + np.array(normal) * clearance
    set_positions(obj.data, co)


def inflate(obj, amount):
    """`amount` is a number or a function of xyz."""
    co = positions(obj.data)
    offset = amount(co)[:, None] if callable(amount) else amount
    set_positions(obj.data, co + normals(obj.data) * offset)


def _drop_hidden_lining(obj, outer_count, depth):
    """The inside of a garment is only ever seen near its hems."""
    mesh = obj.data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bm.faces.ensure_lookup_table()
    rim = {f for f in bm.faces if f.material_index == 1}
    lining = {f for f in bm.faces if f.index >= outer_count and f not in rim}
    near = set(rim)
    for _ in range(depth):
        near |= {g for f in near for e in f.edges for g in e.link_faces}
    bmesh.ops.delete(bm, geom=[f for f in lining if f not in near], context="FACES")
    for f in bm.faces:
        f.material_index = 0
    bm.to_mesh(mesh)
    bm.free()


def thicken(obj, thickness, bevel=0.0012, lining=1):
    """Solidify outward and bevel the hems."""
    faces = len(obj.data.polygons)
    obj.data.materials.clear()
    for _ in range(2):
        obj.data.materials.append(None)
    obj.data.polygons.foreach_set("material_index", np.zeros(faces, dtype=np.int32))
    apply_modifier(obj, "SOLIDIFY", thickness=thickness, offset=1.0, use_even_offset=False, material_offset_rim=1)
    _drop_hidden_lining(obj, faces, lining)
    obj.data.materials.clear()
    if bevel:
        apply_modifier(obj, "BEVEL", width=bevel, segments=1, limit_method="ANGLE", angle_limit=1.0)


def finish(obj, material):
    obj.data.materials.clear()
    obj.data.materials.append(material)
    obj.data.polygons.foreach_set("material_index", np.zeros(len(obj.data.polygons), dtype=np.int32))
    obj.data.polygons.foreach_set("use_smooth", np.ones(len(obj.data.polygons), dtype=bool))
    obj.data.update()
    return obj


def garment(source, tree, inside, name, material, offset=0.004, thickness=0.003, smoothing=0, bevel=0.0012):
    """Duplicate, fit, solidify, bevel."""
    obj = cut(source, inside, name)
    inflate(obj, offset)
    if smoothing:
        for _ in range(3):
            relax(obj, smoothing)
            keep_outside(obj, tree, offset * 0.8)
        relax(obj, 2)
    thicken(obj, thickness, bevel)
    return finish(obj, material)


def level_hem(obj, height):
    """Straightens a hem that thickening pushed below its line."""
    co = positions(obj.data)
    co[:, 2] = np.maximum(co[:, 2], height)
    set_positions(obj.data, co)


def bind_rigid(obj, bone):
    obj.vertex_groups.clear()
    group = obj.vertex_groups.new(name=bone)
    group.add(range(len(obj.data.vertices)), 1.0, "REPLACE")


def bind_like(obj, body):
    """Copies skin weights from the nearest point of the body."""
    obj.vertex_groups.clear()
    activate(obj)
    body.select_set(True)
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.data_transfer(
        data_type="VGROUP_WEIGHTS", vert_mapping="POLYINTERP_NEAREST",
        layers_select_src="ALL", layers_select_dst="NAME", mix_mode="REPLACE",
    )


def join(objects, name):
    activate(objects[0])
    for obj in objects:
        obj.select_set(True)
    bpy.ops.object.join()
    objects[0].name = name
    return objects[0]
