# 架構說明

## 資料流

```text
鍵盤／手把 ─► RawInput ─► core/InputBuffer ─┐
CPU ─────────► RawInput ────────────────────┤
                                            ▼
data/*.json ─► data/loader ─► GameData ─► engine/match.stepMatch(state, inputs)
                                            │  純函式、固定 60 Hz
                                            ▼
                              新的 MatchState ＋ events[]
                      ┌─────────────────────┼──────────────────┐
                 rendering/*           audio/AudioManager   state/hudStore ─► React HUD
```

- `src/engine` 與 `src/core` 不得 import Three.js、React 或 DOM API。
- `stepMatch` 會先複製狀態再更新，呼叫端拿到的永遠是不可變快照，方便測試、重播，以及未來做 rollback。
- React 只在數值「改變」時收到 HUD 更新；位置、幀數等逐幀資料不進 React。

## 應用層

- `game/GameController`：畫面切換、暫停、音訊與設定；底下只有一個 `GameSession`。
- `game/GameSession`：持有 `GameLoop` 與目前的 `MatchState`，每個 tick 讀輸入、推進引擎、分送事件；慢動作只改時間倍率。
- `game/StageRenderer`：持有所有 Three.js 物件；`game/HudPresenter`：把事件轉成 HUD 更新。
- `input/InputManager`：鍵盤與手把，輸出 `RawInput` 與選單事件。選單以 DOM focus 移動。關閉選單時仍按著的手把按鈕會被忽略，放開後才重新生效。
- `rendering/SceneManager`：依像素預算與 `ResolutionGovernor` 調整解析度，並通知粒子系統。

## 每個 tick 的順序

1. 讀取輸入並轉成相對方向（6 = 朝對手），寫入 buffer（指令保留 10F，hitstop 期間不老化）。
2. Hitstop 中：只倒數，不推進動作。
3. 墜落轉場／投技演出中：由腳本接管兩名角色。
4. 雙方狀態機各前進 1F → 物理（擊飛、撞牆、護欄、燈籠）→ 推擠。
5. `combatResolver`：先收集雙方打擊再一起套用（同幀互擊），最後才判定投技，所以打擊必勝投技。
6. KO／時間判定、鏡頭軸更新。

## 狀態機

```text
           ┌──────────── IDLE / WALK / RUN / CROUCH ◄───────────────┐
 輸入指令   │ SIDESTEP、BACKDASH                                      │ 動作結束
           ▼                                                         │
 STRIKE ──(取消窗)──► STRIKE…      THROW      HOLD ───────────────────┤
           │ 命中對手時，對手進入：                                     │
           ├─ BLOCKSTUN / GUARD_BROKEN / HITSTUN ─────────────────────┤
           ├─ CRITICAL_STUN ──(輸入 H)──► HOLD                         │
           ├─ LAUNCHED ─► KNOCKDOWN ─► GETUP ─────────────────────────┤
           ├─ KNOCKBACK ─► WALL_SPLAT / 反彈 / STAGE_DROP ─► KNOCKDOWN │
           └─ GRAPPLING + GRAPPLED（投技或反擊成立）────────────────────┘
```

## 規則解讀（設計文件未明說之處）

| 主題 | 採用的解讀 |
| --- | --- |
| 發生幀 | 發生 9F ＝第 9 幀開始有判定；總幀數 ＝ 發生 ＋ 持續 − 1 ＋ 收招 |
| 硬直差 | 以第一個持續幀命中為準；較晚的持續幀命中會更有利 |
| 連段資料 | JSON 的幀數、硬直差與命中反應屬於最後一段；缺資料的前段（如 `K,K,K` 的前兩下）沿用該招幀數，命中差取 +2 |
| Counter | 打斷對手出招或失敗的反擊技；投技抓到收招中的打擊 |
| Hi-Counter | 打擊擊中投技；投技抓到反擊技 |
| 投技 vs 打擊 | 對手打擊尚在發生／持續幀時，投技不成立 |
| 暈眩上限 | 暈眩中被普通攻擊命中也算一次；兩次後下一擊必定倒地或擊飛 |
| 撞牆 | 每套連段只有一次撞牆傷害 |
| 上層四邊 | 左＝迴廊牆、後＝一般護欄（無加傷）、右與前＝可破壞護欄 |
| 下層位置 | 中庭接在被撞破的那一側 |
| 移動速度 | JSON 的 `moveSpeedMps` 為跑步速度，步行為其 50% |
| 背向 | `7H` 換邊後，或動作結束時對手繞到身後，會短暫進入背向狀態 |
| Tag | 文件標示為「預留規格」，目前只驗證與載入資料，沒有玩法 |

設計 JSON 沒有的數值（攻擊距離、動畫 ID 等）集中在 `src/data/moveTuning.ts`，物理與系統常數在 `src/engine/constants.ts`。
