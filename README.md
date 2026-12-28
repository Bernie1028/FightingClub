# 月夜紅蓮閣 Moonlit Crimson Fight

瀏覽器上的 3D 格鬥遊戲。使用 TypeScript、Three.js、React 與 Vite。角色模型、場景、音效和配樂全部由程式產生，不需要下載任何素材。

戰鬥數值直接讀取 `data/moves_data.json` 與 `data/stage_data.json`。架構與規則解讀見 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)。

## 本機啟動

需要 Node.js 22 以上。

```bash
npm install
```

```bash
npm run dev
```

開啟終端機顯示的網址（預設 http://localhost:5173）。

| 指令 | 用途 |
| :--- | :--- |
| `npm run typecheck` | TypeScript 檢查 |
| `npm test` | 戰鬥規則、輸入、音效對應等測試 |
| `npm run coverage` | 測試覆蓋率 |
| `npm run build` | 產生 `dist/` |
| `npm run preview` | 預覽 `dist/` |

## 部署到 GitHub Pages

1. 在 GitHub 建立 repository，並把 `main` 推上去。
2. 到 repository 的 **Settings → Pages**，在 **Build and deployment** 的 **Source** 選 **GitHub Actions**。
3. 到 **Actions** 頁籤，選 **Deploy to GitHub Pages**，按 **Run workflow**。之後每次推送到 `main` 都會自動部署。
4. 完成後，網址是 `https://<帳號>.github.io/<repository>/`。

第一次推送時如果還沒做第 2 步，部署會失敗；設定好再重跑即可。資源都使用相對路徑，repository 改名不必修改設定。

## 操作

### 鍵盤

| 動作 | 單人／練習 | 雙人 1P | 雙人 2P |
| :--- | :--- | :--- | :--- |
| 移動、蹲下 | `W A S D` 或方向鍵 | `W A S D` | 方向鍵 |
| P 拳 | `J` | `F` | `K` 或 `Num 1` |
| K 踢 | `K` | `G` | `L` 或 `Num 2` |
| H 防禦・反擊 | `L` | `H` | `;` 或 `Num 3` |
| T 投技 | `I` | `T` | `O` 或 `Num 5` |
| P+K 重擊 | `U` | `R` | `P` 或 `Num 6` |
| 橫移 | `Space` | `V` | `/` 或 `Num 0` |

### 手把（Xbox／PlayStation）

| 動作 | 按鍵 |
| :--- | :--- |
| 移動 | 左類比或十字鍵 |
| P／K／H／T | X・□／Y・△／A・✕／B・○ |
| P+K | RB・R1 或 RT・R2 |
| 橫移 | LB・L1 或 LT・L2 |
| 暫停 | Start・Options |

雙人模式只接一支手把時，手把給 2P 使用；接兩支則各用一支。

### 對戰中的面板

| 鍵盤 | 手把 | 功能 |
| :--- | :--- | :--- |
| `1` | Select | 招式表 |
| `2` | L3 | 即時幀數與實測幀差 |
| `3` | R3 | Hitbox／Hurtbox 判定框 |
| `4` | — | 按鍵說明 |
| `Esc` | Start | 暫停、完整幀數表、設定 |

### 規則重點

- 打擊 ＞ 投技 ＞ 反擊 ＞ 打擊。
- 反擊技要對上打點：`後上＋H` 接上段，`後＋H` 或 `前＋H` 接中段，`後下＋H` 接下段。
- 按住 `H` 防禦，蹲下時防下段。暈眩時不能防禦，但可以用反擊技脫身。
- 連按兩下前或後會衝刺或後撤，連按兩下上或下也能橫移。
- 把對手打進可破壞的欄杆會墜落到下層庭院（+18，落地再 +12）。

## 畫質

在「設定」或暫停選單切換，立即生效並會記住。

| | 低 | 中 | 高（預設） |
| :--- | :--- | :--- | :--- |
| 像素上限 | 100 萬 | 170 萬 | 240 萬 |
| 裝置像素比上限 | 1 | 1.5 | 2 |
| 陰影貼圖 | 1024 | 2048 | 4096 |
| 抗鋸齒 | FXAA | FXAA＋MSAA 2× | FXAA＋MSAA 4× |
| 泛光、地板倒影 | 關 | 開（倒影 512） | 開（倒影 1024） |
| 清漆與絲綢光澤 | 關 | 開 | 開 |
| 粒子數量 | 50% | 80% | 100% |

持續低於約 50 FPS 時，遊戲會自動降低解析度，順暢後再調回來。仍然不順時請改用較低的畫質。

雙人搭檔（Tag Battle）依設計文件列為預留規格：資料已載入，但尚未提供玩法。

## 角色模型

兩位角色的 `.glb` 由 Blender 腳本產生，修改與重建方式見 [`tools/blender/README.md`](tools/blender/README.md)。與設定圖的對照：

| | 全身 | 臉部 |
|---|---|---|
| 神無月 蒼 | ![蒼 全身](docs/models/preview_ao_body.png) | ![蒼 臉部](docs/models/preview_ao_face_compare.png) |
| 史嘉蕾・沃克 | ![史嘉蕾 全身](docs/models/preview_scarlett_body.png) | ![史嘉蕾 臉部](docs/models/preview_scarlett_face_compare.png) |

