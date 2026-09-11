# 六星便當｜營運管理 V5.2

## 本版完成

- 營業頁改成「日期 + 門市」自動載入模式。
- 沒有當日資料：顯示「儲存」，並自動帶入當日排班人員。
- 已有當日資料：自動回填現金、電子支付、備註、實際出勤，按鈕改為「更新」。
- 當日出勤直接整合在營業頁，可取消或新增員工。
- 「新增人員」會讀取本店與有效支援人員；已在其他門市登記出勤者會禁止重複選取。
- 工讀需填實際上班、下班、休息分鐘；畫面即時計算實際工時。
- 正職可直接確認出勤，不強制填上下班時間。
- 營業額維持「現金 + 電子支付」自動計算。
- 儲存 / 更新統一呼叫 Supabase `save_business_day()`，營業與出勤同一交易完成。
- 儲存成功後重新載入 Supabase，避免畫面與資料庫不同步。
- 有未儲存修改時切換日期、門市或頁籤會先警告。
- Dashboard 人事成本改讀 `labor_cost_daily`，不再直接把預定排班視為實際人事成本。
- 新增 `daily_attendance` Realtime 訂閱，出勤更新後 Dashboard 可刷新。

## 需要先執行一次的 SQL

在 Supabase SQL Editor 執行：

`supabase/frontend_bridge.sql`

用途：

- `get_my_app_context()`：新版 `profiles.role_id -> roles` 架構下取得登入角色。
- `load_accessible_stores()`：在 Stores RLS 開啟的情況下，安全載入登入者可管理門市。

這個 SQL 不新增資料表、不刪資料、不改交易紀錄。

## 修改檔案

- `src/pages/BusinessRecordsPage.tsx`
- `src/data/businessDay.ts`（新增）
- `src/data/attendance.ts`（新增）
- `src/data/analytics.ts`
- `src/pages/DashboardPage.tsx`
- `src/data/auth.ts`
- `src/data/settings.ts`
- `supabase/frontend_bridge.sql`（新增）
- `tsconfig.app.json`
- `package.json`

## 開發環境

解壓縮後：

```powershell
cd C:\Users\cbc12\sixstar-operations
npm.cmd install
npm.cmd run dev
```

正式 Build：

```powershell
npm.cmd run build
```
