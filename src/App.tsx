import { lazy, Suspense, useEffect, useState } from "react"
import {
  BarChart3,
  ChevronRight,
  CircleDollarSign,
  ClipboardCheck,
  LogOut,
  Moon,
  Package,
  ReceiptText,
  Settings2,
  Sun,
  Trash2,
  UserCog,
  Users,
  Wallet,
  Wrench,
} from "lucide-react"
import AuthPage from "./pages/AuthPage"
import { getCurrentUser, signOut, subscribeAuth, type AppUser } from "./data/auth"
import { can } from "./data/permissions"
import { getSettings, subscribeSettings } from "./data/settings"
import { applyMotionSettings } from "./lib/motion"
import { applyTypographySettings } from "./lib/typography"
import { PermissionProvider } from "./context/PermissionContext"
import { DEFAULT_SETTINGS, type PermissionModule, type SystemSettings } from "./types/domain"
import chickenLogo from "./assets/sixstar-chicken.png"

const BusinessRecordsPage = lazy(() => import("./pages/BusinessRecordsPage"))
const DashboardPage = lazy(() => import("./pages/DashboardPage"))
const FixedCostsPage = lazy(() => import("./pages/FixedCostsPage"))
const PeoplePage = lazy(() => import("./pages/PeoplePage"))
const PurchasesPage = lazy(() => import("./pages/PurchasesPage"))
const InventoryPage = lazy(() => import("./pages/InventoryPage"))
const SchedulePage = lazy(() => import("./pages/MonthlySchedulePage"))
const SettingsPage = lazy(() => import("./pages/SettingsPage"))
const VariableCostsPage = lazy(() => import("./pages/VariableCostsPage"))
const WastePage = lazy(() => import("./pages/WastePage"))

type Page =
  | "dashboard"
  | "business"
  | "purchases"
  | "inventory"
  | "waste"
  | "fixed"
  | "variable"
  | "people"
  | "schedule"
  | "settings"
  | "salesHub"
  | "peopleHub"
type MobileTab = "dashboard" | "sales" | "people" | "management"

const desktopNav = [
  {
    id: "dashboard" as Page,
    label: "總覽",
    icon: BarChart3,
    module: "dashboard" as PermissionModule,
  },
  {
    id: "business" as Page,
    label: "營業紀錄",
    icon: Wallet,
    module: "business" as PermissionModule,
  },
  {
    id: "purchases" as Page,
    label: "進貨",
    icon: Package,
    module: "purchases" as PermissionModule,
  },
  {
    id: "inventory" as Page,
    label: "庫存盤點",
    icon: ClipboardCheck,
    module: "purchases" as PermissionModule,
  },
  { id: "waste" as Page, label: "報廢", icon: Trash2, module: "waste" as PermissionModule },
  {
    id: "fixed" as Page,
    label: "固定成本",
    icon: ReceiptText,
    module: "fixedCosts" as PermissionModule,
  },
  {
    id: "variable" as Page,
    label: "變動成本",
    icon: Wrench,
    module: "variableCosts" as PermissionModule,
  },
  { id: "people" as Page, label: "人員", icon: Users, module: "people" as PermissionModule },
  { id: "schedule" as Page, label: "排班", icon: UserCog, module: "schedule" as PermissionModule },
  {
    id: "settings" as Page,
    label: "設定",
    icon: Settings2,
    module: "settings" as PermissionModule,
  },
]
const exportModules: PermissionModule[] = [
  "business",
  "purchases",
  "waste",
  "fixedCosts",
  "variableCosts",
  "people",
  "schedule",
]

