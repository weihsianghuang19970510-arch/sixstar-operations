import { useEffect, useMemo, useRef, useState } from "react"
import { Download, Loader2 } from "lucide-react"
import { useModulePermissions } from "../context/PermissionContext"
import { getBusinessRecords } from "../data/businessRecords"
import { getMenuSalesForRecords } from "../data/menu"
import { menuSalesExportSheets } from "../lib/menuSalesExport"
import { getLaborCostRows } from "../data/attendance"
import { getEmployees } from "../data/employees"
import { getFixedCosts, totalFixedCost } from "../data/fixedCosts"
import { getAllSuppliers, getPurchases } from "../data/purchases"
import { getSchedules, scheduleHours } from "../data/schedules"
import { getVariableCosts } from "../data/variableCosts"
import { getWasteRecords } from "../data/waste"
import { downloadManagementWorkbook, type WorkbookSheet } from "../lib/managementWorkbook"
import { Field, Panel, PrimaryButton, SecondaryButton, inputClass } from "./ui"
import {
  EMPLOYEE_POSITION_LABELS,
  EMPLOYEE_STATUS_LABELS,
  EMPLOYEE_TYPE_LABELS,
  PURCHASE_CATEGORY_LABELS,
  currentMonthLocal,
  todayLocalISO,
  type Store,
  type SystemSettings,
} from "../types/domain"

type ExportId =
  | "business"
  | "menuSales"
  | "purchases"
  | "waste"
  | "fixedCosts"
  | "variableCosts"
  | "people"
  | "schedule"
const exportLabels: Record<ExportId, string> = {
  business: "營業紀錄",
  menuSales: "菜單銷售（品項／餐數／金額）",
  purchases: "進貨紀錄",
  waste: "報廢紀錄",
  fixedCosts: "固定成本",
  variableCosts: "變動成本",
  people: "人員名單",
  schedule: "排班紀錄",
}

