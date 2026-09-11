# 六星便當｜營運管理 V4.6 Demo 假資料版

這個版本專門用來預覽 Dashboard 與各功能頁面的資料呈現。

## 特點

- 啟動後會自動建立 Demo 假資料，不需要手動輸入。
- 自動以 Demo 超級管理員登入。
- Demo 資料包含：營業紀錄、公司/菜商/冷凍/包材進貨、變動成本、固定成本、正職/工讀、人員排班、報廢。
- 8 間門市都有資料。
- 會建立本月、上月同期、去年同期與最近 14 天資料，方便測試「今日 / 本週 / 本月 / 比較」。
- 中科台積電 B 的「今日」刻意設定成虧損案例，方便檢查紅色顯示。
- Demo localStorage 使用獨立 namespace，不會讀寫正式版 V4.6 的 localStorage 資料。

## 執行

Windows PowerShell：

```powershell
cd C:\Users\cbc12\sixstar-operations
npm.cmd install
npm.cmd run dev
```

瀏覽器開啟：

```text
http://localhost:5173/
```

## 回正式版

之後把正式版 V4.6 檔案覆蓋回專案即可。Demo 假資料使用獨立 storage namespace，不會混入正式版資料。