export default function App() {
  const [user, setUser] = useState<AppUser | null>(null)
  const [initializing, setInitializing] = useState(true)
  const [recoveryMode, setRecoveryMode] = useState(false)
  const [page, setPage] = useState<Page>("dashboard")
  const [mobileTab, setMobileTab] = useState<MobileTab>("dashboard")
  const [createBusinessSignal, setCreateBusinessSignal] = useState(0)
  const [settings, setSettings] = useState<SystemSettings>(DEFAULT_SETTINGS)
  const [theme, setTheme] = useState<"dark" | "light">(() =>
    localStorage.getItem("sixstar-theme") === "light" ? "light" : "dark",
  )
  const [brandLogo, setBrandLogo] = useState(
    () => localStorage.getItem("sixstar-brand-logo") || chickenLogo,
  )

  useEffect(() => {
    void getSettings()
      .then((next) => {
        setSettings(next)
        applyMotionSettings(next.motion)
        applyTypographySettings(next.typography)
      })
      .catch(() => {
        applyMotionSettings(DEFAULT_SETTINGS.motion)
        applyTypographySettings(DEFAULT_SETTINGS.typography)
      })
    void getCurrentUser().then((c) => {
      setUser(c)
      setInitializing(false)
    })
    const off = subscribeAuth((next, event) => {
      if (event === "PASSWORD_RECOVERY") setRecoveryMode(true)
      if (next) setUser(next)
      if (!next && event === "SIGNED_OUT") setUser(null)
    })
    return off
  }, [])
  useEffect(() => {
    if (!user) return
    const reload = () =>
      void getSettings().then((next) => {
        setSettings(next)
        applyMotionSettings(next.motion)
        applyTypographySettings(next.typography)
      })
    reload()
    const off = subscribeSettings(reload)
    return off
  }, [user])
  useEffect(() => {
    applyMotionSettings(settings.motion)
    applyTypographySettings(settings.typography)
  }, [settings.motion, settings.typography])
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.setItem("sixstar-theme", theme)
  }, [theme])
  useEffect(() => {
    if (brandLogo === chickenLogo) localStorage.removeItem("sixstar-brand-logo")
    else localStorage.setItem("sixstar-brand-logo", brandLogo)
  }, [brandLogo])
  const toggleTheme = () => setTheme((current) => (current === "dark" ? "light" : "dark"))

  const allowed = (module: PermissionModule) => (user ? can(user, settings, module, "view") : false)
  const canAccessManagement = Boolean(
    user &&
      (can(user, settings, "settings", "view") ||
        can(user, settings, "menu", "view") ||
        can(user, settings, "accounts", "view") ||
        exportModules.some(
          (module) => can(user, settings, module, "view") && can(user, settings, module, "export"),
        )),
  )
  const navigate = (target: string) => {
    const next = target as Page
    const item = desktopNav.find((i) => i.id === next)
    if (next === "settings" && !canAccessManagement) return
    if (item && next !== "settings" && user && !can(user, settings, item.module, "view")) return
    setPage(next)
    if (next === "dashboard") setMobileTab("dashboard")
    else if (
      ["business", "purchases", "inventory", "waste", "fixed", "variable", "salesHub"].includes(
        next,
      )
    )
      setMobileTab("sales")
    else if (["people", "schedule", "peopleHub"].includes(next)) setMobileTab("people")
    else setMobileTab("management")
    if (next === "business") setCreateBusinessSignal((v) => v + 1)
    window.scrollTo({ top: 0, behavior: "smooth" })
  }
  const switchMobile = (tab: MobileTab) => {
    setMobileTab(tab)
    if (tab === "dashboard") setPage("dashboard")
    if (tab === "sales") setPage("salesHub")
    if (tab === "people") setPage("peopleHub")
    if (tab === "management") setPage("settings")
  }

  if (initializing)
    return (
      <div className="flex min-h-screen items-center justify-center bg-black text-sm text-zinc-500">
        <div className="loading-sheen rounded-md border border-zinc-900 px-5 py-3">
          載入六星營運管理...
        </div>
      </div>
    )
  if (!user || recoveryMode)
    return (
      <AuthPage
        settings={settings}
        brandLogo={brandLogo}
        recoveryMode={recoveryMode}
        onSignedIn={(u) => {
          setUser(u)
          setRecoveryMode(false)
        }}
      />
    )

  const isSuperAdmin = user.role === "super_admin"
  const currentLabel =
    page === "settings" && mobileTab === "management"
      ? "管理"
      : (desktopNav.find((i) => i.id === page)?.label ??
        (page === "salesHub" ? "營業" : page === "peopleHub" ? "人事" : "總覽"))
  const labelFor = (id: Page, fallback: string) => {
    const map: Partial<Record<Page, keyof SystemSettings["labels"]>> = {
      dashboard: "dashboard",
      business: "business",
      purchases: "purchases",
      waste: "waste",
      fixed: "fixedCosts",
      variable: "variableCosts",
      people: "people",
      schedule: "schedule",
      settings: "settings",
    }
    return map[id] ? (settings.labels[map[id]!] ?? fallback) : fallback
  }
  const navItems = desktopNav.filter((item) => {
    if (item.id === "settings") return canAccessManagement
    if (!allowed(item.module)) return false
    const map: Partial<Record<Page, keyof SystemSettings["modules"]>> = {
      business: "business",
      purchases: "purchases",
      inventory: "purchases",
      waste: "waste",
      fixed: "fixedCosts",
      variable: "variableCosts",
      people: "people",
      schedule: "schedule",
    }
    const key = map[item.id]
    return !key || settings.modules[key] !== false
  })

  const salesItems = [
    {
      id: "business",
      label: "營業紀錄",
      text: "每天填寫各支付方式、月結客戶與待結款項",
      icon: Wallet,
      enabled: settings.modules.business !== false && allowed("business"),
    },
    {
      id: "purchases",
      label: "進貨",
      text: "按分類登錄進貨、拆分同單金額與查詢成本",
      icon: Package,
      enabled: settings.modules.purchases !== false && allowed("purchases"),
    },
    {
      id: "inventory",
      label: "庫存盤點",
      text: "登錄實際盤點數，查看進貨、報廢與營業數量變動",
      icon: ClipboardCheck,
      enabled: settings.modules.purchases !== false && allowed("purchases"),
    },
    {
      id: "variable",
      label: "變動成本",
      text: "文具、五金、耗材、維修等當日支出",
      icon: Wrench,
      enabled: settings.modules.variableCosts !== false && allowed("variableCosts"),
    },
    {
      id: "waste",
      label: "報廢",
      text: "選品項、填數量，自動保存成本快照",
      icon: Trash2,
      enabled: settings.modules.waste !== false && allowed("waste"),
    },
    {
      id: "fixed",
      label: "固定成本",
      text: "每月登錄，Dashboard 按當月天數自動分攤",
      icon: ReceiptText,
      enabled: settings.modules.fixedCosts !== false && allowed("fixedCosts"),
    },
  ].filter((i) => i.enabled)
  const peopleItems = [
    {
      id: "people",
      label: "人員",
      text: "薪資、成本倍數與門市綁定",
      icon: Users,
      enabled: settings.modules.people !== false && allowed("people"),
    },
    {
      id: "schedule",
      label: "排班",
      text: "班次與工讀實際工時計算",
      icon: UserCog,
      enabled: settings.modules.schedule !== false && allowed("schedule"),
    },
  ].filter((i) => i.enabled)

  return (
    <PermissionProvider user={user} settings={settings}>
      <div data-theme={theme} className="app-shell min-h-screen bg-black text-zinc-100">
        <aside className="fixed inset-y-0 left-0 z-40 hidden w-[232px] flex-col border-r border-zinc-800 bg-black lg:flex">
          <div className="border-b border-zinc-900 px-5 py-5">
            <div className="flex items-center gap-3">
              <div className="brand-mark brand-mark-sidebar">
                <img src={brandLogo} alt="" />
              </div>
              <div>
                <div className="text-lg font-semibold tracking-tight text-white">
                  {settings.companyName}
                </div>
                <div className="mt-1 text-[10px] tracking-[0.22em] text-zinc-600">
                  {settings.loginUi.operationsLabel}
                </div>
              </div>
            </div>
          </div>
          <nav aria-label="主要導覽" className="min-h-0 flex-1 overflow-y-auto px-3 py-5">
            {navItems.map((item) => {
              const Icon = item.icon,
                active = page === item.id
              return (
                <button
                  key={item.id}
                  aria-current={active ? "page" : undefined}
                  onClick={() => navigate(item.id)}
                  className={`mb-1 flex h-11 w-full items-center gap-3 rounded-md border px-3 text-sm transition ${active ? "border-zinc-700 bg-[#0a0a0a] text-white" : "border-transparent text-zinc-500 hover:border-zinc-900 hover:bg-[#050505] hover:text-white"}`}
                >
                  <Icon size={17} />
                  <span>{labelFor(item.id, item.label)}</span>
                </button>
              )
            })}
          </nav>
          <div className="mt-auto border-t border-zinc-900 px-5 py-5">
            <div className="truncate text-xs text-zinc-400">{user.email}</div>
            <div className="mt-1 text-[10px] text-zinc-600">
              {isSuperAdmin ? "SUPER ADMIN" : user.role.toUpperCase()}
            </div>
            <div className="mt-4 flex items-center gap-4">
              <button
                onClick={toggleTheme}
                className="header-icon-button inline-flex items-center gap-2 text-xs text-zinc-500 transition hover:text-white"
                aria-label={theme === "dark" ? "切換為淺色主題" : "切換為深色主題"}
              >
                {theme === "dark" ? <Sun size={14} /> : <Moon size={14} />}主題
              </button>
              <button
                onClick={async () => {
                  await signOut()
                  setUser(null)
                }}
                className="header-icon-button inline-flex items-center gap-2 text-xs text-zinc-600 transition hover:text-white"
              >
                <LogOut size={13} />
                登出
              </button>
            </div>
          </div>
        </aside>
        <header className="fixed left-0 right-0 top-0 z-[60] flex h-[64px] items-center border-b border-zinc-900 bg-black/95 px-4 backdrop-blur lg:left-[232px] lg:px-7">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="brand-mark brand-mark-mobile lg:hidden">
              <img src={brandLogo} alt="" />
            </div>
            <div className="min-w-0">
              <div className="truncate text-[9px] tracking-[0.16em] text-zinc-600">
                {settings.appName}
              </div>
              <div className="mt-0.5 truncate text-sm font-medium text-white">{currentLabel}</div>
            </div>
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-3 lg:hidden">
            <button
              onClick={toggleTheme}
              className="header-icon-button flex h-9 w-9 items-center justify-center text-zinc-400 transition hover:text-white"
              aria-label={theme === "dark" ? "切換為淺色主題" : "切換為深色主題"}
            >
              {theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}
            </button>
            <button
              onClick={async () => {
                await signOut()
                setUser(null)
              }}
              className="header-icon-button flex h-9 w-9 items-center justify-center text-zinc-500 transition hover:text-white"
            >
              <LogOut size={16} />
            </button>
          </div>
        </header>
        <main className="min-h-screen pb-24 pt-[64px] lg:ml-[232px] lg:pb-0">
          <div
            key={page}
            className="page-transition mx-auto w-full max-w-[1500px] px-3 py-5 sm:px-4 sm:py-7 md:px-8"
          >
            <Suspense
              fallback={
                <div
                  role="status"
                  className="loading-sheen rounded-md border border-zinc-800 px-5 py-6 text-sm text-zinc-400"
                >
                  正在載入頁面…
                </div>
              }
            >
              {page === "dashboard" && allowed("dashboard") && <DashboardPage />}
              {page === "business" && allowed("business") && (
                <BusinessRecordsPage createSignal={createBusinessSignal} />
              )}
              {page === "purchases" && allowed("purchases") && <PurchasesPage />}
              {page === "inventory" && allowed("purchases") && <InventoryPage />}
              {page === "waste" && allowed("waste") && <WastePage />}
              {page === "fixed" && allowed("fixedCosts") && <FixedCostsPage />}
              {page === "variable" && allowed("variableCosts") && <VariableCostsPage />}
              {page === "people" && allowed("people") && <PeoplePage />}
              {page === "schedule" && allowed("schedule") && <SchedulePage />}
              {page === "settings" && canAccessManagement && (
                <SettingsPage
                  userRole={user.role}
                  brandLogo={brandLogo}
                  onBrandLogoChange={setBrandLogo}
                />
              )}
              {page === "salesHub" && (
                <Hub
                  title="營業"
                  subtitle="每日收入、進貨與成本紀錄"
                  items={salesItems}
                  onNavigate={navigate}
                />
              )}
              {page === "peopleHub" && (
                <Hub
                  title="人事"
                  subtitle="人員與排班管理"
                  items={peopleItems}
                  onNavigate={navigate}
                />
              )}
            </Suspense>
          </div>
        </main>
        <nav
          data-mobile-nav="true"
          className="mobile-bottom-nav fixed bottom-0 left-0 right-0 z-50 grid grid-cols-4 border-t border-zinc-800 bg-black pb-[env(safe-area-inset-bottom)] lg:hidden"
        >
          {[
            {
              id: "dashboard" as MobileTab,
              label: labelFor("dashboard", "營運總覽"),
              icon: BarChart3,
              visible: allowed("dashboard"),
            },
            {
              id: "sales" as MobileTab,
              label: labelFor("business", "營業紀錄"),
              icon: CircleDollarSign,
              visible: salesItems.length > 0,
            },
            {
              id: "people" as MobileTab,
              label: labelFor("people", "員工管理"),
              icon: Users,
              visible: peopleItems.length > 0,
            },
            {
              id: "management" as MobileTab,
              label: labelFor("settings", "系統設定"),
              icon: Settings2,
              visible: canAccessManagement,
            },
          ].map((item) => {
            const Icon = item.icon,
              active = mobileTab === item.id
            return (
              <button
                key={item.id}
                disabled={!item.visible}
                onClick={() => item.visible && switchMobile(item.id)}
                className={`relative flex min-h-[64px] flex-col items-center justify-center gap-1 text-[11px] transition ${active ? "mobile-nav-active text-white" : "text-zinc-600"} ${!item.visible ? "opacity-25" : ""}`}
              >
                <span
                  className={`absolute top-0 h-px bg-white transition-all ${active ? "w-full opacity-100" : "w-0 opacity-0"}`}
                />
                <Icon size={19} />
                <span>{item.label}</span>
              </button>
            )
          })}
        </nav>
      </div>
    </PermissionProvider>
  )
}

