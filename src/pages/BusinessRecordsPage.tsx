import { useEffect, useMemo, useRef, useState } from "react"
import {
  AlertTriangle,
  Check,
  Clock3,
  Download,
  Edit3,
  Loader2,
  Plus,
  Save,
  Search,
  Trash2,
  UserPlus,
  X,
} from "lucide-react"
import {
  EmptyState,
  Field,
  PageHead,
  Panel,
  PrimaryButton,
  SecondaryButton,
  Tabs,
  inputClass,
} from "../components/ui"
import { useSystemNoticeState } from "../lib/systemNotice"
import { errorMessage } from "../lib/errors"
import { deleteBusinessRecord, getBusinessRecords } from "../data/businessRecords"
import {
  loadBusinessDay,
  loadStoreEmployeeOptions,
  saveBusinessDay,
  type BusinessDayAttendance,
  type StoreEmployeeOption,
} from "../data/businessDay"
import { getProducts, getStores } from "../data/settings"
import { getMenuItems, getMenuSalesForRecords, type MenuItem, type MenuSale } from "../data/menu"
import { compareProductCodes } from "../lib/productSort"
import { menuSalesExportSheets } from "../lib/menuSalesExport"
import { useModulePermissions } from "../context/PermissionContext"
import {
  currentMonthLocal,
  formatMoney,
  parseMoney,
  todayLocalISO,
  type BusinessRecord,
  type BusinessRecordForm,
  type Product,
  type Store,
} from "../types/domain"

const blank = (): BusinessRecordForm => ({
  businessDate: todayLocalISO(),
  storeId: "",
  cashAmount: "",
  electronicPaymentAmount: "",
  deliveryPlatformAmount: "",
  employeeMealCardAmount: "",
  monthlyCustomerAmount: "",
  pendingSettlementAmount: "",
  note: "",
})
const trimTime = (value: string) => (value ? value.slice(0, 5) : "")

function hoursFor(row: BusinessDayAttendance): number | null {
  if (!row.actualStartTime || !row.actualEndTime) return null
  const [sh, sm] = row.actualStartTime.split(":").map(Number)
  const [eh, em] = row.actualEndTime.split(":").map(Number)
  if (![sh, sm, eh, em].every(Number.isFinite)) return null
  let minutes = eh * 60 + em - (sh * 60 + sm)
  if (minutes < 0 || row.crossesMidnight) minutes += 24 * 60
  minutes -= Math.max(0, Number(row.breakMinutes) || 0)
  return Math.max(0, Math.round((minutes / 60) * 100) / 100)
}

