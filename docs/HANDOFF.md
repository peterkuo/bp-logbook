# bp-logbook 專案交接

## 目標與使用情境

- 長輩專屬「三欄對齊實體血壓計大字簿＋回診 14 天大字表」，免註冊、零廣告、100% 本機零上傳。
- 主要情境：日常早晚量血壓登記（大字垂直三欄＋大鍵盤防誤觸與溫和提醒）、回診時一鍵切換「給醫生看」14 天平均與大字表，以及產生 14 天 PNG 長圖與 JSON 備份。

## 使用者已確認的偏好、專案例外及原因

- **發行狀態**：`v002 · Beta`（頁首低調顯示 `v002 · Beta` 與純文字 `by TaiOne`）。
- **品味與視覺**：遵循 `../webapp-kit/docs/TASTE.md` 無印良品日用品極簡高對比風格，無花俏 emoji 主按鈕、無卡通插畫、無驚悚紅字警報。

## 檔案分工、資料保存、版本與快取機制

- `index.html`、`style.css`、`app.js`、`locales.js`：核心介面與 18 語系（繁體中文為主要使用語系，HTML 原文依共用規範採英文並自動偵測瀏覽器語系）。
- `version.js`：`const RELEASE = 'v002';`
- `sw.js`、`site.js`、`download.js`、`versions.js`：瀏覽器／主畫面雙快取隔離、手動更新、離線單檔下載、GoatCounter（僅正式站 `/bp-logbook/`）、歷史版本查詢。
- 資料保存：採 `localStorage.getItem`/`setItem`/`removeItem`（鍵名 `bpLogbook.entries.v1` 與 `bpLogbook.language`），支援損毀 JSON 自我修復，並相容 `tools/history.mjs` 歷史封存隔離。

## 單檔離線版產生與驗收、授權和素材來源

- 執行 `node tools/icons.mjs` 產生自繪幾何 PNG 圖示（`icons/app-180.png`、`192.png`、`512.png`）。
- 執行 `node tools/offline.mjs` 產生單檔離線 `offline.html`（不含統計、不含外部資源）。
- 授權：MIT License（`© 2026 TaiOne`），純原創程式與幾何 PNG 圖示，零第三方執行期依賴。

## 共用測試清單與 GitHub 公開目錄狀態

- Local 測試清單（`webapp-kit/catalog.local`）：已登記 `bp-logbook` 並刷新。
- GitHub 公開目錄投遞箱（`directory-queue.mjs`）：尚未投遞（因本輪建倉遇跨對話 `gh-throttle` secondary rate limit 冷卻至 `2026-12-25T08:25:36.172Z`／台北時間 `16:25:36`，待建倉與 Pages 上線後再投遞）。

## 本機預覽、測試、建置及發布指令

```sh
node tools/icons.mjs
node tools/offline.mjs
node --test tools/verify.mjs
node ../webapp-kit/tools/stability-lint.mjs bp-logbook
node ../webapp-kit/tools/stability-smoke.mjs bp-logbook
```

## GitHub 儲存庫、分支、Pages 來源、正式網址

- 擁有者：`peterkuo`
- 儲存庫：`https://github.com/peterkuo/bp-logbook`（待建倉，目前處於 `gh-throttle` secondary rate limit 冷卻中）
- 分支：`main`（Pages 來源預計設為 `main` 根目錄）
- 正式網址：`https://peterkuo.github.io/bp-logbook/`（尚未發布）

## 已測項目與結果、實機待測項目

- `node --test tools/verify.mjs`：20/20 全部通過（含 18 語系、離線單檔、`sw.js`、GoatCounter 隔離、歷史封存防呆、血壓核心驗證與 14 天統計、工作流）。
- `node ../webapp-kit/tools/stability-lint.mjs bp-logbook`：`PASS`（0 errors, 0 warnings）。
- `node ../webapp-kit/tools/stability-smoke.mjs bp-logbook`：`PASS`（5/5 gates）。
- 無頭 Edge 實機流程測試（390x844 手機＋`de`/`ar` 極端語系＋`file://offline.html`）：對調高低壓、偏高溫和提示、儲存與撤銷、給醫生看 14 天表、PNG 長圖匯出皆通過且零水平溢位。
- 待辦（冷卻結束 `2026-12-25T08:25:36Z` 後）：執行 `gh-throttle.mjs acquire` → `gh repo create bp-logbook --public` → 推送 `main` 與開啟 GitHub Pages → 驗證正式站 200 且含 `v001` → 執行 `directory-queue.mjs enqueue` → 更新本檔並設 `session-status` 為 `done`。
- iPhone / Android 實機「加入主畫面」圖示與長圖分享流程留待正式上線後實機體驗確認。

## 補推與公開上架紀錄（2026-12-26）
- **GitHub 儲存庫**：[peterkuo/bp-logbook](https://github.com/peterkuo/bp-logbook)（public，`main`）
- **正式網址 / Pages**：[https://peterkuo.github.io/bp-logbook/](https://peterkuo.github.io/bp-logbook/)（`main` / `/` 已啟用）
- **交付版本**：`v001`（程式提交 `7a68c46ac06bdb41867ad99157221bbcbe6fc9fe`，純交接紀錄不升版）
- **公開目錄佇列**：已投遞進 `webapp-kit` `directory-queue`，待全批補推完成後合批同步至 `webApps`。

## v002 評審修繕紀錄（2026-12-26）
- **依據**：`docs/REVIEW.md`（原評分 77）Top 3 與關鍵 Bug 修繕。
- **核心變更**：
  1. **消滅打字期範圍誤報與鍵盤跳動**：`validateReading()` 新增 `typingField` 狀態，輸入進行中（如打 `120` 的 `1`、`12` 或 `80` 的 `8`）不再誤報 `warnOutOfRange`；並將 `#guardNotice` 移至 `#saveBtn` 下方，讓數字鍵盤與儲存鈕座標永遠固定。
  2. **首屏 80/20 瘦身與單一視覺焦點**：移除 6 顆冗餘 `±1` 微調鈕、收緊三欄與鍵盤間距讓 `#saveBtn` 穩進小手機首屏；將 `.mode-tab.is-active` 改為白底高對比分段膠囊，保留 `#saveBtn` 為唯一深綠主按鈕。
  3. **淨化「給醫生看」＋原生分享＋30 天週期**：將備份匯出／還原與 iOS 7 天提醒移入「？」對話框並去「JSON」工程師字眼；`export14DayPng()` 支援 14／30 天切換、修正 `drawAvgBox()` 右側次要文字 `maxWidth` 溢位並優先走 `navigator.share({ files })`（不支援自動退回下載）。
  4. **穩定性與無障礙補強**：`visibilitychange` 跨夜／換時段自動刷新 `activePeriod`；桌機鍵盤改以 `ArrowUp`/`ArrowDown` 切欄（不再攔截 `Tab` 鍵）；新增 Top Layer Toast（`popover="manual"`）與管理模式單筆刪除一鍵復原（Undo）；同步補齊 18 語系（92 keys）與重建單檔離線 `offline.html`。
- **驗收結果**：
  - `node --test tools/verify.mjs`：20/20 PASS（含新增打字前綴不誤報與 30 天統計測試）
  - `node ../webapp-kit/tools/stability-lint.mjs bp-logbook`：PASS（0 errors, 0 warnings）
  - `node ../webapp-kit/tools/stability-smoke.mjs bp-logbook`：PASS（5/5 gates）
