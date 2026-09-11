# 六星便當｜營運管理 V5.1

## 本版重點

### 全站 Premium Motion
- 登入進場、Logo 掃光、Loading shimmer。
- 頁面、Hub、Panel、表單、下拉選單、查詢切換、按鈕、輸入框、checkbox、列表資料皆有統一動畫語言。
- Dashboard 綠光主圖、橫向門店收入、Donut 成本結構、直式門店營運柱狀圖支援進入視野重新播放。
- 圖表滑離後再滑回、資料更新、頁面重新進入時可重播動畫。
- 綠光線持續循環，綠光速度與亮度由超級管理員設定。
- 不使用 motion/react；全部採 CSS / SVG / React 原生動畫。

### 超級管理員可調動畫
設定 > 介面與動畫：
- 動畫總開關與 極簡 / 標準 / 高級 / 自訂預設
- 頁面、按鈕、下拉、Modal / Drawer、表單、查詢、新增、刪除、成功、錯誤、KPI、圖表、Skeleton、Toast、登入動畫速度
- 卡片 stagger、綠光循環、亮度、尾巴
- 滑到圖表重播、資料更新重播、回到頁面重播、重播冷卻、可見比例
- 面板 Hover、輸入框 Focus 位移、成功高亮、錯誤微震、按壓縮放等開關

### 字體 / 字級完全可調
設定 > 字體與字級：
- Premium / iOS 原生 / Modern / Tech / Compact / System / 自訂 font stack
- 全站縮放倍率
- 頁面標題、區塊標題、一般文字、表格、表單、按鈕、KPI、圖表、導覽、登入標題、輔助文字大小
- 頁面標題 / 區塊標題 / 一般文字 / 按鈕 / KPI 字重
- 一般文字與數字字距
- 即時預覽

> 字體採作業系統可用字體與 fallback font stack，不額外打包字型檔。iOS 會優先走 SF Pro / PingFang TC 系統字體。

### 權限與刪除
- 超級管理員維持完整設定、帳號、門市、品項、單位、分類等管理能力。
- 其他角色權限可逐模組設定 查看 / 新增 / 修改 / 刪除 / 匯出 與資料範圍。
- 已被歷史資料引用的門市 / 品項採安全停用，避免破壞歷史報表。
- 核心帳務保護不可關閉：報廢不重複扣成本、歷史成本快照、單店單日營業唯一、單店單月固定成本唯一。

## Windows 預覽
```powershell
cd C:\Users\cbc12\sixstar-operations
npm.cmd install
npm.cmd run dev
```

開啟：`http://localhost:5173/`

## 驗證
- TypeScript `tsc -b`：通過
- ESLint：通過
- 本執行環境的 Vite 8 Rolldown 原生 binding 無法在 Linux 端完成 bundle；在 Windows 重新 `npm.cmd install` 後會安裝正確平台 binding。
