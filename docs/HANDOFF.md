# bp-logbook 專案交接

## 目標與使用情境

- 長輩專屬「三欄對齊實體血壓計大字簿＋回診 14 天大字表」，免註冊、零廣告、100% 本機零上傳。
- 主要情境：日常早晚量血壓登記（大字垂直三欄＋大鍵盤防誤觸與溫和提醒）、回診時一鍵切換「給醫生看」14 天平均與大字表，以及產生 14 天 PNG 長圖與 JSON 備份。

## 使用者已確認的偏好、專案例外及原因

- **發行狀態**：`v001 · Beta`（頁首低調顯示 `v001 · Beta` 與純文字 `by TaiOne`）。
- **品味與視覺**：遵循 `../webapp-kit/docs/TASTE.md` 無印良品日用品極簡高對比風格，無花俏 emoji 主按鈕、無卡通插畫、無驚悚紅字警報。

## 檔案分工、資料保存、版本與快取機制

- `index.html`、`style.css`、`app.js`、`locales.js`：核心介面與 18 語系（繁體中文為主要使用語系，HTML 原文依共用規範採英文並自動偵測瀏覽器語系）。
- `version.js`：`const RELEASE = 'v001';`
- `sw.js`、`site.js`、`download.js`、`versions.js`：瀏覽器／主畫面雙快取隔離、手動更新、離線單檔下載、GoatCounter（僅正式站 `/bp-logbook/`）、歷史版本查詢。
- 資料保存：採 `localStorage.getItem`/`setItem`/`removeItem`（鍵名 `bpLogbook.entries.v1` 與 `bpLogbook.language`），支援損毀 JSON 自我修復，並相容 `tools/history.mjs` 歷史封存隔離。

## 單檔離線版產生與驗收、授權和素材來源

- 執行 `node tools/icons.mjs` 產生自繪幾何 PNG 圖示（`icons/app-180.png`、`192.png`、`512.png`）。
- 執行 `node tools/offline.mjs` 產生單檔離線 `offline.html`（不含統計、不含外部資源）。
- 授權：MIT License（`© 2026 TaiOne`），純原創程式與幾何 PNG 圖示，零第三方執行期依賴。

## 共用測試清單與 GitHub 公開目錄狀態

- Local 測試清單（`webapp-kit/catalog.local` / `webApps.html`）與公開目錄投遞箱（`directory-queue.mjs`）狀態將於發布步驟完成後更新。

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
- 儲存庫：`https://github.com/peterkuo/bp-logbook`（公開）
- 分支：`main`（Pages 來源：`main` 根目錄）
- 正式網址：`https://peterkuo.github.io/bp-logbook/`

## 已測項目與結果、實機待測項目

- 待執行完本輪 `icons.mjs`、`offline.mjs`、`verify.mjs`、`stability-lint.mjs`、`stability-smoke.mjs` 與線上 Pages 檢查後補齊。
- iPhone / Android 實機「加入主畫面」圖示與長圖分享流程留待實機體驗確認。