function Hub({
  title,
  subtitle,
  items,
  onNavigate,
}: {
  title: string
  subtitle: string
  items: Array<{ id: string; label: string; text: string; icon: typeof Wallet; enabled?: boolean }>
  onNavigate: (page: string) => void
}) {
  return (
    <div>
      <div className="text-[10px] tracking-[0.2em] text-zinc-600">
        {title === "營業" ? "BUSINESS" : title === "人事" ? "PEOPLE" : "MANAGEMENT"}
      </div>
      <h1 className="app-page-title mt-2 text-3xl font-semibold text-white">{title}</h1>
      <p className="mt-2 text-sm text-zinc-500">{subtitle}</p>
      <div className="mt-7 grid gap-3 sm:grid-cols-2">
        {items.length ? (
          items.map((item, index) => {
            const Icon = item.icon
            return (
              <button
                style={{ animationDelay: `calc(var(--motion-stagger) * ${index})` }}
                key={item.id}
                onClick={() => onNavigate(item.id)}
                className="row-enter group flex items-center gap-4 rounded-lg border border-zinc-800 bg-[#050505] p-5 text-left transition hover:-translate-y-0.5 hover:border-zinc-600"
              >
                <Icon size={19} className="shrink-0 text-zinc-400" />
                <div className="min-w-0 flex-1">
                  <div className="font-medium text-white">{item.label}</div>
                  <div className="mt-1 text-xs leading-5 text-zinc-500">{item.text}</div>
                </div>
                <ChevronRight
                  size={16}
                  className="text-zinc-700 transition group-hover:translate-x-0.5 group-hover:text-white"
                />
              </button>
            )
          })
        ) : (
          <div className="rounded-lg border border-zinc-800 bg-[#050505] p-6 text-sm text-zinc-500">
            目前沒有可管理的模組。
          </div>
        )}
      </div>
    </div>
  )
}
