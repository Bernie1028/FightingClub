"""Turns procedural materials into baked textures that glTF can carry."""
import os

import bpy
import numpy as np

from . import materials
from .cloth import apply_modifier, positions
from .shapes import activate
from .sheet import WORK_DIR

ATLAS = 2048
MARGIN = 6


def _save(image, name, opaque=True, quality=88):
    """Writes the picture to disk and returns it reloaded, as JPEG unless it needs alpha."""
    kind, ending = ("JPEG", "jpg") if opaque else ("PNG", "png")
    path = os.path.join(WORK_DIR, f"{name}.{ending}")
    space = image.colorspace_settings.name
    image.filepath_raw, image.file_format = path, kind
    image.save(quality=quality)
    bpy.data.images.remove(image)
    fresh = bpy.data.images.load(path)
    fresh.colorspace_settings.name = space
    return fresh


def _output(material):
    return next(n for n in material.node_tree.nodes if n.type == "OUTPUT_MATERIAL")


def _channel(tree, socket):
    """Socket that delivers an input's value, linked or not."""
    if socket.is_linked:
        return socket.links[0].from_socket
    if socket.type == "RGBA":
        node = tree.nodes.new("ShaderNodeRGB")
        node.outputs[0].default_value = socket.default_value
    else:
        node = tree.nodes.new("ShaderNodeValue")
        node.outputs[0].default_value = socket.default_value
    return node.outputs[0]


def _emit(material, what):
    """Shows one channel as light, which bakes exactly; returns a function that restores the look."""
    nodes = materials.Nodes(material)
    tree = nodes.tree
    before = {n.name for n in tree.nodes}
    emission = tree.nodes.new("ShaderNodeEmission")
    if what == "color":
        tree.links.new(_channel(tree, nodes.bsdf.inputs["Base Color"]), emission.inputs["Color"])
    else:
        # glTF order: red free, green roughness, blue metallic.
        combine = tree.nodes.new("ShaderNodeCombineColor")
        combine.inputs["Red"].default_value = 1.0
        tree.links.new(_channel(tree, nodes.bsdf.inputs["Roughness"]), combine.inputs["Green"])
        tree.links.new(_channel(tree, nodes.bsdf.inputs["Metallic"]), combine.inputs["Blue"])
        tree.links.new(combine.outputs[0], emission.inputs["Color"])
    surface = _output(material).inputs["Surface"]
    tree.links.new(emission.outputs[0], surface)

    def restore():
        tree.links.new(nodes.bsdf.outputs[0], surface)
        for node in [n for n in tree.nodes if n.name not in before]:
            tree.nodes.remove(node)

    return restore


def _bake(obj, image, kind, samples):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = samples
    scene.cycles.use_denoising = False
    targets = []
    for slot in obj.material_slots:
        tree = slot.material.node_tree
        node = tree.nodes.new("ShaderNodeTexImage")
        node.image = image
        tree.nodes.active = node
        targets.append((tree, node))
    activate(obj)
    bpy.ops.object.bake(type=kind, margin=MARGIN, use_clear=True)
    for tree, node in targets:
        tree.nodes.remove(node)


def _new_image(name, size, data):
    image = bpy.data.images.new(name, size, size, alpha=False)
    if data:
        image.colorspace_settings.name = "Non-Color"
    return image


def bake_channels(obj, name, size=ATLAS, channels=("color", "orm", "normal")):
    """Bakes the object's materials into one set of pictures over its active UV map."""
    result = {}
    unique = {slot.material for slot in obj.material_slots}
    for channel in channels:
        image = _new_image(f"{name}_{channel}", size, channel != "color")
        if channel == "normal":
            _bake(obj, image, "NORMAL", 4)
        else:
            undo = [_emit(material, channel) for material in unique]
            _bake(obj, image, "EMIT", 2)
            for restore in undo:
                restore()
        result[channel] = _save(image, f"{name}_{channel}", quality=72 if channel == "orm" else 88)
    return result


def textured(name, maps, kind, **settings):
    """Principled material that reads baked pictures, in the layout the glTF exporter recognises."""
    material = bpy.data.materials.new(name)
    n = materials.Nodes(material)

    def picture(image):
        node = n.new("ShaderNodeTexImage")
        node.image = image
        return node

    n.link(picture(maps["color"]).outputs["Color"], n.bsdf.inputs["Base Color"])
    if "orm" in maps:
        split = n.new("ShaderNodeSeparateColor")
        n.link(picture(maps["orm"]).outputs["Color"], split.inputs[0])
        n.link(split.outputs["Green"], n.bsdf.inputs["Roughness"])
        n.link(split.outputs["Blue"], n.bsdf.inputs["Metallic"])
    if "normal" in maps:
        normal = n.new("ShaderNodeNormalMap")
        n.link(picture(maps["normal"]).outputs["Color"], normal.inputs["Color"])
        n.link(normal.outputs[0], n.bsdf.inputs["Normal"])
    for key, value in settings.items():
        n.set(key.replace("_", " "), value)
    material["kind"] = kind
    return material


def unwrap(obj):
    """One fresh atlas for everything in the object."""
    layers = obj.data.uv_layers
    while layers:
        layers.remove(layers[0])
    layers.new(name="Atlas")
    activate(obj)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=0.002, area_weight=0.6)
    bpy.ops.object.mode_set(mode="OBJECT")


def bake_atlas(obj, name, kind, **settings):
    unwrap(obj)
    maps = bake_channels(obj, name)
    obj.data.materials.clear()
    obj.data.materials.append(textured(name, maps, kind, **settings))
    obj.data.polygons.foreach_set("material_index", np.zeros(len(obj.data.polygons), dtype=np.int32))


def simplify(obj, ratio):
    apply_modifier(obj, "DECIMATE", ratio=ratio, use_collapse_triangulate=True)


def bake_skin(body, name):
    """Colour, pores and roughness of the skin that is really visible; the rest becomes one flat tone."""
    from .face_paint import covered_texels
    maps = bake_channels(body, f"{name}_skin", channels=("orm", "normal"), size=ATLAS // 2)
    source = next(n.image for n in body.active_material.node_tree.nodes if n.type == "TEX_IMAGE")
    size = source.size[0]
    pixels = np.empty(size * size * 4, dtype=np.float32)
    source.pixels.foreach_get(pixels)
    pixels = pixels.reshape(size, size, 4)
    seen = covered_texels(body, size, np.ones(len(positions(body.data)), dtype=bool))
    # A few more pixels, so mipmaps do not bleed the flat tone into the edges.
    for _ in range(MARGIN):
        seen = seen | np.roll(seen, 1, 0) | np.roll(seen, -1, 0) | np.roll(seen, 1, 1) | np.roll(seen, -1, 1)
    pixels[~seen] = [*np.median(pixels[seen][:, :3], axis=0), 1]
    image = bpy.data.images.new(f"{name}_skin_color", size, size, alpha=False)
    image.pixels.foreach_set(pixels.ravel())
    maps["color"] = _save(image, f"{name}_skin_color")
    body.active_material.name = "SkinSource"
    body.data.materials.clear()
    body.data.materials.append(textured("Skin", maps, "skin"))