### 換上其他 `.glb`

1. 把檔案放進 `public/models/`，例如 `public/models/ao_kannazuki.glb`。
2. 在 `src/rendering/models/modelRegistry.ts` 登記：

   ```ts
   export const MODEL_FILES: Readonly<Record<string, string>> = {
     ao_kannazuki: 'models/ao_kannazuki.glb',
   };
   ```

模型規格：

- 原點在兩腳之間，面向 +Z。大小會自動縮放到角色設定的身高。
- 骨架可用 Mixamo 命名（`mixamorigLeftHand` 等），程式用它定位特效。
- 檔案內沒有動畫時，由遊戲的程序動畫驅動骨架。這時骨骼名稱不可帶前綴（`Hips`、`LeftArm`），內建的兩個模型就是這種做法。以下動畫規則只適用於自帶動畫的檔案。
- 動畫不要包含位移（in-place）。位置由戰鬥邏輯決定。
- 動畫名稱不分大小寫，依下列順序尋找，找不到就播放 `IDLE`：
  1. 招式 ID，例如 `AO_P`、`SC_41236T`（見 `data/moves_data.json`）。
  2. 動作名稱，例如 `chopL`、`powerBomb`（見 `src/data/moveTuning.ts`）。被摔的一方用 `powerBomb_victim`。
  3. 狀態名稱：`IDLE` `WALK` `RUN` `CROUCH` `SIDESTEP` `BACKDASH` `STRIKE` `THROW` `HOLD` `GRAPPLING` `GRAPPLED` `BLOCKSTUN` `GUARD_BROKEN` `HITSTUN` `CRITICAL_STUN` `LAUNCHED` `KNOCKBACK` `WALL_SPLAT` `KNOCKDOWN` `GETUP` `STAGE_DROP` `KO` `WIN`
- 動畫速度請對齊幀數表，60 幀等於 1 秒。

檔案載入失敗時會自動改用內建模型，並在主控台顯示原因。

## 換上音效檔

把 `.mp3` 或 `.ogg` 放進 `public/audio/`，並在 `src/audio/AudioManager.ts` 登記。沒有登記的聲音繼續使用程式合成版本。

```ts
export const SAMPLE_FILES = {
  hitHeavy: 'audio/hit_heavy.ogg',
  battle: 'audio/battle.mp3',
};
```

音效名稱見 `src/audio/sfx.ts` 的 `SfxId`；配樂是 `title` 和 `battle`。

## 用 Tauri 打包成桌面程式

先安裝 [Rust 與系統相依套件](https://v2.tauri.app/start/prerequisites/)。

```bash
npm install -D @tauri-apps/cli@latest
```

```bash
npx tauri init --app-name "Moonlit Crimson Fight" --window-title "月夜紅蓮閣" --frontend-dist ../dist --dev-url http://localhost:5173 --before-dev-command "npm run dev" --before-build-command "npm run build"
```

把 `src-tauri/tauri.conf.json` 的 `identifier` 改成自己的識別碼（例如 `com.example.moonlit`），並設定視窗大小，例如 1280×720。然後打包：

```bash
npx tauri build
```

安裝檔會放在 `src-tauri/target/release/bundle/`。建置使用相對路徑，因此 Electron 也能直接載入 `dist/index.html`。

---

## 設計資料包：3D Fighting Game Character Pack

本資料包專為 **3D 格鬥遊戲開發與 AI Agent 參考** 整理，收錄兩位已定案之女性原創格鬥角色的 **最終版三視圖設定圖**、**角色設定文件** 與 **結構化招式幀數資料（JSON）**。

### 目錄結構

```text
.
├── README.md                         # 資料包索引與 AI Agent 使用說明
├── images/
│   ├── ao_kannazuki_final.png        # 角色一：神無月 蒼（最終定案：開胸高開衩露腿版忍裝）
│   └── scarlett_walker_final.png     # 角色二：史嘉蕾・沃克（最終定案：紅黑運動掛脖短褲版）
├── docs/
│   ├── character_profiles.md         # 角色基礎資料、外觀設計重點與背景故事
│   └── move_list_and_frame_data.md   # 系統通用規格、完整招式表、幀數與開發實作建議
└── data/
    └── moves_data.json               # 機器可讀 JSON 格式招式與數值資料（60 FPS 基準）
```

### AI Agent 讀取建議

1. **美術與 3D 建模參考**：請以 `images/` 中的兩張三視圖（正面、側面、戰鬥架式）作為唯一外觀定案基準；兩位角色皆採用 2000 年代初期日系 3D 格鬥遊戲美術風格。
2. **戰鬥邏輯與數值實作**：請優先解析 `data/moves_data.json`，搭配 `docs/move_list_and_frame_data.md` 中的三角猜拳優先級（打擊 ＞ 投技 ＞ 反擊 ＞ 打擊）與暈眩（Critical Stun）處理規則。
3. **角色對比定位**：
   - **神無月 蒼（Ao Kannazuki）**：冰藍／白／藏青配色｜高速牽制・反擊（Hold）特化・立體空間機動。
   - **史嘉蕾・沃克（Scarlett Walker）**：緋紅／黑配色｜重擊壓制・指令投技爆發・牆角破壞者。
