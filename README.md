# 六星營運管理

供門市與管理人員記錄營業、進貨、報廢、成本、人員、排班與庫存，並依權限查詢及匯出報表。

## 技術組成

- 前端：React、TypeScript、Vite、Tailwind CSS
- 資料與登入：Supabase（PostgreSQL、Auth、Row Level Security）
- Excel 匯出：ExcelJS
- iOS 包裝：Capacitor

主要畫面在 `src/pages/`，可重用元件在 `src/components/`，資料存取在 `src/data/`，計算與匯出邏輯在 `src/lib/`。資料庫結構與變更紀錄在 `supabase/`。

## 本機啟動

需要 Node.js 與 npm。在專案根目錄執行：

```sh
npm ci
npm run dev
```

正式環境需在 `.env.local` 設定 `VITE_SUPABASE_URL` 與 `VITE_SUPABASE_ANON_KEY`。登入導回網址可選擇設定 `VITE_AUTH_REDIRECT_URL`。請勿將密鑰提交到版本庫。

## 檢查與建置

```sh
npm run format:check
npm run lint
npm run build
node --test tests/*.test.mjs
```

修改程式排版時執行 `npm run format`。建置輸出位於 `dist/`。

## 維護重點

- 新功能若需要資料表或欄位，應將 SQL 變更放入 `supabase/migrations/`，並檢查資料庫權限與 RLS 規則。
- 畫面顯示權限與資料庫存取權限都要確認；只隱藏按鈕無法保護資料。
- 金額、餐數與成本的計算集中維護在 `src/lib/` 及對應的資料模組，調整後應核對匯出結果。
- Excel 匯出使用 `.xlsx`，修改版面時應以 Microsoft Excel 實際開啟檢查。
