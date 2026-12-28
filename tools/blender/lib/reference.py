"""Shows the design sheet behind the model when the working .blend is opened."""
import math
import os

import bpy

from .face_refs import FACES, height, sideways
from .sheet import WORK_DIR

REFS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "refs")


def _empty(name, path, centre, size, turn):
    if not os.path.exists(path):
        raise SystemExit(f"Missing {path}. Run crop_reference.py first (see tools/blender/README.md).")
    empty = bpy.data.objects.new(name, None)
    empty.empty_display_type = "IMAGE"
    empty.data = bpy.data.images.load(path)
    empty.empty_display_size = size
    empty.empty_image_side = "FRONT"
    empty.empty_image_depth = "BACK"
    empty.color[3] = 0.5
    empty.use_empty_image_alpha = True
    empty.location = centre
    empty.rotation_euler = (math.pi / 2, 0, turn)
    empty.hide_render = True
    bpy.context.scene.collection.objects.link(empty)


def add_head_references(name, nose_y):
    """Orthographic front and side close-ups, in metres, lined up with the model."""
    ref = FACES[name]
    left, top, right, bottom = ref["front_box"]
    size = (bottom - top) * ref["scale"]
    middle = height(ref, (top + bottom) / 2)
    _empty("RefFront", os.path.join(REFS, f"{name}_front.png"), (sideways(ref, (left + right) / 2), 0.4, middle), size, 0)
    left, top, right, bottom = ref["side_box"]
    middle = height(ref, (top + bottom) / 2 - ref["side_drop"])
    ahead = (left + right) / 2 - ref["profile"]["tip"][0]
    _empty("RefSide", os.path.join(REFS, f"{name}_side.png"), (0.4, nose_y - ahead * ref["scale"], middle), size, -math.pi / 2)


def save_working_file(name):
    nose = min(v.co.y for v in bpy.data.objects["HeadSkin"].data.vertices if abs(v.co.z - height(FACES[name], FACES[name]["nose"]["tip"][1])) < 0.006)
    add_head_references(name, nose)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(WORK_DIR, f"{name}.blend"))
