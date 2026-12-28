#!/bin/bash
# Builds both characters, re-renders the finished .glb files and refreshes the previews in docs/models/.
# Needs Blender on the PATH and a python3 with Pillow. See README.md for the one-time setup.
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/../.." && pwd)"
export FIGHTER_WORK_DIR="${FIGHTER_WORK_DIR:-$HOME/tmp/fc_models}"
mkdir -p "$FIGHTER_WORK_DIR" "$root/docs/models"

python3 "$here/crop_reference.py"

build() {
  local name="$1" script="$2" short="$3"
  local model="$root/public/models/$name.glb" renders="$FIGHTER_WORK_DIR/$name"
  blender --background --python-exit-code 1 --python "$here/$script" || return 1
  blender --background --python-exit-code 1 --python "$here/render_preview.py" -- "$model" "$renders" "$name" || return 1
  python3 "$here/compare_face.py" "$name" "${renders}_head" "$root/docs/models/preview_${short}_face_compare.png" || return 1
  python3 "$here/compare_body.py" "$name" "$root/docs/models/preview_${short}_body.png"
}

build ao_kannazuki build_ao.py ao > "$FIGHTER_WORK_DIR/ao.log" 2>&1 & ao=$!
build scarlett_walker build_scarlett.py scarlett > "$FIGHTER_WORK_DIR/scarlett.log" 2>&1 & scarlett=$!
failed=0
wait "$ao" || { echo "Ao failed, see $FIGHTER_WORK_DIR/ao.log" >&2; failed=1; }
wait "$scarlett" || { echo "Scarlett failed, see $FIGHTER_WORK_DIR/scarlett.log" >&2; failed=1; }
[ "$failed" -eq 0 ] && ls -l "$root/public/models" "$root/docs/models"
exit "$failed"
