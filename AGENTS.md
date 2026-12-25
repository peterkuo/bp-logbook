# bp-logbook 專案規則

此為獨立的 GitHub Pages Web App。先讀相鄰的 `../webapp-kit/AGENTS.md` 及其共用章節（`docs/TASTE.md`、`design.md`、`languages.md`、`legal.md`、`publishing.md`），無法存取時讀 [完整規則快照](docs/WEBAPP-RULES.md)。用繁體中文溝通。

- 每次施工先依共用開工流程檢查規範更新，再依序讀 `README.md`、`docs/HANDOFF.md`、`docs/KNOWLEDGE.md`、`docs/RIGHTS.md` 和 Git 工作區；預設嚴格隔離不讀其他專案。
- 版號使用三位十進位格式（`v001`、`v002`…）；Beta 階段在頁首低調顯示 `v001 · Beta` 與純文字不可點擊的 `by TaiOne`。
- **本專案特有產品底線**：
  - 垂直三欄對齊家用血壓計螢幕（上 SYS / 中 DIA / 下 PULSE），搭配超大數字鍵盤與快速 ±1 微調，自動選擇早／晚時段。
  - 心理防呆：嚴禁驚悚紅字或警報聲，偏高時僅以溫和中性語氣提示休息 10 分鐘後再量；支援一鍵對調填反數值。
  - 「給醫生看」模式預設唯讀安全（防遞給醫師時誤刪），整理刪除需明確切換管理模式；支援純 Canvas 產生 14 天 PNG 長圖與 JSON 備份還原。
  - 100% 本機保存（`localStorage.getItem`/`setItem`/`removeItem` 單一 JSON 鍵，以相容 `tools/history.mjs` 封存隔離檢查）、零外部 CDN、零上傳。
  - `app.js` 內不寫入 `href=`、`src=`、`fetch(` 或其他禁用字串，下載連結使用 `setAttribute('href', ...)`。

## 驗收指令

```sh
node tools/offline.mjs
node --test tools/verify.mjs
node ../webapp-kit/tools/stability-lint.mjs bp-logbook
node ../webapp-kit/tools/stability-smoke.mjs bp-logbook
```
