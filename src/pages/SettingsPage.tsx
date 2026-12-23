import { useEffect, useMemo, useState } from "react"
import { Play, Plus, RotateCcw, ShieldCheck, Trash2 } from "lucide-react"
import {
  Field,
  PageHead,
  Panel,
  PrimaryButton,
  SecondaryButton,
  Tabs,
  inputClass,
} from "../components/ui"
import { useSystemNoticeState } from "../lib/systemNotice"
import {
  deleteProduct,
  deleteStore,
  getProducts,
  getSettings,
  getStores,
  newProduct,
  saveProduct,
  saveSettings,
  saveStore,
} from "../data/settings"
import {
  deleteAccount,
  getAccounts,
  createUser,
  saveAccount,
  type AccountAdminRow,
} from "../data/admin"
import { getEmployees } from "../data/employees"
import { deleteSupplier, getAllSuppliers, saveSupplier } from "../data/purchases"
import { applyMotionSettings } from "../lib/motion"
import { applyTypographySettings, FONT_PRESETS } from "../lib/typography"
import { useModulePermissions } from "../context/PermissionContext"
import ExportDataPanel from "../components/ExportDataPanel"
import MenuSettingsPanel from "../components/MenuSettingsPanel"
import {
  DEFAULT_SETTINGS,
  PRODUCT_CATEGORY_LABELS,
  UNIT_DIMENSION_LABELS,
  USER_ROLE_LABELS,
  createId,
  type DashboardUiSettings,
  type DataScope,
  type Employee,
  type KpiId,
  type MotionSettings,
  type TypographySettings,
  type PermissionAction,
  type PermissionModule,
  type Product,
  type ProductCategory,
  type Store,
  type Supplier,
  type SystemSettings,
  type UnitDefinition,
  type UnitDimension,
  type UserRole,
} from "../types/domain"
import defaultBrandLogo from "../assets/sixstar-chicken.png"

const permissionModules: Array<[PermissionModule, string]> = [
  ["dashboard", "總覽"],
  ["business", "營業紀錄"],
  ["attendance", "當日出勤"],
  ["purchases", "進貨"],
  ["waste", "報廢"],
  ["fixedCosts", "固定成本"],
  ["variableCosts", "變動成本"],
  ["people", "人員"],
  ["schedule", "排班"],
  ["settings", "系統設定"],
  ["menu", "菜單品項"],
  ["accounts", "帳號管理"],
]
const permissionActions: Array<[PermissionAction, string]> = [
  ["view", "查看"],
  ["create", "新增"],
  ["update", "修改"],
  ["delete", "刪除"],
  ["export", "匯出"],
]
const editableRoles: Array<Exclude<UserRole, "super_admin">> = ["employee", "manager", "admin"]
const kpiOptions: Array<[KpiId, string]> = [
  ["revenue", "收入"],
  ["totalExpenses", "總支出"],
  ["profit", "淨利"],
  ["foodCost", "食材成本"],
  ["packagingCost", "包材"],
  ["otherPurchases", "其他進貨"],
  ["laborCost", "人事"],
  ["fixedCost", "固定成本"],
  ["variableCost", "變動成本"],
  ["wasteAmount", "報廢金額"],
  ["wasteQuantity", "報廢數量"],
]
const moduleLabels: Record<string, string> = {
  business: "營業紀錄",
  purchases: "進貨管理",
  waste: "報廢管理",
  fixedCosts: "固定成本",
  variableCosts: "變動成本",
  people: "員工管理",
  schedule: "排班管理",
}
function presetMotion(preset: MotionSettings["preset"]): MotionSettings {
  if (preset === "minimal")
    return {
      ...DEFAULT_SETTINGS.motion,
      preset,
      pageMs: 130,
      microMs: 90,
      dropdownMs: 120,
      modalMs: 160,
      formMs: 170,
      queryMs: 180,
      listAddMs: 200,
      listDeleteMs: 160,
      successMs: 300,
      errorMs: 220,
      kpiMs: 220,
      chartMs: 300,
      cardStaggerMs: 25,
      shimmerMs: 1300,
      loginIntroMs: 360,
      greenFlowMs: 2600,
      greenGlow: 0.62,
      greenTail: 0.04,
      greenSpacing: 0.5,
      replayCooldownMs: 450,
      viewportThreshold: 0.45,
    }
  if (preset === "standard")
    return {
      ...DEFAULT_SETTINGS.motion,
      preset,
      pageMs: 180,
      microMs: 120,
      dropdownMs: 150,
      modalMs: 210,
      formMs: 220,
      queryMs: 240,
      listAddMs: 260,
      listDeleteMs: 200,
      successMs: 400,
      errorMs: 280,
      kpiMs: 320,
      chartMs: 430,
      cardStaggerMs: 45,
      shimmerMs: 1600,
      loginIntroMs: 500,
      greenFlowMs: 3000,
      greenGlow: 0.78,
      greenTail: 0.05,
      greenSpacing: 0.5,
      replayCooldownMs: 360,
      viewportThreshold: 0.38,
    }
  if (preset === "premium") return { ...DEFAULT_SETTINGS.motion, preset: "premium" }
  return { ...DEFAULT_SETTINGS.motion, preset: "custom" }
}

