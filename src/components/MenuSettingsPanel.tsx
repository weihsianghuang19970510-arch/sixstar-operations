import { useEffect, useMemo, useState } from "react"
import { Plus, Save, Trash2 } from "lucide-react"
import { Field, Panel, PrimaryButton, SecondaryButton, inputClass } from "./ui"
import { useModulePermissions } from "../context/PermissionContext"
import { deleteMenuItem, getMenuItems, saveMenuItem, type MenuItem } from "../data/menu"
import { getProducts, getStores } from "../data/settings"
import { errorMessage } from "../lib/errors"
import { formatMoney, type Product, type Store } from "../types/domain"

const newMenu = (stores: Store[]): MenuItem => ({
  id: `new_${Date.now()}`,
  code: "",
  name: "",
  active: true,
  recipes: [],
  stores: stores.map((store) => ({ storeId: store.id, price: 0, active: false })),
})
const quantityLabel = (product: Product) => (product.unit === "公斤" ? "克" : product.unit)
const displayQuantity = (product: Product, base: number) =>
  product.unit === "公斤" ? base * 1000 : base
const baseQuantity = (product: Product, value: number) =>
  product.unit === "公斤" ? value / 1000 : value

export default function MenuSettingsPanel() {
  const permissions = useModulePermissions("menu")
  const [menus, setMenus] = useState<MenuItem[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [stores, setStores] = useState<Store[]>([])
  const [editing, setEditing] = useState<MenuItem | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState("")
  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products])
  const cost =
    editing?.recipes.reduce(
      (sum, row) => sum + row.quantityBase * (productMap.get(row.productId)?.referenceCost ?? 0),
      0,
    ) ?? 0

  const reload = async () => {
    const [menuRows, productRows, storeRows] = await Promise.all([
      getMenuItems(),
      getProducts(true),
      getStores(),
    ])
    setMenus(menuRows)
    setProducts(productRows)
    setStores(storeRows)
  }
  useEffect(() => {
    void reload().catch((error) => setMessage(errorMessage(error, "載入菜單失敗")))
  }, [])
  const update = (patch: Partial<MenuItem>) =>
    setEditing((current) => (current ? { ...current, ...patch } : current))
  const startEdit = (item: MenuItem) => {
    setMessage("")
    setEditing({
      ...item,
      recipes: item.recipes.map((r) => ({ ...r })),
      stores: stores.map(
        (store) =>
          item.stores.find((p) => p.storeId === store.id) ?? {
            storeId: store.id,
            price: 0,
            active: false,
          },
      ),
    })
  }
  const save = async () => {
    if (!editing) return
    setBusy(true)
    setMessage("")
    try {
      await saveMenuItem(editing)
      await reload()
      setEditing(null)
      setMessage("菜單已儲存，營業填寫可選擇已啟用的門市菜單")
    } catch (error) {
      setMessage(errorMessage(error, "儲存菜單失敗"))
    } finally {
      setBusy(false)
    }
  }
  const remove = async (item: MenuItem) => {
    if (!window.confirm(`確定刪除菜單「${item.name}」？既有營業紀錄會保留。`)) return
    setBusy(true)
    setMessage("")
    try {
      await deleteMenuItem(item.id)
      await reload()
      if (editing?.id === item.id) setEditing(null)
      setMessage("菜單已刪除")
    } catch (error) {
      setMessage(errorMessage(error, "刪除菜單失敗"))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Panel
      className="mt-5"
      title="菜單品項"
      subtitle="不同菜單可以共用同一原料；系統自動編菜單代碼。每份原料用量計算參考食材成本，各門市各自設定售價。"
    >
      <div className="space-y-4 p-4 sm:p-5">
        {message && (
          <div
            role="status"
            className="rounded-md border border-zinc-700 px-4 py-3 text-sm text-zinc-200"
          >
            {message}
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm text-zinc-400">共 {menus.length} 項菜單</div>
          {permissions.create && (
            <SecondaryButton
              onClick={() => {
                setEditing(newMenu(stores))
                setMessage("")
              }}
            >
              <Plus size={16} />
              新增菜單
            </SecondaryButton>
          )}
        </div>
        <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
          {menus.map((item) => (
            <div key={item.id} className="rounded-lg border border-zinc-800 bg-[#080808] p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-xs text-zinc-500">
                    {item.code} · {item.active ? "啟用" : "停用"}
                  </div>
                  <div className="mt-1 font-medium text-white">{item.name}</div>
                </div>
                <div className="text-right text-xs text-zinc-400">
                  {item.recipes.length} 項原料
                  <br />
                  {item.stores.filter((p) => p.active).length} 間門市
                </div>
              </div>
              <div className="mt-3 flex gap-2">
                {permissions.update && (
                  <SecondaryButton onClick={() => startEdit(item)}>編輯</SecondaryButton>
                )}
                {permissions.delete && (
                  <button
                    className="rounded-md border border-red-800/60 px-3 py-2 text-sm text-red-400"
                    onClick={() => void remove(item)}
                    aria-label={`刪除${item.name}`}
                  >
                    <Trash2 size={15} />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
        {editing && (
          <div className="space-y-5 rounded-lg border border-zinc-700 bg-[#090909] p-4 sm:p-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="菜單代碼（自動）">
                <input
                  className={inputClass}
                  value={editing.id.startsWith("new_") ? "儲存時自動編號" : editing.code}
                  readOnly
                  aria-label="菜單代碼由系統自動編號"
                />
              </Field>
              <Field label="菜單名稱">
                <input
                  className={inputClass}
                  value={editing.name}
                  onChange={(e) => update({ name: e.target.value })}
                  placeholder="例如 招牌雞腿飯"
                />
              </Field>
            </div>
            <label className="flex items-center gap-2 text-sm text-zinc-200">
              <input
                type="checkbox"
                checked={editing.active}
                onChange={(e) => update({ active: e.target.checked })}
              />
              菜單總開關
            </label>
            <section>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-medium">每份配方</div>
                  <div className="text-xs text-zinc-500">
                    公斤原料可直接填克；其餘依品項成本單位填寫。
                  </div>
                </div>
                <SecondaryButton
                  onClick={() =>
                    update({ recipes: [...editing.recipes, { productId: "", quantityBase: 0 }] })
                  }
                >
                  <Plus size={15} />
                  新增原料
                </SecondaryButton>
              </div>
              <div className="space-y-2">
                {editing.recipes.map((row, index) => {
                  const product = productMap.get(row.productId)
                  return (
                    <div
                      key={index}
                      className="grid gap-2 rounded-md border border-zinc-800 p-3 sm:grid-cols-[minmax(0,1fr)_130px_auto] sm:items-end"
                    >
                      <Field label="原料品項">
                        <select
                          className={inputClass}
                          value={row.productId}
                          onChange={(e) =>
                            update({
                              recipes: editing.recipes.map((r, i) =>
                                i === index ? { productId: e.target.value, quantityBase: 0 } : r,
                              ),
                            })
                          }
                        >
                          <option value="">請選擇品項</option>
                          {products
                            .filter((p) => p.active || p.id === row.productId)
                            .map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.code} · {p.name}
                              </option>
                            ))}
                        </select>
                      </Field>
                      <Field label={`每份用量${product ? `（${quantityLabel(product)}）` : ""}`}>
                        <input
                          className={inputClass}
                          type="number"
                          min="0"
                          step={product?.unit === "公斤" ? "0.1" : "0.001"}
                          value={
                            product && row.quantityBase
                              ? displayQuantity(product, row.quantityBase)
                              : ""
                          }
                          onChange={(e) =>
                            update({
                              recipes: editing.recipes.map((r, i) =>
                                i === index
                                  ? {
                                      ...r,
                                      quantityBase: product
                                        ? baseQuantity(product, Number(e.target.value))
                                        : 0,
                                    }
                                  : r,
                              ),
                            })
                          }
                        />
                      </Field>
                      <button
                        type="button"
                        className="rounded-md border border-zinc-700 px-3 py-3 text-sm text-zinc-300"
                        onClick={() =>
                          update({ recipes: editing.recipes.filter((_, i) => i !== index) })
                        }
                      >
                        移除
                      </button>
                    </div>
                  )
                })}
              </div>
              <div className="mt-3 text-sm text-zinc-300">
                每份參考食材成本 <strong className="ml-2 text-white">{formatMoney(cost)}</strong>
                <span className="ml-2 text-xs text-zinc-500">
                  ＝各原料每份用量 × 品項參考單位成本
                </span>
              </div>
            </section>
            <section>
              <div className="mb-2 font-medium">各門市售價與上架</div>
              <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {editing.stores.map((price, index) => (
                  <div key={price.storeId} className="rounded-md border border-zinc-800 p-3">
                    <label className="flex items-center gap-2 text-sm text-white">
                      <input
                        type="checkbox"
                        checked={price.active}
                        onChange={(e) =>
                          update({
                            stores: editing.stores.map((p, i) =>
                              i === index ? { ...p, active: e.target.checked } : p,
                            ),
                          })
                        }
                      />
                      {stores.find((s) => s.id === price.storeId)?.name ?? price.storeId}
                    </label>
                    <div className="mt-2">
                      <Field label="售價">
                        <input
                          className={inputClass}
                          type="number"
                          min="0"
                          step="0.01"
                          value={price.price}
                          onChange={(e) =>
                            update({
                              stores: editing.stores.map((p, i) =>
                                i === index ? { ...p, price: Number(e.target.value) } : p,
                              ),
                            })
                          }
                        />
                      </Field>
                    </div>
                    <div className="mt-2 text-xs text-zinc-400">
                      參考毛利 {formatMoney(price.price - cost)}
                    </div>
                  </div>
                ))}
              </div>
            </section>
            <div className="flex justify-end gap-2">
              <SecondaryButton onClick={() => setEditing(null)}>取消</SecondaryButton>
              <PrimaryButton disabled={busy} onClick={() => void save()}>
                <Save size={16} />
                {busy ? "儲存中…" : "儲存菜單"}
              </PrimaryButton>
            </div>
          </div>
        )}
      </div>
    </Panel>
  )
}
