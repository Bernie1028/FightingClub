"""Reports the Blender version and any usable human base-mesh add-on.

Run: blender --background --python tools/blender/check_env.py
"""
import importlib.util
import os

import addon_utils
import bpy

KEYWORDS = ("mpfb", "makehuman", "mblab", "mb_lab", "mb-lab", "charmorph", "human")


def find_base_mesh_addons():
    return sorted(m.__name__ for m in addon_utils.modules() if any(k in m.__name__.lower() for k in KEYWORDS))


def main():
    print("ENV blender", bpy.app.version_string)
    print("ENV enabled", sorted(a.module for a in bpy.context.preferences.addons))
    print("ENV base_mesh_addons", find_base_mesh_addons())
    print("ENV extensions_dir", bpy.utils.user_resource("EXTENSIONS"))
    print("ENV online_access", bpy.app.online_access)
    for repo in bpy.context.preferences.extensions.repos:
        found = os.listdir(repo.directory) if os.path.isdir(repo.directory) else []
        print("ENV repo", repo.module, repo.directory, found)
    for module in ("numpy", "PIL", "scipy"):
        print("ENV module", module, importlib.util.find_spec(module) is not None)


if __name__ == "__main__":
    main()
