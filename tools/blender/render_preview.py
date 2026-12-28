"""Renders front, side and 45 degree previews of a .glb, .blend or the current scene.

Run: blender --background --python tools/blender/render_preview.py -- <file.glb> <output prefix> <character>
"""
import math
import os
import sys

import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib.face_refs import FACES, height  # noqa: E402
from lib.sheet import FLOOR_PX, SHEET_PX_PER_M, SHEET_SIZE  # noqa: E402

VIEWS = {"front": 0, "side": -90, "angle": -40, "back": 180}
# Leg spread that matches the design sheets.
LEG_SPREAD = 0.075


def aim(rig, bone_name, direction):
    """Turns a pose bone so it points along `direction` in armature space."""
    bpy.context.view_layer.update()
    bone = rig.pose.bones[bone_name]
    turn = bone.vector.normalized().rotation_difference(Vector(direction).normalized())
    pivot = Matrix.Translation(bone.head)
    bone.matrix = pivot @ turn.to_matrix().to_4x4() @ pivot.inverted() @ bone.matrix


def pose_like_reference(rig):
    """Arms hanging slightly away from the body, legs a hip's width apart."""
    for side, s in (("Left", 1), ("Right", -1)):
        aim(rig, f"{side}Arm", (0.24 * s, 0.03, -1))
        aim(rig, f"{side}ForeArm", (0.16 * s, -0.14, -1))
        aim(rig, f"{side}Hand", (0.02 * s, -0.1, -1))
        aim(rig, f"{side}UpLeg", (LEG_SPREAD * s, -0.02, -1))
        aim(rig, f"{side}Leg", (LEG_SPREAD * s, 0.05, -1))
    bpy.context.view_layer.update()


def add_light(name, kind, location, energy, color=(1, 1, 1), size=2.0):
    data = bpy.data.lights.new(name, kind)
    data.energy = energy
    data.color = color
    if kind == "AREA":
        data.size = size
    light = bpy.data.objects.new(name, data)
    light.location = location
    light.rotation_euler = (Vector((0, 0, 1)) - Vector(location)).to_track_quat("-Z", "Y").to_euler()
    bpy.context.collection.objects.link(light)
    return light


def studio(parent):
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.eevee.taa_render_samples = 32
    scene.view_settings.view_transform = "Standard"
    scene.render.film_transparent = False
    world = bpy.data.worlds.new("Studio")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.62, 0.62, 0.63, 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.62
    scene.world = world
    for args in (("Key", "AREA", (-1.8, -3, 3), 62), ("Fill", "AREA", (2.6, -2.4, 1.4), 20), ("Rim", "AREA", (0.8, 3, 2.6), 60)):
        add_light(*args).parent = parent


def shoot(prefix, views=VIEWS, target=None, span=None, size=SHEET_SIZE, pan=None):
    """Orthographic pictures at the same scale and floor line as the reference crops."""
    scene = bpy.context.scene
    turntable = bpy.data.objects.new("Turntable", None)
    scene.collection.objects.link(turntable)
    studio(turntable)
    camera = bpy.data.objects.new("Camera", bpy.data.cameras.new("Camera"))
    scene.collection.objects.link(camera)
    camera.parent = turntable
    camera.data.type = "ORTHO"
    tall = span or size[1] / SHEET_PX_PER_M
    camera.data.ortho_scale = tall * max(1, size[0] / size[1])
    middle = target if target is not None else tall / 2 - FLOOR_PX / SHEET_PX_PER_M
    camera.location = (0, -5, middle)
    camera.rotation_euler = (math.pi / 2, 0, 0)
    scene.camera = camera
    scene.render.resolution_x, scene.render.resolution_y = size
    written = []
    for name in views:
        turntable.rotation_euler = (0, 0, math.radians(VIEWS.get(name, 0)))
        camera.location.x = (pan or {}).get(name, 0)
        scene.render.filepath = f"{prefix}_{name}.png"
        bpy.ops.render.render(write_still=True)
        written.append(scene.render.filepath)
    return written


def _nose_depth(z):
    """Foremost skin at the height of the nose tip, as distance toward the viewer."""
    skin = bpy.data.objects["HeadSkin"]
    return max(-(skin.matrix_world @ v.co).y for v in skin.data.vertices if abs(v.co.z - z) < 0.006)


def shoot_head(prefix, name):
    """Head close-ups framed exactly like the design sheet's crops, for compare_face.py."""
    ref = FACES[name]
    _, top, _, bottom = ref["front_box"]
    left, _, right, _ = ref["side_box"]
    ahead = (left + right) / 2 - ref["profile"]["tip"][0]
    pan = {"side": _nose_depth(height(ref, ref["nose"]["tip"][1])) + ahead * ref["scale"], "angle": 0.05}
    shoot(prefix, ("front", "side", "angle"), target=height(ref, (top + bottom) / 2), span=(bottom - top) * ref["scale"], size=(880, 880), pan=pan)


def preview(rig, prefix, name):
    pose_like_reference(rig)
    shoot(prefix)
    shoot(prefix + "_torso", ("front", "angle"), target=FACES[name]["scale"] * 610, span=0.5, size=(800, 800))
    shoot_head(prefix + "_head", name)


def main():
    source, prefix, name = sys.argv[sys.argv.index("--") + 1:][:3]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=source)
    rig = next(o for o in bpy.context.scene.objects if o.type == "ARMATURE")
    for obj in bpy.context.scene.objects:
        if obj.type == "MESH" and obj.name.startswith("Icosphere"):
            obj.hide_render = True
    preview(rig, prefix, name)


if __name__ == "__main__":
    main()
