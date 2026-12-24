# 3D Fighting Game Character Pack

本資料包專為 **3D 格鬥遊戲開發與 AI Agent 參考** 整理，收錄兩位已定案之女性原創格鬥角色的 **最終版三視圖設定圖**、**角色設定文件** 與 **結構化招式幀數資料（JSON）**。

## 目錄結構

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

## AI Agent 讀取建議

1. **美術與 3D 建模參考**：請以 `images/` 中的兩張三視圖（正面、側面、戰鬥架式）作為唯一外觀定案基準；兩位角色皆採用 2000 年代初期日系 3D 格鬥遊戲美術風格。
2. **戰鬥邏輯與數值實作**：請優先解析 `data/moves_data.json`，搭配 `docs/move_list_and_frame_data.md` 中的三角猜拳優先級（打擊 ＞ 投技 ＞ 反擊 ＞ 打擊）與暈眩（Critical Stun）處理規則。
3. **角色對比定位**：
   - **神無月 蒼（Ao Kannazuki）**：冰藍／白／藏青配色｜高速牽制・反擊（Hold）特化・立體空間機動。
   - **史嘉蕾・沃克（Scarlett Walker）**：緋紅／黑配色｜重擊壓制・指令投技爆發・牆角破壞者。