export default function SettingsPage({
  userRole,
  brandLogo,
  onBrandLogoChange,
}: {
  userRole: UserRole
  brandLogo: string
  onBrandLogoChange: (src: string) => void
}) {
  const managementPermissions = useModulePermissions("settings")
  const menuPermissions = useModulePermissions("menu")
  const accountsPermissions = useModulePermissions("accounts")
  const businessPermissions = useModulePermissions("business")
  const purchasePermissions = useModulePermissions("purchases")
  const wastePermissions = useModulePermissions("waste")
  const fixedCostPermissions = useModulePermissions("fixedCosts")
  const variableCostPermissions = useModulePermissions("variableCosts")
  const peoplePermissions = useModulePermissions("people")
  const schedulePermissions = useModulePermissions("schedule")
  const hasExportAccess = [
    businessPermissions,
    purchasePermissions,
    wastePermissions,
    fixedCostPermissions,
    variableCostPermissions,
    peoplePermissions,
    schedulePermissions,
  ].some((permission) => permission.view && permission.export)
  const [tab, setTab] = useState(
    userRole === "super_admin"
      ? "appearance"
      : managementPermissions.view
        ? "dashboard"
        : menuPermissions.view
          ? "menu"
          : accountsPermissions.view
            ? "accounts"
            : "export",
  )
  const [settings, setSettings] = useState<SystemSettings>(DEFAULT_SETTINGS)
  const [savedSignatures, setSavedSignatures] = useState({
    settings: "",
    stores: "",
    suppliers: "",
    accounts: "",
  })
  const [stores, setStores] = useState<Store[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [persistedProducts, setPersistedProducts] = useState<Product[]>([])
  const [savingProducts, setSavingProducts] = useState(false)
  const [savingChanges, setSavingChanges] = useState(false)
  const [productSearch, setProductSearch] = useState("")
  const [unitSearch, setUnitSearch] = useState("")
  const [message, setMessage] = useSystemNoticeState()
  const [inviteEmail, setInviteEmail] = useState("")
  const [initialPassword, setInitialPassword] = useState("")
  const [inviteRole, setInviteRole] = useState<UserRole>("manager")
  const [inviteStoreIds, setInviteStoreIds] = useState<string[]>([])
  const [, setInviteMessage] = useSystemNoticeState()
  const [accounts, setAccounts] = useState<AccountAdminRow[]>([])
  const [employees, setEmployees] = useState<Employee[]>([])
  const [suppliers, setSuppliers] = useState<Supplier[]>([])
  const [supplierQuery, setSupplierQuery] = useState("")
  const updateSupplier = (id: string, patch: Partial<Supplier>) =>
    setSuppliers((rows) => rows.map((row) => row.id === id ? { ...row, ...patch } : row))
  const [permissionRole, setPermissionRole] = useState<Exclude<UserRole, "super_admin">>("manager")

  const load = async () => {
    const loadedSettings = await getSettings()
    const loadedStores = await getStores(true)
    setSettings(loadedSettings)
    setStores(loadedStores)
    setSavedSignatures((current) => ({
      ...current,
      settings: JSON.stringify(loadedSettings),
      stores: JSON.stringify(loadedStores),
    }))
    setEmployees(await getEmployees())
    if (managementPermissions.view) {
      const loadedProducts = await getProducts(true)
      const loadedSuppliers = await getAllSuppliers()
      setProducts(loadedProducts)
      setPersistedProducts(loadedProducts)
      setSuppliers(loadedSuppliers)
      setSavedSignatures((current) => ({ ...current, suppliers: JSON.stringify(loadedSuppliers) }))
    }
    if (accountsPermissions.view) {
      try {
        const loadedAccounts = (await getAccounts()).filter(
          (account) => account.role !== "super_admin",
        )
        setAccounts(loadedAccounts)
        setSavedSignatures((current) => ({ ...current, accounts: JSON.stringify(loadedAccounts) }))
      } catch {
        setAccounts([])
      }
    }
  }
  useEffect(() => {
    void load()
  }, [])
  useEffect(() => {
    applyMotionSettings(settings.motion)
    applyTypographySettings(settings.typography)
  }, [settings.motion, settings.typography])

  const activeUnits = useMemo(
    () =>
      settings.unitDefinitions
        .filter((u) => u.active)
        .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, "zh-TW")),
    [settings.unitDefinitions],
  )

  const settingsDirty =
    Boolean(savedSignatures.settings) && JSON.stringify(settings) !== savedSignatures.settings
  const storesDirty =
    Boolean(savedSignatures.stores) && JSON.stringify(stores) !== savedSignatures.stores
  const suppliersDirty =
    Boolean(savedSignatures.suppliers) && JSON.stringify(suppliers) !== savedSignatures.suppliers
  const accountsDirty =
    Boolean(savedSignatures.accounts) && JSON.stringify(accounts) !== savedSignatures.accounts
  const savedProducts = persistedProducts
  const changedProducts = products.filter(
    (product) =>
      product.id.startsWith("product_") ||
      JSON.stringify(product) !==
        JSON.stringify(savedProducts.find((saved) => saved.id === product.id)),
  )
  useEffect(() => {
    if (
      !changedProducts.length &&
      !settingsDirty &&
      !storesDirty &&
      !suppliersDirty &&
      !accountsDirty
    )
      return
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ""
    }
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  }, [changedProducts.length, settingsDirty, storesDirty, suppliersDirty, accountsDirty])
  const saveProductChanges = async () => {
    if (savingProducts || !changedProducts.length) return
    const codes = products.map((product) => product.code.trim().toLowerCase()).filter(Boolean)
    if (codes.length !== new Set(codes).size) {
      setMessage("品項代碼重複，請先修改後再儲存")
      return
    }
    const unitChanges = changedProducts.filter((product) => {
      const previous = savedProducts.find((saved) => saved.id === product.id)
      return previous && previous.unit !== product.unit
    })
    if (
      unitChanges.length &&
      !window.confirm(
        `即將更改 ${unitChanges.length} 筆品項的成本單位。原有換算將依目前欄位重建，請確認參考成本及包裝換算數字已填妥。確定儲存？`,
      )
    )
      return
    setSavingProducts(true)
    let savedCount = 0
    const errors: string[] = []
    const nextProducts = [...products]
    const nextBaseline = [...savedProducts]
    for (const product of changedProducts) {
      if (!product.code.trim() || !product.name.trim()) {
        errors.push(`${product.code || "新項目"}：請填寫代碼與名稱`)
        continue
      }
      try {
        const saved = await saveProduct(product)
        const rowIndex = nextProducts.findIndex((item) => item.id === product.id)
        if (rowIndex >= 0) nextProducts[rowIndex] = saved
        const oldIndex = nextBaseline.findIndex((item) => item.id === product.id)
        if (oldIndex >= 0) nextBaseline[oldIndex] = saved
        else nextBaseline.push(saved)
        savedCount += 1
      } catch (error) {
        errors.push(
          `${product.code || product.name}：${error instanceof Error ? error.message : "儲存失敗"}`,
        )
      }
    }
    setPersistedProducts(nextBaseline)
    setProducts(nextProducts)
    setSavingProducts(false)
    setMessage(
      errors.length
        ? `已儲存 ${savedCount} 筆；${errors.length} 筆未成功，內容仍保留，可修正後再按儲存：\n${errors.join("\n")}`
        : `已儲存 ${savedCount} 筆品項變更`,
    )
  }
  const saveCurrentTab = async () => {
    if (savingChanges) return
    setSavingChanges(true)
    try {
      if (settingsDirty || (tab === "finance" && suppliersDirty)) {
        const names = settings.purchaseCategoryDefinitions.map((c) => c.name.trim())
        if (names.some((name) => !name) || new Set(names).size !== names.length)
          throw new Error("進貨分類名稱不能空白或重複")
        if (tab === "finance" && suppliersDirty) {
          const vendors = suppliers.map((s) => s.name.trim().toLowerCase())
          if (vendors.some((name) => !name) || suppliers.some((s) => !s.categories.length))
            throw new Error("請填寫供應商名稱，並至少勾選一個進貨分類")
          if (new Set(vendors).size !== vendors.length)
            throw new Error("供應商名稱重複。請在同一家供應商勾選多個分類")
        }
      }
      if (
        ["appearance", "dashboard", "finance", "accounts", "products"].includes(tab) &&
        settingsDirty
      ) {
        if (!managementPermissions.update) throw new Error("沒有儲存系統設定的權限")
        const saved = await saveSettings(settings)
        setSavedSignatures((current) => ({ ...current, settings: JSON.stringify(saved) }))
        setSettings(saved)
      }
      if (tab === "stores" && storesDirty) {
        if (stores.some((store) => !store.code.trim() || !store.name.trim()))
          throw new Error("門市代碼與名稱不可空白")
        const previous = JSON.parse(savedSignatures.stores) as Store[]
        const saved: Store[] = []
        for (const store of stores) {
          const old = previous.find((item) => item.id === store.id)
          if (!old && !managementPermissions.create) throw new Error("沒有新增門市的權限")
          if (old && JSON.stringify(old) !== JSON.stringify(store) && !managementPermissions.update)
            throw new Error("沒有修改門市的權限")
          const result =
            JSON.stringify(old) === JSON.stringify(store) ? store : await saveStore(store)
          saved.push(result)
          if (result.id !== store.id)
            setStores((current) => current.map((item) => (item.id === store.id ? result : item)))
          setSavedSignatures((current) => ({
            ...current,
            stores: JSON.stringify([
              ...saved,
              ...previous.filter((item) => !saved.some((entry) => entry.id === item.id)),
            ]),
          }))
        }
        setSavedSignatures((current) => ({ ...current, stores: JSON.stringify(saved) }))
        setStores(saved)
      }
      if (tab === "finance" && suppliersDirty) {
        const previous = JSON.parse(savedSignatures.suppliers) as Supplier[]
        const saved: Supplier[] = []
        for (const supplier of suppliers) {
          const old = previous.find((item) => item.id === supplier.id)
          if (!old && !managementPermissions.create) throw new Error("沒有新增供應商的權限")
          if (
            old &&
            JSON.stringify(old) !== JSON.stringify(supplier) &&
            !managementPermissions.update
          )
            throw new Error("沒有修改供應商的權限")
          const result =
            JSON.stringify(old) === JSON.stringify(supplier)
              ? supplier
              : await saveSupplier(supplier)
          saved.push(result)
          if (result.id !== supplier.id)
            setSuppliers((current) =>
              current.map((item) => (item.id === supplier.id ? result : item)),
            )
          setSavedSignatures((current) => ({
            ...current,
            suppliers: JSON.stringify([
              ...saved,
              ...previous.filter((item) => !saved.some((entry) => entry.id === item.id)),
            ]),
          }))
        }
        setSavedSignatures((current) => ({ ...current, suppliers: JSON.stringify(saved) }))
        setSuppliers(saved)
      }
      if (tab === "accounts" && accountsDirty) {
        if (!accountsPermissions.update) throw new Error("沒有修改帳號的權限")
        const previous = JSON.parse(savedSignatures.accounts) as AccountAdminRow[]
        for (const account of accounts)
          if (
            JSON.stringify(previous.find((item) => item.id === account.id)) !==
            JSON.stringify(account)
          )
            await saveAccount(account)
        setSavedSignatures((current) => ({ ...current, accounts: JSON.stringify(accounts) }))
      }
      setMessage("變更已儲存")
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "儲存失敗，未完成的變更仍保留")
    } finally {
      setSavingChanges(false)
    }
  }
  const updateStore = (id: string, patch: Partial<Store>) =>
    setStores((c) => c.map((s) => (s.id === id ? { ...s, ...patch } : s)))
  const updateProduct = (id: string, patch: Partial<Product>) =>
    setProducts((c) =>
      c.map((p) =>
        p.id === id
          ? {
              ...p,
              ...patch,
              ...(patch.unit && patch.unit !== p.unit ? { costUnitId: undefined } : {}),
            }
          : p,
      ),
    )
  const updateAccount = (id: string, patch: Partial<AccountAdminRow>) =>
    setAccounts((c) => c.map((a) => (a.id === id ? { ...a, ...patch } : a)))
  const updateUnit = (id: string, patch: Partial<UnitDefinition>) =>
    setSettings((s) => ({
      ...s,
      unitDefinitions: s.unitDefinitions.map((u) => (u.id === id ? { ...u, ...patch } : u)),
    }))

  const removeSupplier = async (supplier: Supplier) => {
    if (!managementPermissions.delete) {
      setMessage("沒有刪除供應商的權限")
      return
    }
    if (!window.confirm(`刪除供應商「${supplier.name}」？進貨歷史會保留原供應商名稱。`)) return
    try {
      if (!supplier.id.startsWith("supplier_")) await deleteSupplier(supplier.id)
      const remaining = suppliers.filter((s) => s.id !== supplier.id)
      setSuppliers(remaining)
      setSavedSignatures((current) => ({
        ...current,
        suppliers: JSON.stringify(
          (JSON.parse(current.suppliers) as Supplier[]).filter((s) => s.id !== supplier.id),
        ),
      }))
      setMessage("供應商已刪除")
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "刪除失敗")
    }
  }
  const addUnit = () => {
    const id = createId("unit")
    setSettings({
      ...settings,
      unitDefinitions: [
        ...settings.unitDefinitions,
        {
          id,
          name: "新單位",
          dimension: "custom",
          active: true,
          sortOrder: Math.max(0, ...settings.unitDefinitions.map((u) => u.sortOrder)) + 10,
        },
      ],
    })
  }

  const removeStore = async (store: Store) => {
    if (!window.confirm(`確定要從資料庫永久刪除門市「${store.name}」？此動作無法復原。`)) return
    try {
      await deleteStore(store.id)
      await load()
      setMessage("門市已永久刪除")
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "永久刪除失敗")
    }
  }
  const removeProduct = async (product: Product) => {
    if (product.id.startsWith("product_")) {
      setProducts((current) => current.filter((item) => item.id !== product.id))
      return
    }
    if (
      !window.confirm(
        `確定要從資料庫永久刪除品項「${product.name || product.code}」？此動作無法復原。`,
      )
    )
      return
    try {
      await deleteProduct(product.id)
      setProducts((current) => current.filter((item) => item.id !== product.id))
      setPersistedProducts((current) => current.filter((item) => item.id !== product.id))
      setMessage("品項已永久刪除")
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "永久刪除失敗")
    }
  }
  const removeUnit = (unit: UnitDefinition) => {
    if (!window.confirm(`刪除單位「${unit.name}」？歷史紀錄會保留當時的單位文字快照。`)) return
    setSettings({
      ...settings,
      unitDefinitions: settings.unitDefinitions.filter((u) => u.id !== unit.id),
    })
  }
  const removeVariableCategory = (id: string, name: string) => {
    if (!window.confirm(`刪除變動成本分類「${name}」？歷史紀錄仍會保留原分類 ID。`)) return
    setSettings({
      ...settings,
      variableCostCategories: settings.variableCostCategories.filter((c) => c.id !== id),
    })
  }
  const removePurchaseCategory = (id: string, name: string) => {
    if (suppliers.some((s) => s.categories.includes(id))) {
      setMessage("此分類仍有供應商使用。可取消「啟用」保留舊單，或先移除供應商關聯並儲存。")
      return
    }
    if (!window.confirm(`確定刪除未使用的進貨分類「${name}」？`)) return
    setSettings((current) => ({
      ...current,
      purchaseCategoryDefinitions: current.purchaseCategoryDefinitions.filter(
        (category) => category.id !== id,
      ),
      foodCostCategories: current.foodCostCategories.filter((categoryId) => categoryId !== id),
    }))
  }
  const updateMotion = <K extends keyof MotionSettings>(key: K, value: MotionSettings[K]) =>
    setSettings((s) => ({
      ...s,
      motion: {
        ...s.motion,
        [key]: value,
        preset: key === "preset" ? (value as MotionSettings["preset"]) : "custom",
      },
    }))
  const updateTypography = <K extends keyof TypographySettings>(
    key: K,
    value: TypographySettings[K],
  ) =>
    setSettings((s) => ({
      ...s,
      typography: {
        ...s.typography,
        [key]: value,
        preset: key === "preset" ? (value as TypographySettings["preset"]) : "custom",
      },
    }))
  const setPermission = (module: PermissionModule, action: PermissionAction, value: boolean) =>
    setSettings((s) => ({
      ...s,
      rolePermissions: {
        ...s.rolePermissions,
        [permissionRole]: {
          ...s.rolePermissions[permissionRole],
          [module]: {
            ...s.rolePermissions[permissionRole][module],
            ...(action === "view" && !value
              ? { create: false, update: false, delete: false, export: false }
              : {}),
            ...(action !== "view" && value ? { view: true } : {}),
            [action]: value,
          },
        },
      },
    }))
  const moveKpi = (id: KpiId, direction: -1 | 1) =>
    setSettings((s) => {
      const list = [...s.dashboardKpis]
      const index = list.indexOf(id)
      const target = index + direction
      if (index < 0 || target < 0 || target >= list.length) return s
      ;[list[index], list[target]] = [list[target], list[index]]
      return { ...s, dashboardKpis: list }
    })

  return (
    <div>
      <PageHead
        eyebrow="系統管理"
        title="管理"
        text={
          userRole === "super_admin"
            ? "營運、外觀、門市、品項、帳號與權限集中維護；品項修改後請按「儲存品項變更」。"
            : "依照你的權限顯示可管理的設定；修改後請按「儲存變更」。"
        }
      />

      <Tabs
        active={tab}
        onChange={(next) => {
          if (
            next !== tab &&
            ((tab === "products" && (changedProducts.length || settingsDirty)) ||
              (tab === "stores" && storesDirty) ||
              (tab === "finance" && (settingsDirty || suppliersDirty)) ||
              (tab === "accounts" && (settingsDirty || accountsDirty)) ||
              (tab === "appearance" && settingsDirty) ||
              (tab === "dashboard" && settingsDirty)) &&
            !window.confirm("變更尚未儲存，確定離開嗎？")
          )
            return
          setTab(next)
        }}
        items={[
          { id: "appearance", label: "外觀" },
          { id: "dashboard", label: "總覽" },
          { id: "finance", label: "成本" },
          { id: "stores", label: "門市" },
          { id: "products", label: "品項" },
          { id: "menu", label: "菜單" },
          { id: "export", label: "資料匯出" },
          { id: "accounts", label: "權限管理" },
        ].filter((item) =>
          item.id === "export"
            ? hasExportAccess
            : item.id === "accounts"
              ? userRole === "super_admin" || accountsPermissions.view
              : item.id === "menu"
                ? menuPermissions.view
                : userRole === "super_admin" || managementPermissions.view,
        )}
      />

      {tab === "appearance" && (
        <>
          <Panel
            className="mt-5"
            title="品牌圖片"
            subtitle="使用於登入頁、手機標題與電腦側欄；建議上傳透明背景的 1:1 PNG。"
          >
            <div className="flex flex-col gap-5 p-6 sm:flex-row sm:items-center">
              <div className="brand-mark h-24 w-24 rounded-2xl">
                <img src={brandLogo} alt="目前品牌圖片" />
              </div>
              <div className="flex flex-1 flex-wrap gap-2">
                <label className="app-primary-button app-button-text inline-flex h-11 cursor-pointer items-center justify-center rounded-md border px-4">
                  選擇圖片
                  <input
                    className="hidden"
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => {
                      const file = e.target.files?.[0]
                      if (!file) return
                      if (file.size > 2 * 1024 * 1024) {
                        setMessage("圖片請勿超過 2MB")
                        return
                      }
                      const reader = new FileReader()
                      reader.onload = () => {
                        if (typeof reader.result === "string") {
                          onBrandLogoChange(reader.result)
                          setMessage("品牌圖片已更新")
                        }
                      }
                      reader.readAsDataURL(file)
                    }}
                  />
                </label>
                <SecondaryButton
                  onClick={() => {
                    onBrandLogoChange(defaultBrandLogo)
                    setMessage("已恢復預設品牌圖片")
                  }}
                >
                  恢復預設
                </SecondaryButton>
              </div>
            </div>
          </Panel>
          <Panel
            className="mt-5"
            title="品牌與功能名稱"
            subtitle="這裡的文字會同步套用到手機與電腦版。"
          >
            <div className="grid gap-5 p-6 md:grid-cols-2">
              <Field label="系統名稱">
                <input
                  className={inputClass}
                  value={settings.appName}
                  onChange={(e) => setSettings({ ...settings, appName: e.target.value })}
                />
              </Field>
              <Field label="公司名稱">
                <input
                  className={inputClass}
                  value={settings.companyName}
                  onChange={(e) => setSettings({ ...settings, companyName: e.target.value })}
                />
              </Field>
              <Field label="登入標題">
                <input
                  className={inputClass}
                  value={settings.loginUi.title}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      loginUi: { ...settings.loginUi, title: e.target.value },
                    })
                  }
                />
              </Field>
              <Field label="登入說明">
                <input
                  className={inputClass}
                  value={settings.loginUi.subtitle}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      loginUi: {
                        ...settings.loginUi,
                        subtitle: e.target.value,
                      },
                    })
                  }
                />
              </Field>
              <Field label="英文小標">
                <input
                  className={inputClass}
                  value={settings.loginUi.operationsLabel}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      loginUi: {
                        ...settings.loginUi,
                        operationsLabel: e.target.value,
                      },
                    })
                  }
                />
              </Field>
              <Field label="金額小數位">
                <input
                  className={inputClass}
                  type="number"
                  min="0"
                  max="2"
                  value={settings.moneyDecimals}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      moneyDecimals: Number(e.target.value),
                    })
                  }
                />
              </Field>
              <Field label="百分比小數位">
                <input
                  className={inputClass}
                  type="number"
                  min="0"
                  max="3"
                  value={settings.percentDecimals}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      percentDecimals: Number(e.target.value),
                    })
                  }
                />
              </Field>
              {Object.entries(settings.labels).map(([key, value]) => (
                <Field key={key} label={`${key} 顯示名稱`}>
                  <input
                    className={inputClass}
                    value={value}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        labels: { ...settings.labels, [key]: e.target.value },
                      })
                    }
                  />
                </Field>
              ))}
            </div>
          </Panel>
          <Panel
            className="mt-5"
            title="功能顯示"
            subtitle="關閉後會從選單隱藏，但不會刪除任何資料。"
          >
            <div className="grid gap-3 p-6 sm:grid-cols-2 xl:grid-cols-3">
              {Object.entries(settings.modules).map(([key, value]) => (
                <Toggle
                  key={key}
                  label={moduleLabels[key] ?? key}
                  checked={value}
                  onChange={(checked) =>
                    setSettings({
                      ...settings,
                      modules: { ...settings.modules, [key]: checked },
                    })
                  }
                />
              ))}
            </div>
          </Panel>
        </>
      )}

      {tab === "appearance" && (
        <div className="mt-5 grid gap-5 xl:grid-cols-[1.35fr_.65fr]">
          <Panel
            title="動畫與操作手感"
            subtitle="先選一種風格即可；下方細節提供需要精確控制時使用。"
          >
            <div className="grid gap-5 p-6 md:grid-cols-2">
              <Field label="動畫總開關">
                <select
                  className={inputClass}
                  value={settings.motion.enabled ? "on" : "off"}
                  onChange={(e) => updateMotion("enabled", e.target.value === "on")}
                >
                  <option value="on">啟用</option>
                  <option value="off">關閉</option>
                </select>
              </Field>
              <Field label="動畫風格">
                <select
                  className={inputClass}
                  value={settings.motion.preset}
                  onChange={(e) => {
                    const preset = e.target.value as MotionSettings["preset"]
                    setSettings((s) => ({
                      ...s,
                      motion:
                        preset === "custom" ? { ...s.motion, preset } : { ...presetMotion(preset) },
                    }))
                  }}
                >
                  <option value="minimal">俐落快速</option>
                  <option value="standard">自然標準</option>
                  <option value="premium">優雅精緻</option>
                  <option value="custom">進階自訂</option>
                </select>
              </Field>
              <NumberSetting
                label="頁面切換 ms"
                value={settings.motion.pageMs}
                onChange={(v) => updateMotion("pageMs", v)}
              />
              <NumberSetting
                label="按鈕 / Hover ms"
                value={settings.motion.microMs}
                onChange={(v) => updateMotion("microMs", v)}
              />
              <NumberSetting
                label="下拉選單 ms"
                value={settings.motion.dropdownMs}
                onChange={(v) => updateMotion("dropdownMs", v)}
              />
              <NumberSetting
                label="Modal / Drawer ms"
                value={settings.motion.modalMs}
                onChange={(v) => updateMotion("modalMs", v)}
              />
              <NumberSetting
                label="表單展開 ms"
                value={settings.motion.formMs}
                onChange={(v) => updateMotion("formMs", v)}
              />
              <NumberSetting
                label="查詢切換 ms"
                value={settings.motion.queryMs}
                onChange={(v) => updateMotion("queryMs", v)}
              />
              <NumberSetting
                label="新增資料進場 ms"
                value={settings.motion.listAddMs}
                onChange={(v) => updateMotion("listAddMs", v)}
              />
              <NumberSetting
                label="刪除資料退場 ms"
                value={settings.motion.listDeleteMs}
                onChange={(v) => updateMotion("listDeleteMs", v)}
              />
              <NumberSetting
                label="成功回饋 ms"
                value={settings.motion.successMs}
                onChange={(v) => updateMotion("successMs", v)}
              />
              <NumberSetting
                label="錯誤回饋 ms"
                value={settings.motion.errorMs}
                onChange={(v) => updateMotion("errorMs", v)}
              />
              <NumberSetting
                label="KPI 數字 ms"
                value={settings.motion.kpiMs}
                onChange={(v) => updateMotion("kpiMs", v)}
              />
              <NumberSetting
                label="圖表變形 ms"
                value={settings.motion.chartMs}
                onChange={(v) => updateMotion("chartMs", v)}
              />
              <NumberSetting
                label="卡片依序間隔 ms"
                value={settings.motion.cardStaggerMs}
                onChange={(v) => updateMotion("cardStaggerMs", v)}
              />
              <NumberSetting
                label="Skeleton 掃光 ms"
                value={settings.motion.shimmerMs}
                onChange={(v) => updateMotion("shimmerMs", v)}
              />
              <NumberSetting
                label="Toast 顯示 ms"
                value={settings.motion.toastMs}
                onChange={(v) => updateMotion("toastMs", v)}
              />
              <NumberSetting
                label="登入進場 ms"
                value={settings.motion.loginIntroMs}
                onChange={(v) => updateMotion("loginIntroMs", v)}
              />
              <NumberSetting
                label="綠光循環 ms"
                value={settings.motion.greenFlowMs}
                onChange={(v) => updateMotion("greenFlowMs", v)}
              />
              <NumberSetting
                label="綠光亮度 0~1"
                step={0.05}
                value={settings.motion.greenGlow}
                onChange={(v) => updateMotion("greenGlow", Math.max(0, Math.min(1, v)))}
              />
              <NumberSetting
                label="綠光長條長度"
                step={0.005}
                value={settings.motion.greenTail}
                onChange={(v) => updateMotion("greenTail", Math.max(0.015, Math.min(0.2, v)))}
              />
              <NumberSetting
                label="兩條綠光間距 0~1"
                step={0.05}
                value={settings.motion.greenSpacing}
                onChange={(v) => updateMotion("greenSpacing", Math.max(0.1, Math.min(0.9, v)))}
              />
              <NumberSetting
                label="重新播放冷卻 ms"
                value={settings.motion.replayCooldownMs}
                onChange={(v) => updateMotion("replayCooldownMs", Math.max(0, v))}
              />
              <NumberSetting
                label="進入視野觸發比例 0~1"
                step={0.05}
                value={settings.motion.viewportThreshold}
                onChange={(v) =>
                  updateMotion("viewportThreshold", Math.max(0.05, Math.min(0.95, v)))
                }
              />
              <div className="grid gap-3 md:col-span-2 sm:grid-cols-2 xl:grid-cols-4">
                <Toggle
                  label="頁面淡入"
                  checked={settings.motion.pageFade}
                  onChange={(v) => updateMotion("pageFade", v)}
                />
                <Toggle
                  label="數字滾動"
                  checked={settings.motion.countUp}
                  onChange={(v) => updateMotion("countUp", v)}
                />
                <Toggle
                  label="圖表動畫"
                  checked={settings.motion.chartMotion}
                  onChange={(v) => updateMotion("chartMotion", v)}
                />
                <Toggle
                  label="按壓縮放"
                  checked={settings.motion.pressScale}
                  onChange={(v) => updateMotion("pressScale", v)}
                />
                <Toggle
                  label="面板 Hover"
                  checked={settings.motion.panelHover}
                  onChange={(v) => updateMotion("panelHover", v)}
                />
                <Toggle
                  label="輸入框 Focus 位移"
                  checked={settings.motion.inputFocusLift}
                  onChange={(v) => updateMotion("inputFocusLift", v)}
                />
                <Toggle
                  label="成功高亮"
                  checked={settings.motion.successPulse}
                  onChange={(v) => updateMotion("successPulse", v)}
                />
                <Toggle
                  label="錯誤微震"
                  checked={settings.motion.errorShake}
                  onChange={(v) => updateMotion("errorShake", v)}
                />
                <Toggle
                  label="滑到圖表重播"
                  checked={settings.motion.replayOnView}
                  onChange={(v) => updateMotion("replayOnView", v)}
                />
                <Toggle
                  label="回到頁面重播"
                  checked={settings.motion.replayOnPageReturn}
                  onChange={(v) => updateMotion("replayOnPageReturn", v)}
                />
                <Toggle
                  label="資料更新重播"
                  checked={settings.motion.replayOnDataChange}
                  onChange={(v) => updateMotion("replayOnDataChange", v)}
                />
              </div>
            </div>
          </Panel>
          <Panel title="即時預覽">
            <div className="p-6">
              <div className="auth-intro rounded-lg border border-zinc-800 bg-black p-5">
                <div className="logo-sweep relative overflow-hidden text-lg font-semibold">
                  {settings.companyName}
                </div>
                <div className="mt-5 grid grid-cols-3 gap-2">
                  {[42, 76, 58].map((h, i) => (
                    <div
                      key={i}
                      className="flex h-24 items-end rounded-md border border-zinc-900 bg-[#050505] p-2"
                    >
                      <div
                        className="profit-column w-full rounded-sm bg-green-500"
                        style={{
                          height: `${h}%`,
                          animationDelay: `calc(var(--motion-stagger) * ${i})`,
                        }}
                      />
                    </div>
                  ))}
                </div>
                <PrimaryButton className="mt-5 w-full" onClick={() => setMessage("測試按鈕正常")}>
                  <Play size={15} />
                  測試點擊
                </PrimaryButton>
                <div className="loading-sheen mt-4 h-2 rounded-full bg-zinc-900" />
              </div>
              <SecondaryButton
                className="mt-4 w-full"
                onClick={() =>
                  setSettings((s) => ({
                    ...s,
                    motion: { ...DEFAULT_SETTINGS.motion },
                  }))
                }
              >
                <RotateCcw size={15} />
                恢復高級預設
              </SecondaryButton>
            </div>
          </Panel>
        </div>
      )}

      {tab === "appearance" && (
        <div className="mt-5 grid gap-5 xl:grid-cols-[1.35fr_.65fr]">
          <Panel
            title="全站字體與字級"
            subtitle="涵蓋頁面標題、說明、卡片、表格、表單、按鈕、導覽、彈窗、KPI 與圖表文字。"
          >
            <div className="grid gap-5 p-6 md:grid-cols-2">
              <Field label="字體風格">
                <select
                  className={inputClass}
                  value={settings.typography.preset}
                  onChange={(e) => {
                    const preset = e.target.value as TypographySettings["preset"]
                    const stack = FONT_PRESETS[preset].stack
                    setSettings((s) => ({
                      ...s,
                      typography: {
                        ...s.typography,
                        preset,
                        fontStack: preset === "custom" ? s.typography.fontStack : stack,
                      },
                    }))
                  }}
                >
                  {Object.entries(FONT_PRESETS).map(([id, item]) => (
                    <option key={id} value={id}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </Field>
              <NumberSetting
                label="全站大小倍率"
                step={0.05}
                min={0.8}
                max={1.6}
                value={settings.typography.globalScale}
                onChange={(v) => updateTypography("globalScale", Math.max(0.8, Math.min(1.6, v)))}
              />
              <Field
                wide
                label="自訂字型組合"
                hint="只有選擇自訂時使用；未安裝的字型會自動使用後面的替代字型。"
              >
                <input
                  className={inputClass}
                  value={settings.typography.fontStack}
                  onChange={(e) => updateTypography("fontStack", e.target.value)}
                />
              </Field>
              <NumberSetting
                label="頁面標題 px"
                min={20}
                max={56}
                value={settings.typography.pageTitlePx}
                onChange={(v) => updateTypography("pageTitlePx", v)}
              />
              <NumberSetting
                label="區塊標題 px"
                min={13}
                max={32}
                value={settings.typography.sectionTitlePx}
                onChange={(v) => updateTypography("sectionTitlePx", v)}
              />
              <NumberSetting
                label="一般文字 px"
                min={12}
                max={24}
                value={settings.typography.bodyPx}
                onChange={(v) => updateTypography("bodyPx", v)}
              />
              <NumberSetting
                label="表格文字 px"
                min={11}
                max={22}
                value={settings.typography.tablePx}
                onChange={(v) => updateTypography("tablePx", v)}
              />
              <NumberSetting
                label="表單文字 px"
                min={12}
                max={24}
                value={settings.typography.formPx}
                onChange={(v) => updateTypography("formPx", v)}
              />
              <NumberSetting
                label="按鈕文字 px"
                min={12}
                max={22}
                value={settings.typography.buttonPx}
                onChange={(v) => updateTypography("buttonPx", v)}
              />
              <NumberSetting
                label="KPI 金額 px"
                min={22}
                max={68}
                value={settings.typography.kpiPx}
                onChange={(v) => updateTypography("kpiPx", v)}
              />
              <NumberSetting
                label="綠光營業趨勢 KPI px"
                min={28}
                max={88}
                value={settings.typography.trendKpiPx}
                onChange={(v) => updateTypography("trendKpiPx", v)}
              />
              <NumberSetting
                label="圖表標籤 px"
                min={9}
                max={20}
                value={settings.typography.chartPx}
                onChange={(v) => updateTypography("chartPx", v)}
              />
              <NumberSetting
                label="導覽文字 px"
                min={11}
                max={20}
                value={settings.typography.navPx}
                onChange={(v) => updateTypography("navPx", v)}
              />
              <NumberSetting
                label="登入標題 px"
                min={20}
                max={56}
                value={settings.typography.loginTitlePx}
                onChange={(v) => updateTypography("loginTitlePx", v)}
              />
              <NumberSetting
                label="輔助文字 px"
                min={9}
                max={18}
                value={settings.typography.captionPx}
                onChange={(v) => updateTypography("captionPx", v)}
              />
              <NumberSetting
                label="一般字距 em"
                step={0.005}
                value={settings.typography.letterSpacingEm}
                onChange={(v) => updateTypography("letterSpacingEm", v)}
              />
              <NumberSetting
                label="數字字距 em"
                step={0.005}
                value={settings.typography.numberLetterSpacingEm}
                onChange={(v) => updateTypography("numberLetterSpacingEm", v)}
              />
              <WeightSetting
                label="頁面標題字重"
                value={settings.typography.pageTitleWeight}
                onChange={(v) => updateTypography("pageTitleWeight", v)}
              />
              <WeightSetting
                label="區塊標題字重"
                value={settings.typography.sectionTitleWeight}
                onChange={(v) => updateTypography("sectionTitleWeight", v)}
              />
              <WeightSetting
                label="一般文字字重"
                value={settings.typography.bodyWeight}
                onChange={(v) => updateTypography("bodyWeight", v)}
              />
              <WeightSetting
                label="按鈕字重"
                value={settings.typography.buttonWeight}
                onChange={(v) => updateTypography("buttonWeight", v)}
              />
              <WeightSetting
                label="KPI 字重"
                value={settings.typography.kpiWeight}
                onChange={(v) => updateTypography("kpiWeight", v)}
              />
            </div>
          </Panel>
          <Panel title="字體即時預覽">
            <div className="p-6">
              <div className="rounded-lg border border-zinc-800 bg-black p-6">
                <div className="app-page-title text-white">營運總覽</div>
                <div className="app-section-title mt-5 text-zinc-200">綠光營業趨勢</div>
                <div className="app-trend-kpi-value mt-2 text-white">$2,564,360</div>
                <div className="mt-5 text-xs text-zinc-500">一般 KPI</div>
                <div className="app-kpi-value mt-2 text-green-400">$368,240</div>
                <p className="mt-4 text-sm leading-6 text-zinc-500">
                  六星便當營運管理 · 今日收入、成本與淨利即時查看。
                </p>
                <div className="mt-5 grid grid-cols-2 gap-3">
                  <PrimaryButton onClick={() => setMessage("主要按鈕預覽正常")}>
                    主要按鈕
                  </PrimaryButton>
                  <SecondaryButton onClick={() => setMessage("次要按鈕預覽正常")}>
                    次要按鈕
                  </SecondaryButton>
                </div>
                <input className={`${inputClass} mt-4`} value="表單文字預覽" readOnly />
              </div>
              <SecondaryButton
                className="mt-4 w-full"
                onClick={() =>
                  setSettings((s) => ({
                    ...s,
                    typography: { ...DEFAULT_SETTINGS.typography },
                  }))
                }
              >
                <RotateCcw size={15} />
                恢復預設字體
              </SecondaryButton>
            </div>
          </Panel>
        </div>
      )}

      {tab === "dashboard" && (
        <div className="mt-5 grid gap-5 xl:grid-cols-2">
          <Panel title="營運總覽預設">
            <div className="grid gap-5 p-6">
              <Field label="預設期間">
                <select
                  className={inputClass}
                  value={settings.dashboardUi.defaultPeriod}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      dashboardUi: {
                        ...settings.dashboardUi,
                        defaultPeriod: e.target.value as DashboardUiSettings["defaultPeriod"],
                      },
                    })
                  }
                >
                  <option value="today">今日</option>
                  <option value="week">本週</option>
                  <option value="month">本月</option>
                </select>
              </Field>
              <Toggle
                label="綠光營業趨勢"
                checked={settings.dashboardUi.showRevenueTrend}
                onChange={(v) =>
                  setSettings({
                    ...settings,
                    dashboardUi: {
                      ...settings.dashboardUi,
                      showRevenueTrend: v,
                    },
                  })
                }
              />
              <Toggle
                label="KPI"
                checked={settings.dashboardUi.showKpis}
                onChange={(v) =>
                  setSettings({
                    ...settings,
                    dashboardUi: { ...settings.dashboardUi, showKpis: v },
                  })
                }
              />
              <Toggle
                label="門店收入"
                checked={settings.dashboardUi.showStoreRevenue}
                onChange={(v) =>
                  setSettings({
                    ...settings,
                    dashboardUi: {
                      ...settings.dashboardUi,
                      showStoreRevenue: v,
                    },
                  })
                }
              />
              <Toggle
                label="成本結構"
                checked={settings.dashboardUi.showCostStructure}
                onChange={(v) =>
                  setSettings({
                    ...settings,
                    dashboardUi: {
                      ...settings.dashboardUi,
                      showCostStructure: v,
                    },
                  })
                }
              />
              <Toggle
                label="門店營運"
                checked={settings.dashboardUi.showStoreOperating}
                onChange={(v) =>
                  setSettings({
                    ...settings,
                    dashboardUi: {
                      ...settings.dashboardUi,
                      showStoreOperating: v,
                    },
                  })
                }
              />
            </div>
          </Panel>
          <Panel title="KPI 顯示與順序" subtitle="勾選要顯示的 KPI；已啟用項目可以調整順序。">
            <div className="space-y-2 p-5">
              {kpiOptions.map(([id, label]) => {
                const active = settings.dashboardKpis.includes(id),
                  index = settings.dashboardKpis.indexOf(id)
                return (
                  <div
                    key={id}
                    className="flex items-center gap-3 rounded-md border border-zinc-800 bg-black p-3"
                  >
                    <label className="flex flex-1 items-center gap-3 text-sm text-zinc-300">
                      <input
                        type="checkbox"
                        checked={active}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            dashboardKpis: e.target.checked
                              ? [...settings.dashboardKpis, id]
                              : settings.dashboardKpis.filter((x) => x !== id),
                          })
                        }
                      />
                      {label}
                    </label>
                    {active && (
                      <>
                        <button
                          disabled={index === 0}
                          onClick={() => moveKpi(id, -1)}
                          className="rounded border border-zinc-800 px-3 py-1.5 text-xs text-zinc-400 disabled:opacity-20"
                        >
                          上
                        </button>
                        <button
                          disabled={index === settings.dashboardKpis.length - 1}
                          onClick={() => moveKpi(id, 1)}
                          className="rounded border border-zinc-800 px-3 py-1.5 text-xs text-zinc-400 disabled:opacity-20"
                        >
                          下
                        </button>
                      </>
                    )}
                  </div>
                )
              })}
              <div className="pt-3 text-xs leading-5 text-zinc-600">
                綠光主圖固定最上方；成本結構與門店營運維持你已定下來的圖表類型。
              </div>
            </div>
          </Panel>
          <Panel className="xl:col-span-2" title="營運總覽警示門檻">
            <div className="grid gap-5 p-6 md:grid-cols-2 xl:grid-cols-3">
              {(
                [
                  ["revenueDropPercent", "收入下降警示 %"],
                  ["laborRateWarning", "人事率警示 %"],
                  ["foodCostRateWarning", "食材成本率警示 %"],
                  ["variableCostRateWarning", "變動成本率警示 %"],
                  ["wasteRateWarning", "報廢率警示 %"],
                  ["profitRateWarning", "淨利率低於警示 %"],
                ] as const
              ).map(([key, label]) => (
                <NumberSetting
                  key={key}
                  label={label}
                  value={settings.thresholds[key]}
                  onChange={(v) =>
                    setSettings({
                      ...settings,
                      thresholds: { ...settings.thresholds, [key]: v },
                    })
                  }
                />
              ))}
            </div>
          </Panel>
        </div>
      )}

      {tab === "finance" && (
        <div className="mt-5 grid gap-5 xl:grid-cols-2">
          <Panel title="正職與工讀預設薪資">
            <div className="grid gap-5 p-6">
              <NumberSetting
                label="正職預設月薪"
                value={settings.labor.defaultMonthlySalary}
                onChange={(v) =>
                  setSettings({
                    ...settings,
                    labor: {
                      ...settings.labor,
                      defaultMonthlySalary: Math.max(0, v),
                    },
                  })
                }
              />
              <NumberSetting
                label="工讀預設時薪"
                value={settings.labor.defaultHourlyRate}
                onChange={(v) =>
                  setSettings({
                    ...settings,
                    labor: {
                      ...settings.labor,
                      defaultHourlyRate: Math.max(0, v),
                    },
                  })
                }
              />
              <NumberSetting
                label="正職成本倍數"
                step={0.01}
                value={settings.labor.fullTimeMultiplier}
                onChange={(v) =>
                  setSettings({
                    ...settings,
                    labor: { ...settings.labor, fullTimeMultiplier: v },
                  })
                }
              />
              <NumberSetting
                label="工讀成本倍數"
                step={0.01}
                value={settings.labor.partTimeMultiplier}
                onChange={(v) =>
                  setSettings({
                    ...settings,
                    labor: { ...settings.labor, partTimeMultiplier: v },
                  })
                }
              />
            </div>
          </Panel>
          <Panel title="職位成本倍數覆寫">
            <div className="grid gap-5 p-6">
              {(
                [
                  ["staff", "店員"],
                  ["manager", "店長"],
                  ["admin", "管理員"],
                ] as const
              ).map(([position, label]) => (
                <Field key={position} label={label}>
                  <input
                    className={inputClass}
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={settings.labor.roleMultipliers[position] ?? ""}
                    placeholder="沿用全公司預設"
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        labor: {
                          ...settings.labor,
                          roleMultipliers: {
                            ...settings.labor.roleMultipliers,
                            [position]: e.target.value ? Number(e.target.value) : null,
                          },
                        },
                      })
                    }
                  />
                </Field>
              ))}
            </div>
          </Panel>
        </div>
      )}

      {tab === "finance" && (
        <div className="mt-5 grid gap-5 xl:grid-cols-2">
          <Panel title="進貨分類" subtitle="勾選「納入食材」決定食材成本。變更只適用於新增或改分類的紀錄，舊單保留原歸屬。">
            <div className="space-y-3 p-4">
              <a href="#purchase-suppliers" className="inline-flex items-center gap-1 text-sm text-amber-300 underline underline-offset-4" onClick={(event) => {
                event.preventDefault()
                document.getElementById("purchase-suppliers")?.scrollIntoView({ block: "start" })
              }}>設定供應商可用分類 ↓</a>
              {settings.purchaseCategoryDefinitions.map((category) => (
                <div
                  key={category.id}
                  className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 rounded-md border border-zinc-800 bg-[#050505] p-3"
                >
                  <input
                    aria-label="分類名稱"
                    className={inputClass}
                    value={category.name}
                    onChange={(event) =>
                      setSettings({
                        ...settings,
                        purchaseCategoryDefinitions: settings.purchaseCategoryDefinitions.map(
                          (item) =>
                            item.id === category.id ? { ...item, name: event.target.value } : item,
                        ),
                      })
                    }
                  />
                  <button type="button" aria-label={`刪除分類 ${category.name}`}
                    disabled={category.id === "company"}
                    onClick={() => removePurchaseCategory(category.id, category.name)}
                    className="flex min-h-11 min-w-11 items-center justify-center rounded-md text-red-400 hover:bg-red-500/10 disabled:opacity-30">
                    <Trash2 size={15} />
                  </button>
                  <div className="col-span-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-zinc-300">
                  <label className="flex min-h-9 items-center gap-2">
                    <input
                      type="checkbox"
                      checked={settings.foodCostCategories.includes(category.id)}
                      onChange={(event) =>
                        setSettings({
                          ...settings,
                          foodCostCategories: event.target.checked
                            ? [...settings.foodCostCategories, category.id]
                            : settings.foodCostCategories.filter((id) => id !== category.id),
                        })
                      }
                    />
                    納入食材
                  </label>
                  {!settings.foodCostCategories.includes(category.id) && (
                    <label className="flex min-h-9 items-center gap-2">
                      <input type="checkbox" checked={!!category.isPackaging}
                        onChange={(e) => setSettings({
                          ...settings,
                          purchaseCategoryDefinitions: settings.purchaseCategoryDefinitions.map((c) =>
                            c.id === category.id ? { ...c, isPackaging: e.target.checked } : c),
                        })} />
                      歸入包材
                    </label>
                  )}
                  <label className="ml-auto flex min-h-9 items-center gap-2">
                    <input type="checkbox" checked={category.active}
                      onChange={(e) => setSettings({
                        ...settings,
                        purchaseCategoryDefinitions: settings.purchaseCategoryDefinitions.map((c) =>
                          c.id === category.id ? { ...c, active: e.target.checked } : c),
                      })} />
                    啟用
                  </label>
                  </div>
                </div>
              ))}
              <PrimaryButton
                onClick={() => {
                  const id = createId("purchase_category")
                  setSettings({
                    ...settings,
                    purchaseCategoryDefinitions: [
                      ...settings.purchaseCategoryDefinitions,
                      { id, name: "新分類", active: true },
                    ],
                  })
                }}
              >
                <Plus size={16} />
                新增分類
              </PrimaryButton>
            </div>
          </Panel>
          <Panel title="報廢比例基準">
            <div className="p-6">
              <select
                className={inputClass}
                value={settings.wasteRatioBasis}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    wasteRatioBasis: e.target.value as SystemSettings["wasteRatioBasis"],
                  })
                }
              >
                <option value="food_cost">報廢金額 ÷ 食材進貨成本</option>
                <option value="revenue">報廢金額 ÷ 收入</option>
              </select>
            </div>
          </Panel>
          <Panel className="xl:col-span-2" title="變動成本分類">
            <div className="space-y-3 p-5">
              {settings.variableCostCategories.map((c) => (
                <div
                  key={c.id}
                  className="settings-simple-row grid gap-3 rounded-md border border-zinc-800 bg-[#050505] p-4 md:grid-cols-[1fr_100px_80px]"
                >
                  <input
                    aria-label="分類名稱"
                    className={inputClass}
                    value={c.name}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        variableCostCategories: settings.variableCostCategories.map((x) =>
                          x.id === c.id ? { ...x, name: e.target.value } : x,
                        ),
                      })
                    }
                  />
                  <label className="flex items-center gap-2 text-sm text-zinc-300">
                    <input
                      type="checkbox"
                      checked={c.active}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          variableCostCategories: settings.variableCostCategories.map((x) =>
                            x.id === c.id ? { ...x, active: e.target.checked } : x,
                          ),
                        })
                      }
                    />
                    啟用
                  </label>
                  <button
                    onClick={() => removeVariableCategory(c.id, c.name)}
                    className="flex items-center justify-center rounded-md border border-red-500/20 text-red-400 hover:bg-red-500/10"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              ))}
              <PrimaryButton
                onClick={() =>
                  setSettings({
                    ...settings,
                    variableCostCategories: [
                      ...settings.variableCostCategories,
                      { id: createId("vc"), name: "新分類", active: true },
                    ],
                  })
                }
              >
                <Plus size={16} />
                新增分類
              </PrimaryButton>
            </div>
          </Panel>
          <Panel
            className="xl:col-span-2"
            title="供應商與進貨分類"
            subtitle="每家供應商可勾選多個分類。店長選好分類後，就能從對應名單選擇供應商。"
          >
            <div id="purchase-suppliers" className="scroll-mt-28 space-y-3 p-4 sm:p-5">
              <div className="flex flex-wrap items-center gap-3">
                <input type="search" aria-label="搜尋供應商或分類" placeholder="搜尋供應商或分類"
                  className={`${inputClass} min-w-0 flex-1`} value={supplierQuery}
                  onChange={(e) => setSupplierQuery(e.target.value)} />
                <PrimaryButton onClick={() => {
                  setSupplierQuery("")
                  setSuppliers((prev) => [
                    { id: createId("supplier"), name: "", categories: [], active: true },
                    ...prev,
                  ])
                }}>
                  <Plus size={16} />新增供應商
                </PrimaryButton>
                <PrimaryButton disabled={savingChanges || !(settingsDirty || suppliersDirty)}
                  onClick={() => void saveCurrentTab()}>{savingChanges ? "儲存中…" : "儲存變更"}</PrimaryButton>
              </div>
              {suppliers.map((supplier) => {
                const assigned = settings.purchaseCategoryDefinitions.filter((c) => supplier.categories.includes(c.id))
                const q = supplierQuery.trim().toLowerCase()
                const visible = !q || [supplier.name, ...assigned.map((c) => c.name)]
                  .some((name) => name.toLowerCase().includes(q))
                return (
                  <div key={supplier.id} hidden={!visible} className="rounded-lg border border-zinc-800 bg-[#050505] p-4">
                    <div className="flex min-w-0 items-center gap-3">
                      <input aria-label="供應商名稱" placeholder="供應商名稱"
                        className={`${inputClass} min-w-0 flex-1`} value={supplier.name}
                        onChange={(e) => updateSupplier(supplier.id, { name: e.target.value })} />
                      <label className="flex min-h-11 items-center gap-2 text-sm text-zinc-300">
                        <input type="checkbox" checked={supplier.active}
                          onChange={(e) => updateSupplier(supplier.id, { active: e.target.checked })} />
                        啟用
                      </label>
                      <button type="button" aria-label={`刪除供應商 ${supplier.name}`}
                        onClick={() => void removeSupplier(supplier)}
                        className="flex min-h-11 min-w-11 items-center justify-center rounded-md text-red-400 hover:bg-red-500/10">
                        <Trash2 size={15} />
                      </button>
                    </div>
                    <details className="mt-2">
                      <summary className="cursor-pointer py-2 text-sm leading-6 text-zinc-300">
                        <span className="mr-3 text-amber-300">可用分類（{assigned.length}）</span>
                        {assigned.map((c) => c.name + (c.active ? "" : "（停用）")).join("、") || "請展開勾選分類"}
                      </summary>
                      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5">
                        {settings.purchaseCategoryDefinitions.map((c) => {
                          const checked = supplier.categories.includes(c.id)
                          return (
                            <label key={c.id}
                              className={`flex min-h-12 cursor-pointer items-center gap-2 rounded-md border p-2 text-sm ${checked ? "border-amber-400/50 bg-amber-400/5 text-white" : "border-zinc-800 text-zinc-400"}`}>
                              <input type="checkbox" checked={checked}
                                aria-label={`${supplier.name} · ${c.name}`}
                                onChange={(e) => updateSupplier(supplier.id, {
                                  categories: e.target.checked
                                    ? [...supplier.categories, c.id]
                                    : supplier.categories.filter((id) => id !== c.id),
                                })} />
                              <span className="break-words">{c.name}
                                <span className="block text-xs text-zinc-400">
                                  {!c.active ? "已停用" : settings.foodCostCategories.includes(c.id)
                                    ? "納入食材" : c.isPackaging ? "包材" : "其他進貨"}
                                </span>
                              </span>
                            </label>
                          )
                        })}
                      </div>
                    </details>
                  </div>
                )
              })}
            </div>
          </Panel>
        </div>
      )}

      {tab === "stores" && (
        <Panel
          className="mt-5"
          title="門市設定"
          subtitle="修改後請按「儲存變更」；永久刪除若有關聯紀錄，系統會明確提示。"
        >
          <div className="space-y-3 p-5">
            {stores.map((s) => (
              <div
                key={s.id}
                className="grid gap-3 rounded-md border border-zinc-800 bg-[#050505] p-4 md:grid-cols-[120px_minmax(0,1fr)_150px_85px_44px]"
              >
                <input
                  className={inputClass}
                  value={s.code}
                  onChange={(e) => updateStore(s.id, { code: e.target.value })}
                />
                <input
                  className={inputClass}
                  value={s.name}
                  onChange={(e) => updateStore(s.id, { name: e.target.value })}
                />
                <select
                  className={inputClass}
                  aria-label={`${s.name}店型`}
                  value={s.storeType ?? "retail"}
                  onChange={(e) =>
                    updateStore(s.id, {
                      storeType: e.target.value === "factory" ? "factory" : "retail",
                    })
                  }
                >
                  <option value="retail">一般門市</option>
                  <option value="factory">科技廠</option>
                </select>
                <label className="flex items-center gap-2 text-sm text-zinc-300">
                  <input
                    type="checkbox"
                    checked={s.active}
                    onChange={(e) => updateStore(s.id, { active: e.target.checked })}
                  />
                  啟用
                </label>
                <button
                  onClick={() => void removeStore(s)}
                  className="flex items-center justify-center rounded-md border border-red-500/20 text-red-400 hover:bg-red-500/10"
                >
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
            <div className="flex flex-wrap gap-2">
              <PrimaryButton
                onClick={() =>
                  setStores([
                    ...stores,
                    {
                      id: `STORE_${Date.now()}`,
                      code: `S${String(stores.length + 1).padStart(3, "0")}`,
                      name: "新門市",
                      active: true,
                      storeType: "retail",
                    },
                  ])
                }
              >
                <Plus size={16} />
                新增門市
              </PrimaryButton>
            </div>
          </div>
        </Panel>
      )}

      {menuPermissions.view && (
        <div className={tab === "menu" ? "" : "hidden"}>
          <MenuSettingsPanel />
        </div>
      )}

      {tab === "products" && (
        <div className="mt-5 space-y-5">
          <Panel
            className="unit-dictionary-panel"
            title="單位字典"
            subtitle="可新增、改名、排序、停用或刪除；歷史紀錄使用快照避免被新設定改寫。"
          >
            <div className="p-3 pb-0 sm:hidden">
              <input
                className={inputClass}
                value={unitSearch}
                onChange={(e) => setUnitSearch(e.target.value)}
                placeholder="查詢單位"
              />
            </div>
            <div className="settings-editor space-y-2 p-3 sm:p-5">
              <div className="settings-editor-head grid grid-cols-[1fr_180px_120px_90px_80px] gap-2 px-2 pb-2 text-[11px] text-zinc-500">
                <span>單位名稱</span>
                <span>類型</span>
                <span>排序</span>
                <span>啟用</span>
                <span />
              </div>
              {[...settings.unitDefinitions]
                .filter(
                  (u) =>
                    !unitSearch.trim() ||
                    u.name.toLowerCase().includes(unitSearch.trim().toLowerCase()),
                )
                .sort((a, b) => a.sortOrder - b.sortOrder)
                .map((u) => (
                  <div
                    key={u.id}
                    className="settings-unit-row grid grid-cols-[1fr_180px_120px_90px_80px] gap-2 rounded-md border border-zinc-800 bg-[#050505] p-2"
                  >
                    <input
                      aria-label="單位名稱"
                      className={inputClass}
                      value={u.name}
                      onChange={(e) => updateUnit(u.id, { name: e.target.value })}
                    />
                    <select
                      aria-label="類型"
                      className={inputClass}
                      value={u.dimension}
                      onChange={(e) =>
                        updateUnit(u.id, {
                          dimension: e.target.value as UnitDimension,
                        })
                      }
                    >
                      {(Object.keys(UNIT_DIMENSION_LABELS) as UnitDimension[]).map((d) => (
                        <option key={d} value={d}>
                          {UNIT_DIMENSION_LABELS[d]}
                        </option>
                      ))}
                    </select>
                    <input
                      aria-label="排序"
                      className={inputClass}
                      type="number"
                      value={u.sortOrder}
                      onChange={(e) => updateUnit(u.id, { sortOrder: Number(e.target.value) })}
                    />
                    <label className="flex items-center justify-center gap-2">
                      <span className="mobile-field-label">啟用</span>
                      <input
                        type="checkbox"
                        checked={u.active}
                        onChange={(e) => updateUnit(u.id, { active: e.target.checked })}
                      />
                    </label>
                    <button
                      aria-label="刪除單位"
                      onClick={() => removeUnit(u)}
                      className="flex items-center justify-center rounded-md border border-red-500/20 text-red-400 hover:bg-red-500/10"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                ))}
              <div className="flex gap-2 pt-2">
                <PrimaryButton onClick={addUnit}>
                  <Plus size={16} />
                  新增單位
                </PrimaryButton>
              </div>
            </div>
          </Panel>

          <Panel
            title="公司進貨 / 報廢品項成本資料庫"
            subtitle="修改後按下方「儲存品項變更」。每餐扣庫量請填基礎單位數；留空則只統計餐數，不自動扣庫。"
          >
            <div className="p-3 pb-0 sm:hidden">
              <input
                className={inputClass}
                value={productSearch}
                onChange={(e) => setProductSearch(e.target.value)}
                placeholder="查詢代碼或品項名稱"
              />
            </div>
            <div className="responsive-data-scroll">
              <fieldset
                disabled={savingProducts}
                className="products-editor-content min-w-[1510px] p-3 sm:p-5"
              >
                <div className="grid grid-cols-[95px_1.5fr_140px_190px_120px_120px_120px_130px_140px_120px_90px_44px] gap-2 px-2 pb-2 text-[11px] text-zinc-500">
                  <span>代碼</span>
                  <span>品項</span>
                  <span>分類</span>
                  <span>包裝規格</span>
                  <span>每箱包數</span>
                  <span>每包單位數</span>
                  <span>每份用量</span>
                  <span>成本單位</span>
                  <span>參考成本</span>
                  <span>每餐扣庫量</span>
                  <span>啟用</span>
                  <span />
                </div>
                <div className="space-y-2">
                  {products
                    .filter(
                      (p) =>
                        p.id.startsWith("product_") ||
                        !productSearch.trim() ||
                        `${p.code} ${p.name}`
                          .toLowerCase()
                          .includes(productSearch.trim().toLowerCase()),
                    )
                    .map((p) => (
                      <div
                        key={p.id}
                        className={`product-editor-row grid grid-cols-[95px_1.5fr_140px_190px_120px_120px_120px_130px_140px_120px_90px_44px] gap-2 rounded-md border bg-[#050505] p-2 ${changedProducts.some((item) => item.id === p.id) ? "border-amber-500/60" : "border-zinc-800"}`}
                      >
                        <span className="product-mobile-label">代碼</span>
                        <input
                          className={inputClass}
                          value={p.code}
                          onChange={(e) => updateProduct(p.id, { code: e.target.value })}
                        />
                        <span className="product-mobile-label">品項名稱</span>
                        <input
                          className={inputClass}
                          value={p.name}
                          onChange={(e) => updateProduct(p.id, { name: e.target.value })}
                        />
                        <span className="product-mobile-label">分類</span>
                        <select
                          className={inputClass}
                          value={p.category}
                          onChange={(e) =>
                            updateProduct(p.id, {
                              category: e.target.value as ProductCategory,
                            })
                          }
                        >
                          {(Object.keys(PRODUCT_CATEGORY_LABELS) as ProductCategory[]).map((c) => (
                            <option key={c} value={c}>
                              {PRODUCT_CATEGORY_LABELS[c]}
                            </option>
                          ))}
                        </select>
                        <span className="product-mobile-label">包裝規格</span>
                        <input
                          className={inputClass}
                          value={p.packagingSpec}
                          onChange={(e) =>
                            updateProduct(p.id, {
                              packagingSpec: e.target.value,
                            })
                          }
                        />
                        <span className="product-mobile-label">每箱包數</span>
                        <input
                          className={inputClass}
                          type="number"
                          min="0"
                          step="0.001"
                          value={p.unitsPerBox ?? ""}
                          onChange={(e) =>
                            updateProduct(p.id, {
                              unitsPerBox: e.target.value ? Number(e.target.value) : undefined,
                            })
                          }
                        />
                        <span className="product-mobile-label">每包單位數</span>
                        <input
                          className={inputClass}
                          type="number"
                          min="0"
                          step="0.001"
                          value={p.unitsPerPack ?? ""}
                          onChange={(e) =>
                            updateProduct(p.id, {
                              unitsPerPack: e.target.value ? Number(e.target.value) : undefined,
                            })
                          }
                        />
                        <span className="product-mobile-label">每份用量</span>
                        <input
                          className={inputClass}
                          type="number"
                          min="0"
                          step="0.001"
                          value={p.unitsPerServing ?? ""}
                          onChange={(e) =>
                            updateProduct(p.id, {
                              unitsPerServing: e.target.value ? Number(e.target.value) : undefined,
                            })
                          }
                        />
                        <span className="product-mobile-label">成本單位</span>
                        <select
                          className={inputClass}
                          value={p.unit}
                          onChange={(e) => updateProduct(p.id, { unit: e.target.value })}
                        >
                          {!activeUnits.some((u) => u.name === p.unit) && (
                            <option value={p.unit}>{p.unit}</option>
                          )}
                          {activeUnits.map((u) => (
                            <option key={u.id} value={u.name}>
                              {u.name}
                            </option>
                          ))}
                        </select>
                        <span className="product-mobile-label">參考成本</span>
                        <input
                          className={inputClass}
                          type="number"
                          min="0"
                          step="0.0000001"
                          value={p.referenceCost}
                          onChange={(e) =>
                            updateProduct(p.id, {
                              referenceCost: Number(e.target.value),
                            })
                          }
                        />
                        <span className="product-mobile-label">每餐扣庫量（{p.unit}）</span>
                        <input
                          className={inputClass}
                          type="number"
                          min="0"
                          step="0.001"
                          placeholder="未設定"
                          aria-label={`${p.name}每餐扣庫量`}
                          value={p.stockDeductionPerMeal ?? ""}
                          onChange={(e) =>
                            updateProduct(p.id, {
                              stockDeductionPerMeal:
                                e.target.value === "" ? null : Number(e.target.value),
                            })
                          }
                        />
                        <label className="flex items-center justify-center">
                          <span className="product-mobile-label">啟用</span>
                          <input
                            type="checkbox"
                            checked={p.active}
                            onChange={(e) => updateProduct(p.id, { active: e.target.checked })}
                          />
                        </label>
                        <div className="flex gap-1">
                          <button
                            aria-label={`刪除品項 ${p.name || p.code || "未命名"}`}
                            onClick={() => void removeProduct(p)}
                            className="flex items-center justify-center rounded-md border border-red-500/20 px-2 text-red-400 hover:bg-red-500/10"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </div>
                    ))}
                </div>
              </fieldset>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-800 p-4">
              <SecondaryButton
                disabled={savingProducts}
                onClick={() => {
                  setProductSearch("")
                  setProducts((current) => [...current, newProduct()])
                }}
              >
                <Plus size={16} />
                新增品項
              </SecondaryButton>
              <div className="flex items-center gap-3">
                <span className="text-sm text-zinc-400">
                  {changedProducts.length
                    ? `${changedProducts.length} 筆尚未儲存`
                    : "所有品項已儲存"}
                </span>
                <PrimaryButton
                  disabled={savingProducts || !changedProducts.length}
                  onClick={() => void saveProductChanges()}
                >
                  {savingProducts
                    ? "儲存中…"
                    : `儲存品項變更${changedProducts.length ? `（${changedProducts.length} 筆）` : ""}`}
                </PrimaryButton>
              </div>
            </div>
          </Panel>
        </div>
      )}

      {tab === "accounts" && userRole === "super_admin" && (
        <div className="mt-5 space-y-5">
          <Panel title="權限管理" subtitle="超級管理員永遠擁有全部權限，其他身分可逐項設定。">
            <div className="p-5">
              <div className="flex flex-wrap gap-2">
                {editableRoles.map((role) => (
                  <button
                    key={role}
                    onClick={() => setPermissionRole(role)}
                    className={`rounded-md border px-4 py-2.5 text-sm ${permissionRole === role ? "filter-active border-white bg-white text-black" : "border-zinc-800 text-zinc-400"}`}
                  >
                    {USER_ROLE_LABELS[role]}
                  </button>
                ))}
              </div>
              <div className="mt-5 overflow-x-auto">
                <table className="w-full min-w-[780px] text-sm">
                  <thead>
                    <tr className="text-left text-xs text-zinc-500">
                      <th className="px-3 py-3">功能</th>
                      {permissionActions.map(([id, label]) => (
                        <th key={id} className="px-3 py-3 text-center">
                          {label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {permissionModules.map(([module, label]) => (
                      <tr key={module} className="border-t border-zinc-800">
                        <td className="px-3 py-4 text-zinc-200">{label}</td>
                        {permissionActions.map(([action]) => (
                          <td key={action} className="px-3 py-4 text-center">
                            <input
                              type="checkbox"
                              checked={settings.rolePermissions[permissionRole][module][action]}
                              onChange={(e) => setPermission(module, action, e.target.checked)}
                            />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="mt-5 max-w-sm">
                <Field label="資料範圍">
                  <select
                    className={inputClass}
                    value={settings.dataScopes[permissionRole]}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        dataScopes: {
                          ...settings.dataScopes,
                          [permissionRole]: e.target.value as DataScope,
                        },
                      })
                    }
                  >
                    <option value="own">僅自己</option>
                    <option value="store">本店</option>
                    <option value="authorized">授權門市</option>
                    <option value="all">全部門市</option>
                  </select>
                </Field>
              </div>
            </div>
          </Panel>
        </div>
      )}

      {tab === "accounts" && accountsPermissions.view && (
        <div className="mt-5 grid gap-5 xl:grid-cols-2">
          {accountsPermissions.create && (
            <Panel
              className="xl:col-span-2"
              title="建立登入帳號"
              subtitle="先選授權門市，帳號建立後即可使用 Email 與初始密碼登入。"
            >
              <div className="grid gap-4 p-6 md:grid-cols-[1fr_1fr_180px_auto]">
                <Field label="Email">
                  <input
                    className={inputClass}
                    type="email"
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    placeholder="name@company.com"
                  />
                </Field>
                <Field label="初始密碼">
                  <input
                    className={inputClass}
                    type="password"
                    minLength={8}
                    value={initialPassword}
                    onChange={(e) => setInitialPassword(e.target.value)}
                    placeholder="至少 8 個字元"
                    autoComplete="new-password"
                  />
                </Field>
                <Field label="身分">
                  <select
                    className={inputClass}
                    value={inviteRole}
                    onChange={(e) => setInviteRole(e.target.value as UserRole)}
                  >
                    <option value="employee">員工</option>
                    <option value="manager">店長</option>
                    <option value="admin">管理員</option>
                  </select>
                </Field>
                <div className="self-end">
                  <PrimaryButton
                    onClick={async () => {
                      try {
                        await createUser(inviteEmail, initialPassword, inviteRole, inviteStoreIds)
                        setInviteMessage("登入帳號已建立")
                        setInviteEmail("")
                        setInitialPassword("")
                        setInviteStoreIds([])
                        await load()
                      } catch (e) {
                        setInviteMessage(e instanceof Error ? e.message : "建立帳號失敗")
                      }
                    }}
                  >
                    <ShieldCheck size={16} />
                    建立帳號
                  </PrimaryButton>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 px-6 pb-6">
                {stores
                  .filter((store) => store.active)
                  .map((store) => (
                    <label
                      key={store.id}
                      className="flex items-center gap-2 rounded-md border border-zinc-800 px-3 py-2 text-sm text-zinc-300"
                    >
                      <input
                        type="checkbox"
                        checked={inviteStoreIds.includes(store.id)}
                        onChange={(event) =>
                          setInviteStoreIds(
                            event.target.checked
                              ? [...inviteStoreIds, store.id]
                              : inviteStoreIds.filter((id) => id !== store.id),
                          )
                        }
                      />
                      {store.name}
                    </label>
                  ))}
              </div>
            </Panel>
          )}
          <Panel
            className="xl:col-span-2"
            title="一般帳號門市範圍"
            subtitle="可直接設定員工、店長與管理員能使用的門市；超級管理員固定擁有全部門市，不列在此處。"
          >
            <div className="space-y-4 p-5">
              {accounts.length === 0 ? (
                <div className="rounded-md border border-zinc-800 bg-[#050505] p-5 text-sm text-zinc-500">
                  目前沒有一般登入帳號。
                </div>
              ) : (
                accounts.map((a) => (
                  <div key={a.id} className="rounded-lg border border-zinc-800 bg-[#050505] p-4">
                    <div className="grid gap-3 lg:grid-cols-[1.3fr_170px_1fr_100px_80px]">
                      <div className="self-center text-sm font-medium text-white">{a.email}</div>
                      <select
                        disabled={!accountsPermissions.update}
                        className={inputClass}
                        value={a.role}
                        onChange={(e) =>
                          updateAccount(a.id, {
                            role: e.target.value as UserRole,
                          })
                        }
                      >
                        <option value="employee">員工</option>
                        <option value="manager">店長</option>
                        <option value="admin">管理員</option>
                      </select>
                      <select
                        disabled={!accountsPermissions.update}
                        className={inputClass}
                        value={a.employeeId ?? ""}
                        onChange={(e) =>
                          updateAccount(a.id, {
                            employeeId: e.target.value || undefined,
                          })
                        }
                      >
                        <option value="">未綁定員工</option>
                        {employees.map((emp) => (
                          <option key={emp.id} value={emp.id}>
                            {emp.name}
                          </option>
                        ))}
                      </select>
                      <label className="flex items-center justify-center gap-2 text-sm text-zinc-300">
                        <input
                          type="checkbox"
                          disabled={!accountsPermissions.update}
                          checked={a.active}
                          onChange={(e) => updateAccount(a.id, { active: e.target.checked })}
                        />
                        啟用
                      </label>
                      {accountsPermissions.delete && (
                        <button
                          onClick={async () => {
                            if (!confirm(`確定刪除 ${a.email}？`)) return
                            try {
                              await deleteAccount(a.id)
                              setInviteMessage(`${a.email} 已刪除`)
                              await load()
                            } catch (e) {
                              setInviteMessage(e instanceof Error ? e.message : "刪除失敗")
                            }
                          }}
                          className="flex items-center justify-center rounded-md border border-red-500/20 text-red-400 hover:bg-red-500/10"
                        >
                          <Trash2 size={15} />
                        </button>
                      )}
                    </div>
                    <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                      {stores
                        .filter((s) => s.active)
                        .map((s) => (
                          <label
                            key={s.id}
                            className="flex items-center gap-2 rounded-md border border-zinc-800 px-3 py-2.5 text-xs text-zinc-300"
                          >
                            <input
                              type="checkbox"
                              disabled={!accountsPermissions.update}
                              checked={a.storeIds.includes(s.id)}
                              onChange={(e) =>
                                updateAccount(a.id, {
                                  storeIds: e.target.checked
                                    ? [...a.storeIds, s.id]
                                    : a.storeIds.filter((id) => id !== s.id),
                                })
                              }
                            />
                            {s.name}
                          </label>
                        ))}
                    </div>
                  </div>
                ))
              )}
            </div>
          </Panel>
        </div>
      )}

      {tab === "export" && <ExportDataPanel stores={stores} settings={settings} />}

      {tab !== "export" &&
        (managementPermissions.update ||
          managementPermissions.create ||
          accountsPermissions.update) && (
          <div className="mt-5 flex flex-wrap items-center justify-end gap-3 rounded-lg border border-zinc-800 bg-[#090909] p-4">
            <span className="text-sm text-zinc-400">
              {settingsDirty || storesDirty || suppliersDirty || accountsDirty
                ? "有尚未儲存的變更"
                : "變更已儲存"}
            </span>
            <PrimaryButton
              disabled={
                savingChanges || !(settingsDirty || storesDirty || suppliersDirty || accountsDirty)
              }
              onClick={() => void saveCurrentTab()}
            >
              {savingChanges ? "儲存中…" : "儲存變更"}
            </PrimaryButton>
          </div>
        )}

      {message && (
        <div className="status-pulse mt-5 rounded-md border border-zinc-800 bg-black p-3 text-sm text-zinc-300">
          {message}
        </div>
      )}
    </div>
  )
}

function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
}) {
  return (
    <label className="flex items-center justify-between rounded-md border border-zinc-800 bg-[#050505] p-4 text-sm text-zinc-300">
      <span>{label}</span>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  )
}
function NumberSetting({
  label,
  value,
  onChange,
  step = 1,
  min,
  max,
}: {
  label: string
  value: number
  onChange: (value: number) => void
  step?: number
  min?: number
  max?: number
}) {
  return (
    <Field label={label}>
      <input
        className={inputClass}
        type="number"
        step={step}
        min={min}
        max={max}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </Field>
  )
}
function WeightSetting({
  label,
  value,
  onChange,
}: {
  label: string
  value: number
  onChange: (value: number) => void
}) {
  return (
    <Field label={label}>
      <select
        className={inputClass}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      >
        {[300, 400, 500, 600, 700, 800].map((v) => (
          <option key={v} value={v}>
            {v}
          </option>
        ))}
      </select>
    </Field>
  )
}