export default function ExportDataPanel({
  stores,
  settings,
}: {
  stores: Store[]
  settings: SystemSettings
}) {
  const business = useModulePermissions("business")
  const purchases = useModulePermissions("purchases")
  const waste = useModulePermissions("waste")
  const fixedCosts = useModulePermissions("fixedCosts")
  const variableCosts = useModulePermissions("variableCosts")
  const people = useModulePermissions("people")
  const schedule = useModulePermissions("schedule")
  const permissionMap: Record<ExportId, { view: boolean; export: boolean }> = {
    business,
    menuSales: business,
    purchases,
    waste,
    fixedCosts,
    variableCosts,
    people,
    schedule,
  }
  const allowed = useMemo(
    () =>
      (Object.keys(exportLabels) as ExportId[]).filter(
        (id) => permissionMap[id].view && permissionMap[id].export,
      ),
    [business, purchases, waste, fixedCosts, variableCosts, people, schedule],
  )
  const [selected, setSelected] = useState<ExportId[]>([])
  const initializedSelection = useRef(false)
  const [start, setStart] = useState(`${currentMonthLocal()}-01`)
  const [end, setEnd] = useState(todayLocalISO())
  const [storeId, setStoreId] = useState("")
  const [exporting, setExporting] = useState(false)
  const [message, setMessage] = useState("")
  useEffect(() => {
    setSelected((current) => {
      if (!initializedSelection.current && allowed.length) {
        initializedSelection.current = true
        return allowed
      }
      const permitted = current.filter((id) => allowed.includes(id))
      return permitted.length === current.length ? current : permitted
    })
  }, [allowed])
  const storeName = (id?: string) =>
    stores.find((store) => store.id === id)?.name ?? (id || "尚未綁定")
  const inStore = (id?: string) =>
    id ? stores.some((store) => store.id === id && (!storeId || store.id === storeId)) : !storeId
  const exportStores = stores.filter((store) => !storeId || store.id === storeId)

  const runExport = async () => {
    const permitted = selected.filter((id) => allowed.includes(id))
    if (!permitted.length) {
      setMessage("請至少選擇一個可匯出的項目")
      return
    }
    if (!start || !end || start > end) {
      setMessage("請選擇正確的日期區間")
      return
    }
    setExporting(true)
    setMessage("")
    try {
      const sheets: WorkbookSheet[] = []
      const suppliersForReport = permitted.includes("purchases") ? await getAllSuppliers() : []
      let businessRowsPromise: ReturnType<typeof getBusinessRecords> | null = null
      const loadBusinessRows = async () =>
        (await (businessRowsPromise ??= getBusinessRecords({ start, end }))).filter((row) =>
          inStore(row.storeId),
        )
      for (const [index, id] of permitted.entries()) {
        setMessage(`正在整理 ${exportLabels[id]}（${index + 1}/${permitted.length}）…`)
        if (id === "business") {
          const rows = await loadBusinessRows()
          sheets.push({
            name: exportLabels[id],
            headers: [
              "日期",
              "門市",
              "現金",
              "電子支付",
              "外送平台",
              "員工刷餐",
              "月結客戶",
              "待結款項",
              "收入合計",
              "備註",
            ],
            rows: rows.map((r) => [
              r.businessDate,
              storeName(r.storeId),
              r.cashAmount,
              r.electronicPaymentAmount,
              r.deliveryPlatformAmount,
              r.employeeMealCardAmount,
              r.monthlyCustomerAmount,
              r.pendingSettlementAmount,
              r.revenue,
              r.note,
            ]),
          })
        }
        if (id === "menuSales") {
          const rows = await loadBusinessRows()
          const sales = await getMenuSalesForRecords(rows.map((row) => row.id))
          sheets.push(...menuSalesExportSheets(rows, sales, stores))
        }
        if (id === "purchases") {
          const rows = (await getPurchases({ start, end })).filter((r) => inStore(r.storeId))
          sheets.push({
            name: exportLabels[id],
            headers: [
              "日期",
              "門市",
              "分類",
              "供應商",
              "品項代碼",
              "品項",
              "數量",
              "單位",
              "換算後數量",
              "金額",
              "食材成本",
              "備註",
            ],
            rows: rows.map((r) => [
              r.purchaseDate,
              storeName(r.storeId),
              settings.purchaseCategoryDefinitions.find((c) => c.id === r.category)?.name ??
                PURCHASE_CATEGORY_LABELS[r.category] ??
                r.category,
              r.supplierName,
              r.productCode ?? "",
              r.productName ?? "",
              r.quantity ?? "",
              r.unit ?? "",
              r.convertedQuantity ?? "",
              r.amount,
              (suppliersForReport.find(
                (supplier) => supplier.name === r.supplierName && supplier.category === r.category,
              )?.countsAsFoodCost ?? settings.foodCostCategories.includes(r.category))
                ? "是"
                : "否",
              r.note,
            ]),
          })
        }
        if (id === "waste") {
          const rows = (await getWasteRecords({ start, end })).filter((r) => inStore(r.storeId))
          sheets.push({
            name: exportLabels[id],
            headers: [
              "日期",
              "門市",
              "用途",
              "品項代碼",
              "品項",
              "數量",
              "單位",
              "單位成本",
              "報廢金額",
              "備註",
            ],
            rows: rows.map((r) => [
              r.wasteDate,
              storeName(r.storeId),
              r.reason ?? "報廢",
              r.productCode ?? "",
              r.productName,
              r.quantity,
              r.unit,
              r.unitCost,
              r.totalCost,
              r.note,
            ]),
          })
        }
        if (id === "fixedCosts") {
          const rows = (await getFixedCosts({ start, end })).filter((r) => inStore(r.storeId))
          sheets.push({
            name: exportLabels[id],
            headers: [
              "月份",
              "門市",
              "房租",
              "水費",
              "電費",
              "瓦斯",
              "網路",
              "電話",
              "其他",
              "其他說明",
              "合計",
              "備註",
            ],
            rows: rows.map((r) => [
              r.month,
              storeName(r.storeId),
              r.rent,
              r.water,
              r.electricity,
              r.gas,
              r.internet,
              r.telephone,
              r.other,
              r.otherDescription,
              totalFixedCost(r),
              r.note,
            ]),
          })
        }
        if (id === "variableCosts") {
          const rows = (await getVariableCosts({ start, end })).filter((r) => inStore(r.storeId))
          sheets.push({
            name: exportLabels[id],
            headers: ["日期", "門市", "分類", "支出內容", "金額", "備註"],
            rows: rows.map((r) => [
              r.costDate,
              storeName(r.storeId),
              settings.variableCostCategories.find((c) => c.id === r.categoryId)?.name ??
                r.categoryId,
              r.description,
              r.amount,
              r.note,
            ]),
          })
        }
        if (id === "people") {
          const rows = (await getEmployees()).filter((r) => inStore(r.primaryStoreId))
          sheets.push({
            name: exportLabels[id],
            headers: [
              "姓名",
              "類型",
              "職位",
              "狀態",
              "主要門市",
              "支援門市",
              "月薪",
              "時薪",
              "成本倍數",
            ],
            rows: rows.map((r) => [
              r.name,
              EMPLOYEE_TYPE_LABELS[r.employeeType],
              EMPLOYEE_POSITION_LABELS[r.position],
              EMPLOYEE_STATUS_LABELS[r.status],
              storeName(r.primaryStoreId),
              r.supportStoreIds.map(storeName).join("、"),
              r.monthlySalary ?? "",
              r.hourlyRate ?? "",
              r.costMultiplierOverride ?? "",
            ]),
          })
        }
        if (id === "schedule") {
          const employees = await getEmployees()
          const employeeName = (employeeId: string) =>
            employees.find((e) => e.id === employeeId)?.name ?? employeeId
          const rows = (await getSchedules()).filter(
            (r) => r.scheduleDate >= start && r.scheduleDate <= end && inStore(r.storeId),
          )
          sheets.push({
            name: exportLabels[id],
            headers: [
              "日期",
              "門市",
              "員工",
              "班別",
              "開始",
              "結束",
              "工時",
              "休假",
              "假別",
              "備註",
            ],
            rows: rows.map((r) => [
              r.scheduleDate,
              storeName(r.storeId),
              employeeName(r.employeeId),
              r.shiftName,
              r.startTime,
              r.endTime,
              scheduleHours(r),
              r.isLeave ? "是" : "否",
              r.leaveType ?? "",
              r.note,
            ]),
          })
          const laborRows = await getLaborCostRows(
            start,
            end,
            exportStores.map((store) => store.id),
          )
          sheets.push({
            name: "人事成本",
            headers: ["日期", "門市", "員工", "人事成本"],
            rows: laborRows
              .filter((row) => inStore(row.storeId))
              .map((r) => [
                r.costDate,
                storeName(r.storeId),
                employeeName(r.employeeId),
                r.laborCost,
              ]),
          })
        }
      }
      setMessage("正在排版報表與圖表…")
      await downloadManagementWorkbook(sheets, {
        start,
        end,
        storeLabel: storeId ? storeName(storeId) : "所有可查看門市",
        storeNames: exportStores.filter((store) => store.active).map((store) => store.name),
        foodCostCategoryLabels: settings.purchaseCategoryDefinitions
          .filter((category) => settings.foodCostCategories.includes(category.id))
          .map((category) => category.name),
        foodCostSuppliers: suppliersForReport.map((supplier) => ({
          name: supplier.name,
          category:
            settings.purchaseCategoryDefinitions.find(
              (category) => category.id === supplier.category,
            )?.name ??
            supplier.category ??
            "",
          include: Boolean(supplier.countsAsFoodCost),
        })),
        wasteRatioBasis: settings.wasteRatioBasis,
      })
      setMessage(
        `已匯出 ${permitted.map((id) => exportLabels[id]).join("、")}，共 ${sheets.length} 個資料工作表。`,
      )
    } catch (error) {
      setMessage(error instanceof Error ? `匯出失敗：${error.message}` : "匯出失敗")
    } finally {
      setExporting(false)
    }
  }

  return (
    <Panel
      className="mt-5"
      title="資料匯出"
      subtitle="選擇要匯出的內容；菜單銷售可單獨勾選，包含各店每日品項、餐數、原價金額與實際營業額。"
    >
      <div className="grid gap-5 p-6 md:grid-cols-3">
        <Field label="開始日期">
          <input
            className={inputClass}
            type="date"
            value={start}
            onChange={(e) => setStart(e.target.value)}
          />
        </Field>
        <Field label="結束日期">
          <input
            className={inputClass}
            type="date"
            value={end}
            onChange={(e) => setEnd(e.target.value)}
          />
        </Field>
        <Field label="匯出門市">
          <select
            className={inputClass}
            value={storeId}
            onChange={(e) => setStoreId(e.target.value)}
          >
            <option value="">全部門市</option>
            {stores
              .filter((store) => store.active)
              .map((store) => (
                <option key={store.id} value={store.id}>
                  {store.name}
                </option>
              ))}
          </select>
        </Field>
        <fieldset className="min-w-0 md:col-span-3">
          <legend className="mb-2 text-xs font-medium text-zinc-400">匯出項目</legend>
          {allowed.length > 0 && (
            <div className="mb-3 flex flex-wrap gap-2">
              <SecondaryButton onClick={() => setSelected(allowed)}>全部選取</SecondaryButton>
              <SecondaryButton onClick={() => setSelected([])}>全部取消</SecondaryButton>
            </div>
          )}
          {allowed.length ? (
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {allowed.map((id) => (
                <label
                  key={id}
                  className="flex items-center gap-3 rounded-md border border-zinc-800 bg-[#050505] px-4 py-3 text-sm text-zinc-300"
                >
                  <input
                    type="checkbox"
                    checked={selected.includes(id)}
                    onChange={(e) =>
                      setSelected(
                        e.target.checked
                          ? [...selected, id]
                          : selected.filter((item) => item !== id),
                      )
                    }
                  />
                  {exportLabels[id]}
                </label>
              ))}
            </div>
          ) : (
            <div className="rounded-md border border-zinc-800 p-5 text-sm text-zinc-500">
              目前沒有任何可匯出的項目，請由超級管理員開啟對應功能的查看與匯出權限。
            </div>
          )}
        </fieldset>
      </div>
      <div className="flex flex-col gap-3 border-t border-zinc-800 px-6 py-5 sm:flex-row sm:items-center sm:justify-between">
        <span role="status" aria-live="polite" className="text-sm text-zinc-300">
          {message}
        </span>
        <PrimaryButton
          disabled={exporting || selected.length === 0 || allowed.length === 0}
          onClick={() => void runExport()}
        >
          {exporting ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />}
          {exporting ? "匯出中…" : "匯出 Excel"}
        </PrimaryButton>
      </div>
    </Panel>
  )
}
