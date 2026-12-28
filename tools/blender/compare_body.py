"""Design sheet beside the front, side, 45 degree and back renders.

Run with a Python that has Pillow, after a build:
python3 tools/blender/compare_body.py <character> <output.png>
"""
import os
import sys

from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib.sheet import WORK_DIR  # noqa: E402

TILE = (496, 800)


def main():
    name, output = sys.argv[1:3]
    files = [f"{name}_ref_front", f"{name}_front", f"{name}_ref_side", f"{name}_side", f"{name}_angle", f"{name}_back"]
    sheet = Image.new("RGB", (TILE[0] * len(files), TILE[1]))
    for column, file in enumerate(files):
        tile = Image.open(os.path.join(WORK_DIR, f"{file}.png")).convert("RGB")
        sheet.paste(tile.resize(TILE, Image.LANCZOS), (column * TILE[0], 0))
    sheet.save(output)
    print("wrote", output)


if __name__ == "__main__":
    main()
