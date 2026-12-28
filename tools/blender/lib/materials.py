"""Procedural Principled BSDF materials, written so that every channel can be baked."""
import os

import bpy
import numpy as np

from .images import load_pixels, make_image

ASSETS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "assets")


def srgb(hex_color):
    """'#rrggbb' to linear RGBA."""
    channels = [int(hex_color[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return (*[c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in channels], 1.0)


class Nodes:
    """Small helper around one node tree."""

    def __init__(self, material):
        material.use_nodes = True
        self.tree = material.node_tree
        self.bsdf = next(n for n in self.tree.nodes if n.type == "BSDF_PRINCIPLED")

    def new(self, kind, **inputs):
        node = self.tree.nodes.new(kind)
        for key, value in inputs.items():
            node.inputs[key.replace("_", " ")].default_value = value
        return node

    def link(self, source, target):
        self.tree.links.new(source, target)

    def set(self, name, value):
        self.bsdf.inputs[name].default_value = value

    def mix(self, factor, a, b, blend="MIX"):
        node = self.tree.nodes.new("ShaderNodeMix")
        node.data_type = "RGBA"
        node.blend_type = blend
        for index, value in ((0, factor), (6, a), (7, b)):
            if isinstance(value, bpy.types.NodeSocket):
                self.link(value, node.inputs[index])
            else:
                node.inputs[index].default_value = value
        return node.outputs[2]

    def ramp(self, source, low, high):
        node = self.tree.nodes.new("ShaderNodeMapRange")
        node.inputs["From Min"].default_value = low
        node.inputs["From Max"].default_value = high
        self.link(source, node.inputs["Value"])
        return node.outputs["Result"]


def _bump(nodes, height, strength, distance, under=None):
    """`under` is a tangent space normal picture the bumps are added to."""
    bump = nodes.new("ShaderNodeBump")
    if under:
        picture, normal = nodes.new("ShaderNodeTexImage"), nodes.new("ShaderNodeNormalMap")
        picture.image = bpy.data.images.load(under)
        picture.image.colorspace_settings.name = "Non-Color"
        nodes.link(picture.outputs["Color"], normal.inputs["Color"])
        nodes.link(normal.outputs["Normal"], bump.inputs["Normal"])
    bump.inputs["Strength"].default_value = strength
    bump.inputs["Distance"].default_value = distance
    nodes.link(height, bump.inputs["Height"])
    nodes.link(bump.outputs["Normal"], nodes.bsdf.inputs["Normal"])


def _rough(nodes, source, low, high):
    node = nodes.tree.nodes.new("ShaderNodeMapRange")
    node.inputs["To Min"].default_value = low
    node.inputs["To Max"].default_value = high
    nodes.link(source, node.inputs["Value"])
    nodes.link(node.outputs["Result"], nodes.bsdf.inputs["Roughness"])


def silk(name, color, light, roughness=0.35):
    """Soft satin with broad folds of light."""
    material = bpy.data.materials.new(name)
    n = Nodes(material)
    coords = n.new("ShaderNodeTexCoord")
    folds = n.new("ShaderNodeTexNoise", Scale=5.0, Detail=1.0, Roughness=0.4, Distortion=0.3)
    n.link(coords.outputs["Object"], folds.inputs["Vector"])
    tone = n.mix(n.ramp(folds.outputs["Fac"], 0.25, 0.75), srgb(color), srgb(light))
    n.link(tone, n.bsdf.inputs["Base Color"])
    weave = n.new("ShaderNodeTexNoise", Scale=900.0, Detail=1.0)
    n.link(coords.outputs["Object"], weave.inputs["Vector"])
    _rough(n, weave.outputs["Fac"], roughness - 0.05, roughness + 0.07)
    _bump(n, weave.outputs["Fac"], 0.18, 0.0004)
    n.set("Sheen Weight", 0.4)
    n.set("Sheen Roughness", 0.35)
    material["kind"] = "cloth"
    return material


def leather(name, color, roughness=0.38, grain=330.0, wear=0.12):
    """Pebbled leather, a touch lighter on the worn parts."""
    material = bpy.data.materials.new(name)
    n = Nodes(material)
    coords = n.new("ShaderNodeTexCoord")
    cells = n.new("ShaderNodeTexVoronoi", Scale=grain)
    n.link(coords.outputs["Object"], cells.inputs["Vector"])
    patches = n.new("ShaderNodeTexNoise", Scale=26.0, Detail=4.0)
    n.link(coords.outputs["Object"], patches.inputs["Vector"])
    base = srgb(color)
    lighter = tuple(min(1, c * (1 + wear * 3) + wear * 0.03) for c in base[:3]) + (1,)
    n.link(n.mix(n.ramp(patches.outputs["Fac"], 0.42, 0.72), base, lighter), n.bsdf.inputs["Base Color"])
    _rough(n, patches.outputs["Fac"], roughness - 0.07, roughness + 0.08)
    _bump(n, cells.outputs["Distance"], 0.35, 0.0006)
    material["kind"] = "gear"
    return material


def canvas(name, color, roughness=0.7):
    """Matte woven cotton."""
    material = bpy.data.materials.new(name)
    n = Nodes(material)
    coords = n.new("ShaderNodeTexCoord")
    weave = n.new("ShaderNodeTexNoise", Scale=700.0, Detail=2.0)
    n.link(coords.outputs["Object"], weave.inputs["Vector"])
    base = srgb(color)
    darker = tuple(c * 0.8 for c in base[:3]) + (1,)
    n.link(n.mix(weave.outputs["Fac"], darker, base), n.bsdf.inputs["Base Color"])
    n.set("Roughness", roughness)
    _bump(n, weave.outputs["Fac"], 0.3, 0.0006)
    material["kind"] = "gear"
    return material


def metal(name, color, roughness=0.25):
    material = bpy.data.materials.new(name)
    n = Nodes(material)
    n.set("Base Color", srgb(color))
    n.set("Metallic", 0.9)
    n.set("Roughness", roughness)
    material["kind"] = "gear"
    return material


def hair(name, color):
    """The strand pattern is grey, so the game can recolour hair for mirror matches."""
    material = bpy.data.materials.new(name)
    n = Nodes(material)
    image = strand_image()
    texture = n.new("ShaderNodeTexImage")
    texture.image = image
    tint = n.mix(1.0, texture.outputs["Color"], srgb(color), "MULTIPLY")
    n.link(tint, n.bsdf.inputs["Base Color"])
    n.set("Roughness", 0.58)
    n.set("Specular IOR Level", 0.18)
    material["kind"] = "hair"
    return material


def strand_image():
    """The sample's painted strands as a grey picture around white, darker at root and tip."""
    existing = bpy.data.images.get("HairStrands")
    if existing:
        return existing
    pixels = load_pixels(os.path.join(ASSETS, "cc0_hair.png"))[::-1].copy()
    grey = pixels[..., :3].mean(axis=-1)
    low, high = np.percentile(grey, (2, 99.5))
    shade = 0.42 + 0.58 * np.clip((grey - low) / (high - low), 0, 1) ** 0.8
    pixels[..., :3], pixels[..., 3] = shade[..., None], 1
    image = make_image("HairStrands", pixels)
    image.pack()
    return image


def skin(name, path, normal):
    """Finished skin texture with pores; roughness stays between 0.45 and 0.52."""
    material = bpy.data.materials.new(name)
    n = Nodes(material)
    texture = n.new("ShaderNodeTexImage")
    texture.name = "SkinColor"
    texture.image = bpy.data.images.load(path)
    n.link(texture.outputs["Color"], n.bsdf.inputs["Base Color"])
    n.set("Subsurface Weight", 0.06)
    coords = n.new("ShaderNodeTexCoord")
    pores = n.new("ShaderNodeTexNoise", Scale=420.0, Detail=2.0)
    n.link(coords.outputs["Object"], pores.inputs["Vector"])
    _rough(n, pores.outputs["Fac"], 0.45, 0.52)
    _bump(n, pores.outputs["Fac"], 0.12, 0.0004, normal)
    material["kind"] = "skin"
    return material