function timeFromHours(hours: number): string {
  const minutes = Math.max(0, Math.min(1439, Math.round(hours * 60)))
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`
}

function attendanceSignature(rows: BusinessDayAttendance[]) {
  return rows
    .map((row) => ({
      employeeId: row.employeeId,
      scheduleId: row.scheduleId,
      actualStartTime: row.actualStartTime,
      actualEndTime: row.actualEndTime,
      crossesMidnight: row.crossesMidnight,
      breakMinutes: Number(row.breakMinutes) || 0,
      note: row.note,
    }))
    .sort((a, b) => a.employeeId.localeCompare(b.employeeId))
}

function formatDateTime(value: string | null) {
  if (!value) return ""
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ""
  return new Intl.DateTimeFormat("zh-TW", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date)
}

export default function BusinessRecordsPage({ createSignal = 0 }: { createSignal?: number }) {
  const permissions = useModulePermissions("business")
  const attendancePermissions = useModulePermissions("attendance")
  const [stores, setStores] = useState<Store[]>([])
  const [records, setRecords] = useState<BusinessRecord[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [productQuantities, setProductQuantities] = useState<Record<string, string>>({})
  const [menus, setMenus] = useState<MenuItem[]>([])
  const [menuQuantities, setMenuQuantities] = useState<Record<string, string>>({})
  const [existingMenuSales, setExistingMenuSales] = useState<MenuSale[]>([])
  const [monthlyMenuSales, setMonthlyMenuSales] = useState<MenuSale[]>([])
  const [productsLoading, setProductsLoading] = useState(false)
  const [form, setForm] = useState<BusinessRecordForm>(blank())
  const [attendance, setAttendance] = useState<BusinessDayAttendance[]>([])
  const [mode, setMode] = useState<"create" | "update">("create")
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(null)
  const [loadingDay, setLoadingDay] = useState(false)
  const [saving, setSaving] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [message, setMessage] = useSystemNoticeState()
  const [loadError, setLoadError] = useState("")
  const [employeeOptions, setEmployeeOptions] = useState<StoreEmployeeOption[]>([])
  const [peopleOpen, setPeopleOpen] = useState(false)
  const [peopleLoading, setPeopleLoading] = useState(false)
  const [tab, setTab] = useState(permissions.create || permissions.update ? "add" : "records")
  const [search, setSearch] = useState("")
  const [month, setMonth] = useState(currentMonthLocal())
  const [storeFilter, setStoreFilter] = useState("")
  const [baselineSignature, setBaselineSignature] = useState("")
  const loadSeq = useRef(0)

  const currentSignature = useMemo(
    () =>
      JSON.stringify({
        cashAmount: form.cashAmount,
        electronicPaymentAmount: form.electronicPaymentAmount,
        deliveryPlatformAmount: form.deliveryPlatformAmount,
        employeeMealCardAmount: form.employeeMealCardAmount,
        monthlyCustomerAmount: form.monthlyCustomerAmount,
        pendingSettlementAmount: form.pendingSettlementAmount,
        note: form.note,
        productQuantities: Object.entries(productQuantities)
          .filter(([, value]) => Number(value) > 0)
          .sort(([a], [b]) => a.localeCompare(b)),
        menuQuantities: Object.entries(menuQuantities)
          .filter(([, value]) => Number(value) > 0)
          .sort(([a], [b]) => a.localeCompare(b)),
        attendance: attendanceSignature(attendance),
      }),
    [
      form.cashAmount,
      form.electronicPaymentAmount,
      form.deliveryPlatformAmount,
      form.employeeMealCardAmount,
      form.monthlyCustomerAmount,
      form.pendingSettlementAmount,
      form.note,
      attendance,
      productQuantities,
      menuQuantities,
    ],
  )
  const dirty = Boolean(baselineSignature) && currentSignature !== baselineSignature

  const loadRecordsAndStores = async () => {
    const [storeList, recordList, productList, menuList] = await Promise.all([
      getStores(),
      getBusinessRecords(),
      getProducts(true),
      getMenuItems(),
    ])
    setStores(storeList)
    setRecords(recordList)
    setProducts(productList)
    setMenus(menuList)
    setForm((current) =>
      current.storeId || storeList.length !== 1
        ? current
        : { ...current, storeId: storeList[0].id },
    )
  }

  useEffect(() => {
    void loadRecordsAndStores().catch((error) => setLoadError(errorMessage(error, "載入失敗")))
  }, [])

  useEffect(() => {
    if (createSignal <= 0 || !(permissions.create || permissions.update)) return
    if (dirty && !window.confirm("目前有尚未儲存的修改，確定要離開嗎？")) return
    setBaselineSignature("")
    setForm((current) => ({ ...blank(), storeId: current.storeId }))
    setAttendance([])
    setProductQuantities({})
    setMenuQuantities({})
    setExistingMenuSales([])
    setMode("create")
    setLastUpdatedAt(null)
    setMessage("")
    setLoadError("")
    setTab("add")
  }, [createSignal, permissions.create, permissions.update])

  const loadSelectedDay = async (businessDate: string, storeId: string) => {
    if (!businessDate || !storeId) {
      setBaselineSignature("")
      setAttendance([])
      setProductQuantities({})
      setMode("create")
      setLastUpdatedAt(null)
      return
    }
    const seq = ++loadSeq.current
    setLoadingDay(true)
    setLoadError("")
    setMessage("")
    try {
      const loaded = await loadBusinessDay(businessDate, storeId)
      if (seq !== loadSeq.current) return
      const nextForm: BusinessRecordForm = {
        businessDate,
        storeId,
        cashAmount: loaded.business.cashAmount ? String(loaded.business.cashAmount) : "",
        electronicPaymentAmount: loaded.business.electronicPaymentAmount
          ? String(loaded.business.electronicPaymentAmount)
          : "",
        deliveryPlatformAmount: loaded.business.deliveryPlatformAmount
          ? String(loaded.business.deliveryPlatformAmount)
          : "",
        employeeMealCardAmount: loaded.business.employeeMealCardAmount
          ? String(loaded.business.employeeMealCardAmount)
          : "",
        monthlyCustomerAmount: loaded.business.monthlyCustomerAmount
          ? String(loaded.business.monthlyCustomerAmount)
          : "",
        pendingSettlementAmount: loaded.business.pendingSettlementAmount
          ? String(loaded.business.pendingSettlementAmount)
          : "",
        note: loaded.business.note,
      }
      const nextAttendance = loaded.attendance.map((row) => ({
        ...row,
        actualStartTime: trimTime(row.actualStartTime),
        actualEndTime: trimTime(row.actualEndTime),
      }))
      setForm(nextForm)
      setAttendance(nextAttendance)
      setProductQuantities(loaded.productQuantities)
      setMenuQuantities(loaded.menuQuantities)
      setExistingMenuSales(loaded.menuSales)
      setMode(loaded.mode)
      setLastUpdatedAt(loaded.business.updatedAt)
      setBaselineSignature(
        JSON.stringify({
          cashAmount: nextForm.cashAmount,
          electronicPaymentAmount: nextForm.electronicPaymentAmount,
          deliveryPlatformAmount: nextForm.deliveryPlatformAmount,
          employeeMealCardAmount: nextForm.employeeMealCardAmount,
          monthlyCustomerAmount: nextForm.monthlyCustomerAmount,
          pendingSettlementAmount: nextForm.pendingSettlementAmount,
          note: nextForm.note,
          productQuantities: Object.entries(loaded.productQuantities)
            .filter(([, value]) => Number(value) > 0)
            .sort(([a], [b]) => a.localeCompare(b)),
          menuQuantities: Object.entries(loaded.menuQuantities)
            .filter(([, value]) => Number(value) > 0)
            .sort(([a], [b]) => a.localeCompare(b)),
          attendance: attendanceSignature(nextAttendance),
        }),
      )
    } catch (error) {
      if (seq !== loadSeq.current) return
      setLoadError(errorMessage(error, "載入營業資料失敗"))
      setBaselineSignature("")
    } finally {
      if (seq === loadSeq.current) setLoadingDay(false)
    }
  }

  useEffect(() => {
    if (tab !== "add" || !form.businessDate || !form.storeId) return
    void loadSelectedDay(form.businessDate, form.storeId)
  }, [tab, form.businessDate, form.storeId])

  const changeContext = (nextDate: string, nextStoreId: string) => {
    if (
      dirty &&
      !window.confirm("目前有尚未儲存的修改，切換日期或門市會放棄這些修改，確定繼續嗎？")
    )
      return
    setBaselineSignature("")
    setAttendance([])
    setProductQuantities({})
    setMenuQuantities({})
    setExistingMenuSales([])
    setForm((current) => ({
      ...current,
      businessDate: nextDate,
      storeId: nextStoreId,
      cashAmount: "",
      electronicPaymentAmount: "",
      deliveryPlatformAmount: "",
      employeeMealCardAmount: "",
      monthlyCustomerAmount: "",
      pendingSettlementAmount: "",
      note: "",
    }))
  }

  const storeName = (id: string) => stores.find((store) => store.id === id)?.name ?? id
  const isFactory = stores.find((store) => store.id === form.storeId)?.storeType === "factory"
  const income =
    parseMoney(form.cashAmount) +
    parseMoney(form.electronicPaymentAmount) +
    parseMoney(form.deliveryPlatformAmount) +
    parseMoney(form.employeeMealCardAmount) +
    parseMoney(form.monthlyCustomerAmount) +
    parseMoney(form.pendingSettlementAmount)
  const menuSubtotal = Object.entries(menuQuantities).reduce((total, [id, value]) => {
    const menu = menus.find((item) => item.id === id)
    const saved = existingMenuSales.find((item) => item.menuItemId === id)
    const price =
      saved && saved.quantity === Number(value)
        ? saved.unitPrice
        : (menu?.stores.find((item) => item.storeId === form.storeId && item.active)?.price ??
          saved?.unitPrice ??
          0)
    return total + Number(value || 0) * price
  }, 0)
  const unsettled =
    parseMoney(form.monthlyCustomerAmount) + parseMoney(form.pendingSettlementAmount)
  const laborPreview = attendance.reduce((sum, row) => {
    if (row.laborCost == null) return sum
    if (row.employeeTypeCode !== "part_time" || !row.workedHours || row.workedHours <= 0)
      return sum + row.laborCost
    const currentHours = hoursFor(row)
    if (currentHours == null) return sum + row.laborCost
    return sum + (row.laborCost / row.workedHours) * currentHours
  }, 0)
  const pendingCostCount = attendance.filter((row) => row.laborCost == null).length

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return records.filter(
      (record) =>
        (!month || record.businessDate.startsWith(month)) &&
        (!storeFilter || record.storeId === storeFilter) &&
        (!q ||
          record.businessDate.includes(q) ||
          storeName(record.storeId).toLowerCase().includes(q) ||
          record.note.toLowerCase().includes(q)),
    )
  }, [records, month, storeFilter, search, stores])

  useEffect(() => {
    if (tab !== "products") return
    let cancelled = false
    setProductsLoading(true)
    setLoadError("")
    void getMenuSalesForRecords(filtered.map((record) => record.id))
      .then((menuRows) => {
        if (!cancelled) setMonthlyMenuSales(menuRows)
      })
      .catch((error) => {
        if (!cancelled) setLoadError(errorMessage(error, "載入菜單統計失敗"))
      })
      .finally(() => {
        if (!cancelled) setProductsLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [tab, filtered])

  const menuSummary = useMemo(() => {
    const map = new Map<
      string,
      { code: string; name: string; quantity: number; salesAmount: number; foodCost: number }
    >()
    for (const row of monthlyMenuSales) {
      const previous = map.get(row.menuItemId)
      map.set(row.menuItemId, {
        code: row.code,
        name: row.name,
        quantity: (previous?.quantity ?? 0) + row.quantity,
        salesAmount: (previous?.salesAmount ?? 0) + row.quantity * row.unitPrice,
        foodCost: (previous?.foodCost ?? 0) + row.quantity * row.unitFoodCost,
      })
    }
    return [...map.values()].sort(compareProductCodes)
  }, [monthlyMenuSales])

  const exportMenuSales = async () => {
    if (!permissions.export || !filtered.length) return
    setExporting(true)
    setMessage("")
    setLoadError("")
    try {
      const sales = await getMenuSalesForRecords(filtered.map((record) => record.id))
      const { downloadManagementWorkbook } = await import("../lib/managementWorkbook")
      const dates = filtered.map((record) => record.businessDate).sort()
      await downloadManagementWorkbook(
        [
          {
            name: "營業紀錄",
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
            rows: filtered.map((record) => [
              record.businessDate,
              storeName(record.storeId),
              record.cashAmount,
              record.electronicPaymentAmount,
              record.deliveryPlatformAmount,
              record.employeeMealCardAmount,
              record.monthlyCustomerAmount,
              record.pendingSettlementAmount,
              record.revenue,
              record.note,
            ]),
          },
          ...menuSalesExportSheets(filtered, sales, stores),
        ],
        {
          start: dates[0],
          end: dates.at(-1)!,
          storeLabel: storeFilter ? storeName(storeFilter) : "所有可查看門市",
          storeNames: [...new Set(filtered.map((record) => storeName(record.storeId)))],
          foodCostCategoryLabels: [],
          wasteRatioBasis: "revenue",
        },
      )
      setMessage("✓ 菜單銷售 Excel 已下載")
    } catch (error) {
      setLoadError(errorMessage(error, "匯出失敗"))
    } finally {
      setExporting(false)
    }
  }

  const updateAttendance = (employeeId: string, patch: Partial<BusinessDayAttendance>) => {
    setMessage("")
    setAttendance((rows) =>
      rows.map((row) => (row.employeeId === employeeId ? { ...row, ...patch } : row)),
    )
  }

  const removeAttendance = (employeeId: string) => {
    setMessage("")
    setAttendance((rows) => rows.filter((row) => row.employeeId !== employeeId))
  }

  const openPeople = async () => {
    if (!form.businessDate || !form.storeId) return
    setPeopleOpen(true)
    setPeopleLoading(true)
    setLoadError("")
    try {
      setEmployeeOptions(await loadStoreEmployeeOptions(form.businessDate, form.storeId))
    } catch (error) {
      setLoadError(errorMessage(error, "載入人員失敗"))
      setPeopleOpen(false)
    } finally {
      setPeopleLoading(false)
    }
  }

  const addPerson = (option: StoreEmployeeOption) => {
    if (attendance.some((row) => row.employeeId === option.employeeId)) return
    if (option.alreadyAttended && !option.alreadyAttendedThisStore) return
    setAttendance((rows) => [
      ...rows,
      {
        id: option.attendanceId,
        employeeId: option.employeeId,
        employeeName: option.employeeName,
        employeeTypeCode: option.employeeTypeCode,
        employeeTypeName: option.employeeTypeName,
        positionName: option.positionName,
        scheduleId: option.scheduleId,
        actualStartTime: trimTime(option.scheduledStartTime),
        actualEndTime: trimTime(option.scheduledEndTime),
        crossesMidnight: Boolean(
          option.scheduledStartTime &&
            option.scheduledEndTime &&
            option.scheduledEndTime < option.scheduledStartTime,
        ),
        breakMinutes: 0,
        workedHours: null,
        laborCost: null,
        note: "",
        source: option.scheduled ? "schedule" : "manual",
      },
    ])
    setPeopleOpen(false)
  }

  const save = async () => {
    try {
      if (mode === "update" && !permissions.update) throw new Error("你沒有修改營業紀錄的權限")
      if (mode === "create" && !permissions.create) throw new Error("你沒有新增營業紀錄的權限")
      if (!form.businessDate || !form.storeId) throw new Error("請選擇日期與門市")
      if (!Object.values(menuQuantities).some((value) => Number(value) > 0))
        throw new Error("請至少填寫一項菜單餐數")
      if (!isFactory && income <= 0) throw new Error("一般門市請填寫實際金額")
      if (isFactory) {
        const missingPrice = Object.entries(menuQuantities).find(
          ([id, value]) =>
            Number(value) > 0 &&
            !(
              existingMenuSales.find(
                (sale) => sale.menuItemId === id && sale.quantity === Number(value),
              )?.unitPrice ||
              menus
                .find((menu) => menu.id === id)
                ?.stores.find((price) => price.storeId === form.storeId && price.active)?.price
            ),
        )
        if (missingPrice)
          throw new Error("科技廠菜單售價尚未設定，請先到系統設定 → 菜單填寫此店售價")
      }
      const invalidPartTime = attendance.find(
        (row) =>
          row.employeeTypeCode === "part_time" && (!row.actualStartTime || !row.actualEndTime),
      )
      if (invalidPartTime)
        throw new Error(`${invalidPartTime.employeeName} 為工讀人員，請填寫實際時數`)
      setSaving(true)
      setMessage("")
      setLoadError("")
      const result = await saveBusinessDay(form, attendance, productQuantities, menuQuantities)
      setMessage(result.saveMode === "updated" ? "✓ 已更新" : "✓ 已儲存")
      await Promise.all([loadSelectedDay(form.businessDate, form.storeId), loadRecordsAndStores()])
    } catch (error) {
      setMessage(errorMessage(error, "儲存失敗"))
    } finally {
      setSaving(false)
    }
  }

  const edit = (record: BusinessRecord) => {
    if (!permissions.update) return
    if (dirty && !window.confirm("目前有尚未儲存的修改，確定要載入其他紀錄嗎？")) return
    setBaselineSignature("")
    setForm({
      businessDate: record.businessDate,
      storeId: record.storeId,
      cashAmount: "",
      electronicPaymentAmount: "",
      deliveryPlatformAmount: "",
      employeeMealCardAmount: "",
      monthlyCustomerAmount: "",
      pendingSettlementAmount: "",
      note: "",
    })
    setAttendance([])
    setProductQuantities({})
    setMenuQuantities({})
    setExistingMenuSales([])
    setTab("add")
  }

  const remove = async (record: BusinessRecord) => {
    if (!permissions.delete) return
    if (
      !window.confirm(`確定刪除 ${record.businessDate} ${storeName(record.storeId)} 的營業紀錄？`)
    )
      return
    try {
      await deleteBusinessRecord(record.id)
      await loadRecordsAndStores()
      setMessage("營業紀錄已刪除")
    } catch (error) {
      const text = errorMessage(error, "刪除失敗")
      setLoadError(text)
      setMessage(text)
    }
  }

  return (
    <div>
      <PageHead
        eyebrow="BUSINESS"
        title="營業紀錄"
        text="選擇日期與門市後自動載入；同一天已填過就直接更新，不需要重填。"
      />
      <Tabs
        active={tab}
        onChange={(next) => {
          if (next !== tab && dirty && !window.confirm("目前有尚未儲存的修改，確定離開嗎？")) return
          setTab(next)
        }}
        items={[
          ...(permissions.create || permissions.update ? [{ id: "add", label: "營業填寫" }] : []),
          { id: "records", label: `紀錄查詢${records.length ? ` (${records.length})` : ""}` },
          { id: "products", label: "菜單統計" },
        ]}
      />

      {tab === "add" ? (
        <Panel
          className="mt-5"
          title={mode === "update" ? "營業紀錄" : "新增營業紀錄"}
          subtitle={
            mode === "update" && lastUpdatedAt
              ? `已建立 · 最後更新 ${formatDateTime(lastUpdatedAt)}`
              : "選擇日期與門市後，系統會自動檢查是否已有紀錄。"
          }
        >
          <div className="grid gap-5 p-6 md:grid-cols-2">
            <Field label="日期">
              <input
                className={inputClass}
                type="date"
                value={form.businessDate}
                onChange={(event) => changeContext(event.target.value, form.storeId)}
              />
            </Field>
            <Field label="門市">
              <select
                className={inputClass}
                value={form.storeId}
                onChange={(event) => changeContext(form.businessDate, event.target.value)}
              >
                <option value="">請選擇門市</option>
                {stores.map((store) => (
                  <option key={store.id} value={store.id}>
                    {store.name}
                  </option>
                ))}
              </select>
            </Field>

            {loadingDay ? (
              <div className="md:col-span-2 grid gap-3 md:grid-cols-2">
                <div className="loading-sheen h-20 rounded-md border border-zinc-900 bg-[#070707]" />
                <div className="loading-sheen h-20 rounded-md border border-zinc-900 bg-[#070707]" />
              </div>
            ) : (
              <>
                {!isFactory && (
                  <>
                    <Field label="現金">
                      <input
                        className={inputClass}
                        type="number"
                        min="0"
                        placeholder="0"
                        value={form.cashAmount}
                        onChange={(event) => {
                          setMessage("")
                          setForm({ ...form, cashAmount: event.target.value })
                        }}
                      />
                    </Field>
                    <Field label="電子支付">
                      <input
                        className={inputClass}
                        type="number"
                        min="0"
                        placeholder="0"
                        value={form.electronicPaymentAmount}
                        onChange={(event) => {
                          setMessage("")
                          setForm({ ...form, electronicPaymentAmount: event.target.value })
                        }}
                      />
                    </Field>
                    <Field label="外送平台">
                      <input
                        className={inputClass}
                        type="number"
                        min="0"
                        placeholder="0"
                        value={form.deliveryPlatformAmount}
                        onChange={(event) => {
                          setMessage("")
                          setForm({ ...form, deliveryPlatformAmount: event.target.value })
                        }}
                      />
                    </Field>
                    <Field label="員工刷餐">
                      <input
                        className={inputClass}
                        type="number"
                        min="0"
                        step="0.01"
                        placeholder="0"
                        value={form.employeeMealCardAmount}
                        onChange={(event) => {
                          setMessage("")
                          setForm({ ...form, employeeMealCardAmount: event.target.value })
                        }}
                      />
                    </Field>
                    <Field label="月結客戶">
                      <input
                        className={inputClass}
                        type="number"
                        min="0"
                        step="0.01"
                        placeholder="0"
                        value={form.monthlyCustomerAmount}
                        onChange={(event) => {
                          setMessage("")
                          setForm({ ...form, monthlyCustomerAmount: event.target.value })
                        }}
                      />
                    </Field>
                    <Field label="待結款項">
                      <input
                        className={inputClass}
                        type="number"
                        min="0"
                        step="0.01"
                        placeholder="0"
                        value={form.pendingSettlementAmount}
                        onChange={(event) => {
                          setMessage("")
                          setForm({ ...form, pendingSettlementAmount: event.target.value })
                        }}
                      />
                    </Field>
                    <Field label="菜單原價估算（餐數 × 本店售價）" wide>
                      <div className="flex h-14 items-center rounded-md border border-zinc-700 bg-black px-4 text-2xl font-semibold text-white">
                        {formatMoney(menuSubtotal)}
                      </div>
                    </Field>
                    <div className="md:col-span-2 rounded-md border border-zinc-800 bg-[#080808] p-4 text-sm text-zinc-300">
                      <div className="flex justify-between gap-3">
                        <span>實際收款與應收合計</span>
                        <strong>{formatMoney(income)}</strong>
                      </div>
                      <div className="mt-2 flex justify-between gap-3">
                        <span>原價與實收差額（折扣／其他差異）</span>
                        <strong>{formatMoney(menuSubtotal - income)}</strong>
                      </div>
                      <p className="mt-2 text-xs text-zinc-500">
                        月結與待結 {formatMoney(unsettled)}{" "}
                        已列入實收與應收；差額不能推算哪項菜單或幾餐享有折扣。所有店面都需填餐數。
                      </p>
                    </div>
                  </>
                )}
                {isFactory && (
                  <div className="md:col-span-2 rounded-md border border-zinc-800 bg-[#080808] p-4 text-sm text-zinc-300">
                    科技廠只需填菜單餐數；營業額依此門市的菜單售價自動計算。
                  </div>
                )}

                <div className="md:col-span-2 overflow-hidden rounded-lg border border-zinc-700 bg-black">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 px-4 py-3">
                    <div>
                      <div className="text-sm font-medium text-white">當日菜單銷售</div>
                      <div className="mt-1 text-xs text-zinc-400">
                        選擇本店菜單並填餐數；一般門市另填實際金額，科技廠依菜單售價計算。
                      </div>
                    </div>
                    <span className="text-xs text-zinc-400">
                      已填 {Object.values(menuQuantities).filter((v) => Number(v) > 0).length} 項
                    </span>
                  </div>
                  <div className="p-4">
                    <Field label="選擇菜單">
                      <select
                        className={inputClass}
                        value=""
                        disabled={!form.storeId}
                        onChange={(event) => {
                          const id = event.target.value
                          if (id)
                            setMenuQuantities((current) => ({
                              ...current,
                              [id]: current[id] ?? "",
                            }))
                        }}
                      >
                        <option value="">
                          {form.storeId ? "請選擇此門市菜單" : "請先選擇門市"}
                        </option>
                        {menus
                          .filter(
                            (menu) =>
                              menu.active &&
                              menu.stores.some((p) => p.storeId === form.storeId && p.active) &&
                              !(menu.id in menuQuantities),
                          )
                          .map((menu) => (
                            <option key={menu.id} value={menu.id}>
                              {menu.code} · {menu.name}
                            </option>
                          ))}
                      </select>
                    </Field>
                  </div>
                  <div className="space-y-2 px-4 pb-4">
                    {Object.entries(menuQuantities).map(([id, value]) => {
                      const menu = menus.find((item) => item.id === id)
                      const saved = existingMenuSales.find((item) => item.menuItemId === id)
                      const active = Boolean(
                        menu?.active &&
                          menu.stores.some((p) => p.storeId === form.storeId && p.active),
                      )
                      const count = Number(value || 0)
                      const unchanged = Boolean(saved && saved.quantity === count)
                      const price = unchanged
                        ? (saved?.unitPrice ?? 0)
                        : active
                          ? (menu?.stores.find((p) => p.storeId === form.storeId)?.price ?? 0)
                          : (saved?.unitPrice ?? 0)
                      const foodCost = unchanged
                        ? (saved?.unitFoodCost ?? 0)
                        : active
                          ? (menu?.recipes.reduce(
                              (sum, r) =>
                                sum +
                                r.quantityBase *
                                  (products.find((p) => p.id === r.productId)?.referenceCost ?? 0),
                              0,
                            ) ?? 0)
                          : (saved?.unitFoodCost ?? 0)
                      const name = menu?.name ?? saved?.name ?? "已刪除菜單"
                      return (
                        <div
                          key={id}
                          className="grid gap-3 rounded-md border border-zinc-800 p-3 sm:grid-cols-[minmax(0,1fr)_150px_auto] sm:items-end"
                        >
                          <div className="min-w-0 text-sm text-white">
                            <strong>
                              {menu?.code ?? saved?.code} · {name}
                            </strong>
                            {!active && (
                              <div className="mt-1 text-xs text-amber-400">
                                此菜單目前未上架；保留原餐數可更新其他欄位，不能修改餐數。
                              </div>
                            )}
                            <div className="mt-1 text-xs text-zinc-400">
                              售價 {formatMoney(price)}／餐 · 參考食材成本 {formatMoney(foodCost)}
                              ／餐
                            </div>
                            <div className="mt-1 text-xs text-zinc-400">
                              {count > 0
                                ? `${count} 餐 · 售價小計 ${formatMoney(price * count)} · 食材成本 ${formatMoney(foodCost * count)}`
                                : "請填餐數"}
                            </div>
                          </div>
                          <Field label="餐數">
                            <input
                              className={inputClass}
                              type="number"
                              min="0"
                              step="1"
                              inputMode="numeric"
                              disabled={!active}
                              aria-label={`${name}餐數`}
                              value={value}
                              onChange={(event) =>
                                setMenuQuantities((current) => ({
                                  ...current,
                                  [id]: event.target.value,
                                }))
                              }
                            />
                          </Field>
                          <SecondaryButton
                            onClick={() =>
                              setMenuQuantities((current) => {
                                const next = { ...current }
                                delete next[id]
                                return next
                              })
                            }
                          >
                            <X size={15} />
                            移除
                          </SecondaryButton>
                        </div>
                      )
                    })}
                    {!Object.keys(menuQuantities).length && (
                      <div className="rounded-md border border-dashed border-zinc-800 p-5 text-center text-sm text-zinc-500">
                        尚未選擇菜單；可在系統設定 → 菜單建立品項。
                      </div>
                    )}
                    {Object.values(menuQuantities).some((value) => Number(value) > 0) && (
                      <div className="flex flex-wrap justify-between gap-2 rounded-md border border-zinc-800 bg-[#0b0b0b] px-4 py-3 text-sm">
                        <span className="text-zinc-400">
                          {isFactory ? "科技廠營業額" : "菜單原價估算"}
                        </span>
                        <strong className="text-white">{formatMoney(menuSubtotal)}</strong>
                      </div>
                    )}
                  </div>
                </div>

                {!isFactory && attendancePermissions.view && (
                  <div className="md:col-span-2 overflow-hidden rounded-lg border border-zinc-800 bg-black">
                    <div className="flex items-center justify-between gap-3 border-b border-zinc-800 px-4 py-3.5">
                      <div>
                        <div className="text-sm font-medium text-white">當日出勤</div>
                        <div className="mt-1 text-[11px] text-zinc-600">
                          排班只作為預帶；儲存後以這裡確認的人員計算實際人事成本。
                        </div>
                      </div>
                      {(attendancePermissions.create || attendancePermissions.update) && (
                        <SecondaryButton
                          onClick={() => void openPeople()}
                          disabled={!form.storeId || !form.businessDate}
                        >
                          <Plus size={15} />
                          新增人員
                        </SecondaryButton>
                      )}
                    </div>

                    {attendance.length === 0 ? (
                      <div className="px-5 py-10 text-center text-sm text-zinc-600">
                        目前尚未選擇出勤人員
                      </div>
                    ) : (
                      <div className="divide-y divide-zinc-900">
                        {attendance.map((row) => {
                          const worked = hoursFor(row)
                          return (
                            <div key={row.employeeId} className="px-4 py-4">
                              <div className="flex items-start gap-3">
                                <button
                                  type="button"
                                  disabled={
                                    row.id
                                      ? !attendancePermissions.delete
                                      : !attendancePermissions.create
                                  }
                                  onClick={() => removeAttendance(row.employeeId)}
                                  className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border border-white bg-white text-black transition active:scale-90 disabled:cursor-not-allowed disabled:opacity-40"
                                  title="取消出勤"
                                >
                                  <Check size={13} />
                                </button>
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                    <span className="font-medium text-white">
                                      {row.employeeName}
                                    </span>
                                    <span className="text-xs text-zinc-500">
                                      {row.employeeTypeName}
                                      {row.positionName ? ` · ${row.positionName}` : ""}
                                    </span>
                                    {row.source === "schedule" && (
                                      <span className="rounded border border-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-600">
                                        排班帶入
                                      </span>
                                    )}
                                  </div>
                                  {row.employeeTypeCode === "part_time" ? (
                                    <div className="mt-3 max-w-xs">
                                      <Field label="實際時數">
                                        <div className="relative">
                                          <input
                                            disabled={
                                              row.id
                                                ? !attendancePermissions.update
                                                : !attendancePermissions.create
                                            }
                                            className={`${inputClass} pr-14`}
                                            type="number"
                                            min="0.01"
                                            max="23.98"
                                            step="0.25"
                                            placeholder="例如 8"
                                            value={worked ?? ""}
                                            onChange={(event) => {
                                              const hours = Math.max(
                                                0,
                                                Number(event.target.value) || 0,
                                              )
                                              updateAttendance(row.employeeId, {
                                                actualStartTime: hours > 0 ? "00:00" : "",
                                                actualEndTime:
                                                  hours > 0 ? timeFromHours(hours) : "",
                                                crossesMidnight: false,
                                                breakMinutes: 0,
                                              })
                                            }}
                                          />
                                          <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-xs text-zinc-500">
                                            小時
                                          </span>
                                        </div>
                                      </Field>
                                      <div className="mt-2 flex items-center gap-2 text-xs text-zinc-500">
                                        <Clock3 size={13} />
                                        <span>可輸入小數，例如 7.5</span>
                                      </div>
                                    </div>
                                  ) : (
                                    <div className="mt-2 text-xs text-zinc-600">
                                      正職已確認出勤；如需紀錄實際時間可於人事出勤管理補充。
                                    </div>
                                  )}
                                </div>
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    )}

                    <div className="flex items-center justify-between border-t border-zinc-800 px-4 py-4">
                      <div>
                        <div className="text-xs text-zinc-500">當日人事成本</div>
                        {pendingCostCount > 0 && (
                          <div className="mt-1 text-[10px] text-zinc-700">
                            {pendingCostCount} 位新出勤將於儲存後由 Supabase 精算
                          </div>
                        )}
                      </div>
                      <div className="text-xl font-semibold text-white">
                        {formatMoney(laborPreview)}
                      </div>
                    </div>
                  </div>
                )}

                <Field label="備註" wide>
                  <textarea
                    className={`${inputClass} h-auto min-h-28 py-3`}
                    placeholder="選填"
                    value={form.note}
                    onChange={(event) => {
                      setMessage("")
                      setForm({ ...form, note: event.target.value })
                    }}
                  />
                </Field>
              </>
            )}
          </div>

          {(loadError || message) && (
            <div
              className={`mx-6 mb-1 flex items-center gap-2 rounded-md border px-3 py-2.5 text-sm ${loadError || (!message.startsWith("✓") && message) ? "border-red-500/20 bg-red-500/5 text-red-400" : "border-green-500/20 bg-green-500/5 text-green-400"}`}
            >
              {loadError ? <AlertTriangle size={15} /> : <Check size={15} />}
              <span>{loadError || message}</span>
            </div>
          )}

          <div className="flex flex-col gap-3 border-t border-zinc-800 px-6 py-5 sm:flex-row sm:items-center sm:justify-between">
            <span className="text-xs text-zinc-600">
              {dirty
                ? "尚未儲存修改"
                : mode === "update"
                  ? "已載入當日資料"
                  : form.storeId
                    ? "尚未建立"
                    : "請先選擇門市"}
            </span>
            <PrimaryButton
              onClick={() => void save()}
              disabled={
                saving ||
                loadingDay ||
                !form.storeId ||
                (mode === "update" ? !permissions.update : !permissions.create)
              }
            >
              {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}{" "}
              {saving ? "儲存中..." : mode === "update" ? "更新" : "儲存"}
            </PrimaryButton>
          </div>
        </Panel>
      ) : tab === "records" ? (
        <Panel className="mt-5">
          <div className="grid gap-3 border-b border-zinc-800 p-5 md:grid-cols-[1fr_180px_180px]">
            <div className="relative">
              <Search
                size={16}
                className="absolute left-4 top-1/2 -translate-y-1/2 text-zinc-500"
              />
              <input
                className={`${inputClass} pl-11`}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="搜尋日期、門市、備註..."
              />
            </div>
            <input
              className={inputClass}
              type="month"
              value={month}
              onChange={(event) => setMonth(event.target.value)}
            />
            <select
              className={inputClass}
              value={storeFilter}
              onChange={(event) => setStoreFilter(event.target.value)}
            >
              <option value="">所有門市</option>
              {stores.map((store) => (
                <option key={store.id} value={store.id}>
                  {store.name}
                </option>
              ))}
            </select>
            {permissions.export && (
              <div className="md:col-span-3 flex flex-wrap items-center gap-3">
                <SecondaryButton
                  onClick={() => void exportMenuSales()}
                  disabled={exporting || !filtered.length}
                >
                  {exporting ? (
                    <Loader2 size={16} className="animate-spin" />
                  ) : (
                    <Download size={16} />
                  )}
                  匯出菜單銷售 Excel
                </SecondaryButton>
                <span className="text-xs text-zinc-500">依目前月份、門市與搜尋結果匯出 .xlsx</span>
              </div>
            )}
          </div>
          {(loadError || message) && (
            <div
              role="status"
              className={`px-5 py-3 text-sm ${loadError ? "text-red-400" : "text-zinc-300"}`}
            >
              {loadError || message}
            </div>
          )}
          <div className="overflow-x-auto">
            {filtered.length === 0 ? (
              <EmptyState text="目前沒有符合條件的營業紀錄" />
            ) : (
              <table className="w-full min-w-[1300px] text-sm">
                <thead className="bg-[#050505] text-left text-xs text-zinc-500">
                  <tr>
                    <th className="px-5 py-4">日期</th>
                    <th className="px-5 py-4">門市</th>
                    <th className="px-5 py-4 text-right">收入合計</th>
                    <th className="px-5 py-4 text-right">現金</th>
                    <th className="px-5 py-4 text-right">電子支付</th>
                    <th className="px-5 py-4 text-right">外送平台</th>
                    <th className="px-5 py-4 text-right">員工刷餐</th>
                    <th className="px-5 py-4 text-right">月結客戶</th>
                    <th className="px-5 py-4 text-right">待結款項</th>
                    <th className="px-5 py-4">備註</th>
                    <th className="px-5 py-4 text-right">操作</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((record) => (
                    <tr key={record.id} className="border-t border-zinc-800 hover:bg-white/[0.02]">
                      <td className="px-5 py-4 text-zinc-300">{record.businessDate}</td>
                      <td className="px-5 py-4 text-zinc-200">{storeName(record.storeId)}</td>
                      <td className="px-5 py-4 text-right font-medium text-white">
                        {formatMoney(record.revenue)}
                      </td>
                      <td className="px-5 py-4 text-right text-zinc-300">
                        {formatMoney(record.cashAmount)}
                      </td>
                      <td className="px-5 py-4 text-right text-zinc-300">
                        {formatMoney(record.electronicPaymentAmount)}
                      </td>
                      <td className="px-5 py-4 text-right text-zinc-300">
                        {formatMoney(record.deliveryPlatformAmount)}
                      </td>
                      <td className="px-5 py-4 text-right text-zinc-300">
                        {formatMoney(record.employeeMealCardAmount)}
                      </td>
                      <td className="px-5 py-4 text-right text-zinc-300">
                        {formatMoney(record.monthlyCustomerAmount)}
                      </td>
                      <td className="px-5 py-4 text-right text-zinc-300">
                        {formatMoney(record.pendingSettlementAmount)}
                      </td>
                      <td className="max-w-64 truncate px-5 py-4 text-zinc-500">
                        {record.note || "—"}
                      </td>
                      <td className="px-5 py-4 text-right">
                        {permissions.update && (
                          <button
                            onClick={() => edit(record)}
                            className="mr-1 rounded-lg p-2 text-zinc-500 hover:bg-zinc-800 hover:text-white"
                          >
                            <Edit3 size={15} />
                          </button>
                        )}
                        {permissions.delete && (
                          <button
                            onClick={() => void remove(record)}
                            className="rounded-lg p-2 text-zinc-500 hover:bg-red-500/10 hover:text-red-400"
                          >
                            <Trash2 size={15} />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </Panel>
      ) : null}

      {tab === "products" && (
        <Panel
          className="mt-5"
          title="菜單統計"
          subtitle="營業額依已填餐數與該店售價計算；食材成本依儲存當時配方。"
        >
          <div className="grid gap-3 border-b border-zinc-800 p-5 sm:grid-cols-[1fr_180px_180px]">
            <div className="relative">
              <Search
                size={16}
                className="absolute left-4 top-1/2 -translate-y-1/2 text-zinc-500"
              />
              <input
                className={`${inputClass} pl-11`}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="搜尋日期、門市、備註..."
              />
            </div>
            <input
              className={inputClass}
              type="month"
              value={month}
              onChange={(event) => setMonth(event.target.value)}
            />
            <select
              className={inputClass}
              value={storeFilter}
              onChange={(event) => setStoreFilter(event.target.value)}
            >
              <option value="">所有門市</option>
              {stores.map((store) => (
                <option key={store.id} value={store.id}>
                  {store.name}
                </option>
              ))}
            </select>
          </div>
          {loadError && <p className="px-5 py-3 text-sm text-red-400">{loadError}</p>}
          <div className="border-b border-zinc-800 p-5">
            <div className="mb-3 text-sm font-medium text-white">菜單銷售</div>
            {productsLoading ? (
              <div className="text-sm text-zinc-400">統計中…</div>
            ) : menuSummary.length ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[650px] text-sm">
                  <thead className="bg-zinc-950 text-left text-zinc-300">
                    <tr>
                      <th className="px-4 py-3">代碼</th>
                      <th className="px-4 py-3">菜單</th>
                      <th className="px-4 py-3 text-right">餐數</th>
                      <th className="px-4 py-3 text-right">售價小計</th>
                      <th className="px-4 py-3 text-right">參考食材成本</th>
                      <th className="px-4 py-3 text-right">參考毛利</th>
                    </tr>
                  </thead>
                  <tbody>
                    {menuSummary.map((row) => (
                      <tr key={row.code} className="border-t border-zinc-800">
                        <td className="px-4 py-3 text-zinc-400">{row.code}</td>
                        <td className="px-4 py-3 text-white">{row.name}</td>
                        <td className="px-4 py-3 text-right tabular-nums">
                          {row.quantity.toLocaleString("zh-TW")}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">
                          {formatMoney(row.salesAmount)}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">
                          {formatMoney(row.foodCost)}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">
                          {formatMoney(row.salesAmount - row.foodCost)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="text-sm text-zinc-500">查詢期間尚無菜單銷售紀錄</div>
            )}
          </div>
        </Panel>
      )}

      {peopleOpen && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm sm:p-5"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setPeopleOpen(false)
          }}
        >
          <div className="modal-enter max-h-[calc(100dvh-2rem)] w-full max-w-xl overflow-hidden rounded-xl border border-zinc-800 bg-[#050505] shadow-2xl">
            <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-4">
              <div>
                <div className="text-sm font-medium text-white">新增出勤人員</div>
                <div className="mt-1 text-xs text-zinc-600">
                  {form.businessDate} · {storeName(form.storeId)}
                </div>
              </div>
              <button
                onClick={() => setPeopleOpen(false)}
                className="rounded-md p-2 text-zinc-600 hover:bg-zinc-900 hover:text-white"
              >
                <X size={17} />
              </button>
            </div>
            <div className="max-h-[65vh] overflow-y-auto p-3">
              {peopleLoading ? (
                <div className="flex items-center justify-center gap-2 py-14 text-sm text-zinc-500">
                  <Loader2 size={16} className="animate-spin" />
                  載入人員...
                </div>
              ) : employeeOptions.length === 0 ? (
                <div className="py-14 text-center text-sm text-zinc-600">沒有可選擇的人員</div>
              ) : (
                <div className="space-y-2">
                  {employeeOptions.map((option) => {
                    const selected = attendance.some((row) => row.employeeId === option.employeeId)
                    const blocked = option.alreadyAttended && !option.alreadyAttendedThisStore
                    return (
                      <button
                        key={option.employeeId}
                        disabled={selected || blocked}
                        onClick={() => addPerson(option)}
                        className={`flex w-full items-center gap-3 rounded-lg border px-4 py-3 text-left transition ${selected ? "border-zinc-900 bg-black text-zinc-700" : blocked ? "cursor-not-allowed border-red-500/10 bg-red-500/[0.02] text-zinc-600" : "border-zinc-800 bg-black text-zinc-300 hover:border-zinc-600 hover:text-white"}`}
                      >
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-zinc-800 bg-[#050505]">
                          <UserPlus size={16} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="font-medium">{option.employeeName}</span>
                            <span className="text-[11px] text-zinc-600">
                              {option.employeeTypeName} · {option.positionName}
                            </span>
                          </div>
                          <div className="mt-1 text-[11px] text-zinc-600">
                            {option.storeRelation === "support" ? "支援人員" : "本店人員"}
                            {option.scheduled ? " · 今日有排班" : ""}
                            {blocked ? ` · 已登記其他門市出勤` : ""}
                          </div>
                        </div>
                        {selected && <span className="text-[11px] text-zinc-700">已選</span>}
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
