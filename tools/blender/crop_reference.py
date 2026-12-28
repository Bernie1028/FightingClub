"""Cuts the front and side views out of the design sheets and scales them to metres.

Run with a normal Python that has Pillow: python3 tools/blender/crop_reference.py
Every output is SHEET_PX_PER_M pixels per metre, with the soles on a fixed line.
"""
import os
import sys

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from lib.sheet import FLOOR_PX, REFERENCE, SHEET_PX_PER_M, SHEET_SIZE, WORK_DIR  # noqa: E402


def crop_view(image, view, height_m):
    x0, x1, crown, sole, axis = view
    scale = height_m * SHEET_PX_PER_M / (sole - crown)
    part = image.crop((x0, 0, x1, image.height))
    part = part.resize((round(part.width * scale), round(part.height * scale)), Image.LANCZOS)
    background = image.getpixel((x0 + 2, 40))
    sheet = Image.new("RGB", SHEET_SIZE, background)
    left = round(SHEET_SIZE[0] / 2 - (axis - x0) * scale)
    top = round(SHEET_SIZE[1] - FLOOR_PX - sole * scale)
    sheet.paste(part, (left, top))
    return sheet


def main():
    os.makedirs(WORK_DIR, exist_ok=True)
    for name, ref in REFERENCE.items():
        image = Image.open(os.path.join(HERE, "..", "..", ref["image"])).convert("RGB")
        for view in ("front", "side"):
            out = os.path.join(WORK_DIR, f"{name}_ref_{view}.png")
            crop_view(image, ref[view], ref["height"]).save(out)
            print("wrote", out)


if __name__ == "__main__":
    main()
