# 角色模型建置（Blender）

`public/models/` 的兩個 `.glb` 由這裡的腳本產生，不需要手動操作 Blender。

## 第一次設定

1. 安裝 Blender 5.3，並讓 `blender` 可以在終端機執行。
2. 安裝 [MPFB](https://static.makehumancommunity.org/mpfb.html) 2.0.18 擴充套件，再用它載入素材包 `makehuman_system_assets_cc0.zip`。
3. 準備有 Pillow 的 `python3`。

用 `check_env.py` 檢查環境：

```bash
blender --background --python tools/blender/check_env.py
```

## 重新產生

```bash
tools/blender/build_all.sh
```

這會同時建置兩位角色，重新算繪匯出的 `.glb`，並更新 `docs/models/` 的對照圖。中間檔案放在 `~/tmp/fc_models`，可用環境變數 `FIGHTER_WORK_DIR` 改位置。

只想快速看造型時，加上 `--draft`。它只輸出預覽圖，不烘焙也不匯出：

```bash
blender --background --python tools/blender/build_ao.py -- --draft
```

## 流程

| 步驟 | 檔案 |
|---|---|
| 骨架：以 MPFB 女性基礎網格量測關節位置，並保留耳朵與後腦 | `lib/human.py`、`lib/rig.py` |
| 身體：把 CC0 日系素體貼合骨架，在脖子與頭部接合 | `lib/anime_body.py` |
| 量測：讓基礎頭部貼合設定圖的臉部標記點 | `lib/face_fit.py`、`lib/face_refs.py` |
| 換頭：把 CC0 日系頭部變形到同一組標記點 | `lib/head_shape.py`、`refine_face.py` |
| 膚色：投影設定圖的臉部色彩，統一全身膚色 | `lib/face_paint.py` |
| 頭髮：把樣本的髮束沿各角色的曲線彎折 | `lib/hair.py`、`lib/shapes.py` |
| 服裝與配件 | `build_ao.py`、`build_scarlett.py`、`lib/cloth.py`、`lib/gear.py` |
| 烘焙貼圖與匯出 | `lib/bake.py`、`lib/export.py` |

調整外觀時：身材比例改建置腳本開頭的 `ANIME`，骨架與關節高度改 `BODY`，髮型改 `HAIR`，五官位置改 `lib/face_refs.py`。

材質的 `kind`（`skin`、`hair`、`cloth`、`gear`、`face`）會寫進 `.glb`，遊戲依此決定著色方式。`HairTail_01` 這類「名稱_兩位數」的骨骼由遊戲的次級物理驅動。

## 素材來源與授權

| 素材 | 授權 | 用途 |
|---|---|---|
| MPFB 2.0.18 | GPLv3（只作為工具，未收入本專案） | 產生骨架與量測用的基礎網格 |
| SiroinoSotai v1.0（しろいの / Siroino Works） | CC0 1.0（標誌除外，本專案未使用標誌） | 脖子以下的身體網格、權重與法線貼圖 |
| VRoid `HairSample_Female.vrm` | CC0（檔案內嵌的授權欄位） | 頭部網格、睫毛與眼線遮罩、髮束形狀與髮絲紋理 |
| `images/` 的設定圖 | 本專案 | 五官位置、臉部與腹部色彩 |

`assets/` 只收錄 VRM 樣本中需要的頭部與髮束資料，沒有使用它的身體、服裝或其貼圖。樣本取自 [madjin/vrm-samples](https://github.com/madjin/vrm-samples/blob/e16eb187100149a315ad92c3c9968f1d5baa6c7d/vroid/beta/HairSample_Female.vrm)，SHA-256 為 `adfd242317aaabc773f31f7fff7b013979fbb5baa47e97427a78913d9cb4e979`。

要重新擷取時，下載該檔並把副檔名改成 `.glb`：

```bash
blender --background --python tools/blender/extract_head.py -- HairSample_Female.glb
```

身體取自 [SiroinoSotai](https://booth.pm/ja/items/8268676) 的 `SiroinoSotai_1.0.zip`，SHA-256 為 `c4ec2093659a75ca0c69ff18bed15ccd5f9d1a87136eded2d6c47bed63321c0a`。`assets/` 只收錄網格、權重與縮小的法線貼圖。要重新擷取時，解壓縮後執行：

```bash
blender --background --disable-autoexec SiroinoSotai.blend --python tools/blender/extract_body.py -- SiroinoSotaiNormal_PC_2k.png
```
