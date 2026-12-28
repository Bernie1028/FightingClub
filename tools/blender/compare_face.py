"""Side-by-side and 50% overlays of the rendered head and the design sheet.

Run with a Python that has Pillow, after a build:
python3 tools/blender/compare_face.py <character> [render prefix] [output.png]
"""
import os
import sys

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from lib.face_refs import FACES  # noqa: E402
from lib.sheet import WORK_DIR  # noqa: E402

TILE = 480


def crops(name):
    """Head close-ups of the design sheet, also kept in refs/."""
    ref = FACES[name]
    sheet = Image.open(os.path.join(HERE, "..", "..", ref["image"])).convert("RGB")
    out = {}
    for view in ("front", "side"):
        out[view] = sheet.crop(ref[f"{view}_box"]).resize((880, 880), Image.LANCZOS)
        os.makedirs(os.path.join(HERE, "refs"), exist_ok=True)
        out[view].save(os.path.join(HERE, "refs", f"{name}_{view}.png"))
    return out


def main():
    name = sys.argv[1]
    prefix = sys.argv[2] if len(sys.argv) > 2 else os.path.join(WORK_DIR, f"{name}_head")
    output = sys.argv[3] if len(sys.argv) > 3 else os.path.join(WORK_DIR, f"{name}_compare.png")
    reference = crops(name)
    tiles = []
    for view in ("front", "side"):
        render = Image.open(f"{prefix}_{view}.png").convert("RGB")
        tiles += [reference[view], render, Image.blend(reference[view], render, 0.5)]
    tiles.append(Image.open(f"{prefix}_angle.png").convert("RGB"))
    sheet = Image.new("RGB", (TILE * 4, TILE * 2), (120, 120, 120))
    for index, tile in enumerate(tiles):
        column, row = (index % 3, index // 3) if index < 6 else (3, 0)
        sheet.paste(tile.resize((TILE, TILE), Image.LANCZOS), (column * TILE, row * TILE))
    sheet.save(output)
    print("wrote", output)


if __name__ == "__main__":
    main()
