"""Layout shared by the reference crops and the Blender previews, so both line up."""
import os

WORK_DIR = os.environ.get("FIGHTER_WORK_DIR", os.path.expanduser("~/tmp/fc_models"))

SHEET_PX_PER_M = 520
SHEET_SIZE = (620, 1000)
# Pixels between the bottom edge and the soles.
FLOOR_PX = 40

# Per view: x range on the sheet, crown and sole rows (without the bun), and the body axis column.
REFERENCE = {
    "ao_kannazuki": {
        "image": "images/ao_kannazuki_final.png",
        "height": 1.62,
        "front": (32, 306, 203, 995, 170),
        "side": (306, 512, 203, 990, 415),
    },
    "scarlett_walker": {
        "image": "images/scarlett_walker_final.png",
        "height": 1.73,
        "front": (30, 326, 140, 1052, 181),
        "side": (320, 520, 140, 1052, 416),
    },
}
