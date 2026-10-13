import { useEffect, useMemo, useState } from "react";
import {
  Edit3,
  PackagePlus,
  Plus,
  Save,
  Search,
  Trash2,
  X,
} from "lucide-react";
import {
  EmptyState,
  Field,
  PageHead,
  Panel,
  PrimaryButton,
  SecondaryButton,
  Tabs,
  inputClass,
} from "../components/ui";
import { useSystemNoticeState } from "../lib/systemNotice";
import { errorMessage } from "../lib/errors";
import {
  createPurchases,
  deletePurchase,
  getPurchases,
  getSuppliers,
  updatePurchase,
  type PurchaseForm,
} from "../data/purchases";
import {
  defaultProductPurchaseUnitId,
  getProductPurchaseUnits,
  getProducts,
  getSettings,
  getStores,
} from "../data/settings";
import { useModulePermissions } from "../context/PermissionContext";
import {
  PURCHASE_CATEGORY_LABELS,
  formatMoney,
  currentMonthLocal,
  todayLocalISO,
  type Product,
  type PurchaseCategory,
  type PurchaseRecord,
  type Store,
  type Supplier,
  type SystemSettings,
} from "../types/domain";

const blank = (): PurchaseForm => ({
  purchaseDate: todayLocalISO(),
  storeId: "",
  category: "",
  supplierName: "",
  amount: "",
  productId: "",
  quantity: "",
  purchaseUnitId: "box",
  note: "",
});
const qty = (n: number) =>
  Number.isInteger(n) ? String(n) : Number(n.toFixed(3)).toString();

export default function PurchasesPage() {
  const permissions = useModulePermissions("purchases");
  const [tab, setTab] = useState(permissions.create ? "add" : "records"),
    [form, setForm] = useState<PurchaseForm>(blank()),
    [records, setRecords] = useState<PurchaseRecord[]>([]),
    [stores, setStores] = useState<Store[]>([]),
    [products, setProducts] = useState<Product[]>([]),
    [settings, setSettings] = useState<SystemSettings | null>(null),
    [suppliers, setSuppliers] = useState<Supplier[]>([]),
    [editingId, setEditingId] = useState<string | null>(null),
    [message, setMessage] = useSystemNoticeState(),
    [search, setSearch] = useState(""),
    [month, setMonth] = useState(currentMonthLocal()),
    [storeFilter, setStoreFilter] = useState(""),
    [categoryFilter, setCategoryFilter] = useState(""),
    [saving, setSaving] = useState(false),
    [additionalForms, setAdditionalForms] = useState<PurchaseForm[]>([]);

  const load = async () => {
    const [r, s, p, set, sups] = await Promise.all([
      getPurchases(),
      getStores(),
      getProducts(),
      getSettings(),
      getSuppliers(),
    ]);
    setRecords(r);
    setStores(s);
    setProducts(p);
    setSettings(set);
    setSuppliers(sups);
  };
  useEffect(() => {
    void load();
  }, []);
  const storeName = (id: string) => stores.find((s) => s.id === id)?.name ?? id;
  const selectedProduct = products.find((p) => p.id === form.productId);
  const categories: PurchaseCategory[] = settings?.purchaseCategoryDefinitions
    .filter((category) => category.active)
    .map((category) => category.id) ?? [
    "packaging",
    "company",
    "vegetable",
    "frozen",
    "other",
  ];
  const categoryLabel = (id: string) =>
    settings?.purchaseCategoryDefinitions.find((category) => category.id === id)
      ?.name ??
    PURCHASE_CATEGORY_LABELS[id] ??
    id;
  const availableUnits =
    selectedProduct && settings
      ? getProductPurchaseUnits(selectedProduct, settings)
      : [];
  const selectedUnit = availableUnits.find(
    (u) => u.unitId === form.purchaseUnitId,
  );
  const entered = Number(form.quantity) || 0;
  const converted = entered * (selectedUnit?.factorToCostUnit ?? 0);
  const companyAmount =
    selectedProduct && selectedUnit
      ? converted * selectedProduct.referenceCost
      : 0;
  const formError = (row: PurchaseForm) => {
    if (!row.purchaseDate) return "請選擇日期";
    if (!row.storeId) return "請選擇門市";
    if (!row.category) return "請先選擇分類";
    if (!suppliers.some((supplier) => supplier.active && supplier.category === row.category && supplier.name === row.supplierName))
      return "請選擇此分類已啟用的供應商";
    if (row.category !== "company")
      return Number(row.amount) > 0 ? "" : "請填寫大於 0 的進貨金額";
    if (!row.productId) return "請選擇公司品項";
    if (!(Number(row.quantity) > 0)) return "請填寫大於 0 的數量";
    if (!row.purchaseUnitId) return "請選擇單位";
    const product = products.find((item) => item.id === row.productId);
    const units =
      product && settings ? getProductPurchaseUnits(product, settings) : [];
    const unit = units.find((item) => item.unitId === row.purchaseUnitId);
    const calculated =
      (Number(row.quantity) || 0) *
      (unit?.factorToCostUnit ?? 0) *
      (product?.referenceCost ?? 0);
    if (!unit) return "此品項沒有可用的單位換算，請到設定檢查單位";
    if (!(product?.referenceCost && calculated > 0))
      return "此品項尚未設定有效的參考成本";
    return "";
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return records.filter(
      (r) =>
        (!month || r.purchaseDate.startsWith(month)) &&
        (!storeFilter || r.storeId === storeFilter) &&
        (!categoryFilter || r.category === categoryFilter) &&
        (!q ||
          r.supplierName.toLowerCase().includes(q) ||
          (r.productName ?? "").toLowerCase().includes(q) ||
          storeName(r.storeId).toLowerCase().includes(q) ||
          r.note.toLowerCase().includes(q)),
    );
  }, [records, month, storeFilter, categoryFilter, search, stores]);

  const supplierOptions = (category: PurchaseCategory) =>
    suppliers.filter((supplier) => supplier.active && supplier.category === category);
  const changeCategory = (category: PurchaseCategory) =>
    setForm({
      ...form,
      category,
      supplierName: "",
      productId: category === "company" ? form.productId : "",
      quantity: category === "company" ? form.quantity : "",
      purchaseUnitId: category === "company" ? form.purchaseUnitId : "",
      amount: category === "company" ? "" : form.amount,
    });
  const chooseProduct = (id: string) => {
    const p = products.find((x) => x.id === id);
    const unit =
      p && settings ? defaultProductPurchaseUnitId(p, settings) : "box";
    setForm({
      ...form,
      productId: id,
      purchaseUnitId: unit,
      quantity: "",
      amount: "",
    });
    setMessage("");
  };

  const save = async () => {
    if (saving) return;
    try {
      if (editingId && !permissions.update)
        throw new Error("你沒有修改進貨紀錄的權限");
      if (!editingId && !permissions.create)
        throw new Error("你沒有新增進貨紀錄的權限");
      const rows = [form, ...additionalForms];
      const invalidIndex = rows.findIndex((row) => formError(row));
      if (invalidIndex >= 0)
        throw new Error(
          `第 ${invalidIndex + 1} 筆：${formError(rows[invalidIndex])}`,
        );
      setSaving(true);
      if (editingId) await updatePurchase(editingId, form);
      else await createPurchases(rows);
      await load();
      const count = editingId ? 1 : additionalForms.length + 1;
      setForm(blank());
      setAdditionalForms([]);
      setEditingId(null);
      setMessage(`已儲存 ${count} 筆`);
      setTab("records");
    } catch (e) {
      setMessage(errorMessage(e, "儲存失敗"));
    } finally {
      setSaving(false);
    }
  };
  const edit = (r: PurchaseRecord) => {
    if (!permissions.update) return;
    const product = products.find((p) => p.id === r.productId);
    let unitId = r.purchaseUnitId ?? "";
    if (!unitId && settings && product) {
      const available = getProductPurchaseUnits(product, settings);
      unitId =
        available.find((u) => u.label === r.unit)?.unitId ??
        defaultProductPurchaseUnitId(product, settings);
    }
    setEditingId(r.id);
    setAdditionalForms([]);
    setForm({
      purchaseDate: r.purchaseDate,
      storeId: r.storeId,
      category: r.category,
      supplierName: r.supplierName,
      amount: r.category === "company" ? "" : String(r.amount),
      productId: r.productId ?? "",
      quantity: r.quantity == null ? "" : String(r.quantity),
      purchaseUnitId: unitId,
      note: r.note,
    });
    setMessage("");
    setTab("add");
  };
  const remove = async (r: PurchaseRecord) => {
    if (!permissions.delete) return;
    if (!window.confirm("確定刪除這筆進貨紀錄？")) return;
    try {
      await deletePurchase(r.id);
      await load();
      setMessage("進貨紀錄已刪除");
    } catch (e) {
      setMessage(errorMessage(e, "刪除失敗"));
    }
  };

  return (
    <div>
      <PageHead eyebrow="PURCHASES" title="進貨" text="" />
      <Tabs
        active={tab}
        onChange={setTab}
        items={[
          ...(permissions.create || permissions.update
            ? [{ id: "add", label: editingId ? "修改紀錄" : "新增紀錄" }]
            : []),
          { id: "records", label: "紀錄查詢" },
        ]}
      />

      {tab === "add" ? (
        <Panel
          className="mt-5"
          title={editingId ? "修改進貨紀錄" : "新增進貨紀錄"}
        >
          <div className="space-y-4 p-4 sm:p-6">
            <div className="rounded-lg border border-zinc-800 bg-transparent p-4 sm:p-5">
              <div className="mb-4 flex items-center justify-between">
                <span className="text-sm font-medium text-white">
                  {editingId ? "修改資料" : "第 1 筆"}
                </span>
              </div>
              <div className="grid gap-5 md:grid-cols-2">
                <Field label="日期">
                  <input
                    className={inputClass}
                    type="date"
                    value={form.purchaseDate}
                    onChange={(e) =>
                      setForm({ ...form, purchaseDate: e.target.value })
                    }
                  />
                </Field>
                <Field label="門市">
                  <select
                    className={inputClass}
                    value={form.storeId}
                    onChange={(e) =>
                      setForm({ ...form, storeId: e.target.value })
                    }
                  >
                    <option value="">請選擇門市</option>
                    {stores.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="分類">
                  <select
                    className={inputClass}
                    value={form.category}
                    onChange={(e) =>
                      changeCategory(e.target.value as PurchaseCategory)
                    }
                  >
                    <option value="">請選擇分類</option>
                    {categories.map((c) => (
                      <option key={c} value={c}>
                        {categoryLabel(c)}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="供應商">
                  <select
                    className={inputClass}
                    value={form.supplierName}
                    disabled={!form.category}
                    onChange={(e) =>
                      setForm({ ...form, supplierName: e.target.value })
                    }
                  >
                    <option value="">{form.category ? "請選擇供應商" : "請先選擇分類"}</option>
                    {supplierOptions(form.category).map((s) => (
                      <option key={s.id} value={s.name}>{s.name}</option>
                    ))}
                  </select>
                  {form.category && !supplierOptions(form.category).length && <span className="text-xs text-amber-300">此分類尚無供應商，請至系統設定新增。</span>}
                </Field>

                {form.category === "company" ? (
                  <>
                    <Field label="公司品項" wide>
                      <select
                        className={inputClass}
                        value={form.productId}
                        onChange={(e) => chooseProduct(e.target.value)}
                      >
                        <option value="">請選擇品項</option>
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.code}｜{p.name}｜{p.packagingSpec || "未填規格"}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label="數量">
                      <input
                        className={inputClass}
                        type="number"
                        min="0"
                        step="0.001"
                        value={form.quantity}
                        onChange={(e) =>
                          setForm({ ...form, quantity: e.target.value })
                        }
                        placeholder="0"
                      />
                    </Field>
                    <Field label="單位">
                      <div className="flex min-h-11 flex-wrap items-center gap-2">
                        {availableUnits.length ? (
                          availableUnits.map((u) => (
                            <button
                              key={u.unitId}
                              type="button"
                              onClick={() =>
                                setForm({ ...form, purchaseUnitId: u.unitId })
                              }
                              className={`h-10 rounded-md border px-4 text-sm transition ${form.purchaseUnitId === u.unitId ? "filter-active border-white bg-white text-black" : "border-zinc-700 bg-black text-zinc-300 hover:border-zinc-500 hover:text-white"}`}
                            >
                              {u.label}
                            </button>
                          ))
                        ) : (
                          <span className="text-sm text-zinc-500">
                            請先選擇品項
                          </span>
                        )}
                      </div>
                    </Field>
                    <div className="md:col-span-2 grid gap-3 sm:grid-cols-2">
                      <div className="rounded-md border border-zinc-800 bg-black p-4">
                        <div className="text-[11px] text-zinc-500">換算後</div>
                        <div className="mt-1 text-lg text-white">
                          {selectedProduct && selectedUnit && entered > 0
                            ? `${qty(converted)} ${selectedProduct.unit}`
                            : "—"}
                        </div>
                      </div>
                      <div className="rounded-md border border-zinc-800 bg-black p-4">
                        <div className="text-[11px] text-zinc-500">
                          本筆進貨金額
                        </div>
                        <div className="mt-1 text-lg font-semibold text-white">
                          {formatMoney(companyAmount, 2)}
                        </div>
                      </div>
                    </div>
                  </>
                ) : (
                  <Field label="金額" wide>
                    <input
                      className={`${inputClass} text-xl font-semibold`}
                      type="number"
                      min="0"
                      value={form.amount}
                      onChange={(e) =>
                        setForm({ ...form, amount: e.target.value })
                      }
                      placeholder="0"
                    />
                  </Field>
                )}

                <Field label="備註" wide>
                  <textarea
                    className={`${inputClass} h-auto min-h-28 py-3`}
                    value={form.note}
                    onChange={(e) => setForm({ ...form, note: e.target.value })}
                  />
                </Field>
              </div>
            </div>
            {additionalForms.map((row, index) => {
              const product = products.find(
                (item) => item.id === row.productId,
              );
              const units =
                product && settings
                  ? getProductPurchaseUnits(product, settings)
                  : [];
              const unit = units.find(
                (item) => item.unitId === row.purchaseUnitId,
              );
              const convertedQuantity =
                (Number(row.quantity) || 0) * (unit?.factorToCostUnit ?? 0);
              const amount = convertedQuantity * (product?.referenceCost ?? 0);
              const update = (patch: Partial<PurchaseForm>) =>
                setAdditionalForms((rows) =>
                  rows.map((item, i) =>
                    i === index ? { ...item, ...patch } : item,
                  ),
                );
              return (
                <div
                  key={index}
                  className="rounded-lg border border-zinc-800 bg-transparent p-4 sm:p-5"
                >
                  <div className="mb-4 flex items-center justify-between">
                    <span className="text-sm font-medium text-white">
                      第 {index + 2} 筆
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setAdditionalForms((rows) =>
                          rows.filter((_, i) => i !== index),
                        )
                      }
                      className="rounded-md border border-red-500/40 px-3 py-2 text-red-400"
                    >
                      移除
                    </button>
                  </div>
                  <div className="grid gap-5 md:grid-cols-2">
                    <Field label="日期">
                      <input
                        className={inputClass}
                        type="date"
                        value={row.purchaseDate}
                        onChange={(e) =>
                          update({ purchaseDate: e.target.value })
                        }
                      />
                    </Field>
                    <Field label="門市">
                      <select
                        className={inputClass}
                        value={row.storeId}
                        onChange={(e) => update({ storeId: e.target.value })}
                      >
                        <option value="">請選擇門市</option>
                        {stores.map((store) => (
                          <option key={store.id} value={store.id}>
                            {store.name}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label="分類">
                      <select
                        className={inputClass}
                        value={row.category}
                        onChange={(e) =>
                          update({
                            category: e.target.value as PurchaseCategory,
                            supplierName: "",
                            productId: "",
                            quantity: "",
                            purchaseUnitId: "",
                            amount: "",
                          })
                        }
                      >
                        <option value="">請選擇分類</option>
                        {categories.map((category) => (
                          <option key={category} value={category}>
                            {categoryLabel(category)}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label="供應商">
                      <select
                        className={inputClass}
                        value={row.supplierName}
                        disabled={!row.category}
                        onChange={(e) =>
                          update({ supplierName: e.target.value })
                        }
                      >
                        <option value="">{row.category ? "請選擇供應商" : "請先選擇分類"}</option>
                        {supplierOptions(row.category).map((supplier) => <option key={supplier.id} value={supplier.name}>{supplier.name}</option>)}
                      </select>
                    </Field>
                    {row.category === "company" ? (
                      <>
                        <Field label="公司品項" wide>
                          <select
                            className={inputClass}
                            value={row.productId}
                            onChange={(e) => {
                              const nextProduct = products.find(
                                (item) => item.id === e.target.value,
                              );
                              update({
                                productId: e.target.value,
                                purchaseUnitId:
                                  nextProduct && settings
                                    ? defaultProductPurchaseUnitId(
                                        nextProduct,
                                        settings,
                                      )
                                    : "",
                                quantity: "",
                              });
                            }}
                          >
                            <option value="">請選擇品項</option>
                            {products.map((item) => (
                              <option key={item.id} value={item.id}>
                                {item.code}｜{item.name}｜
                                {item.packagingSpec || "未填規格"}
                              </option>
                            ))}
                          </select>
                        </Field>
                        <Field label="數量">
                          <input
                            className={inputClass}
                            type="number"
                            min="0"
                            step="0.001"
                            value={row.quantity}
                            onChange={(e) =>
                              update({ quantity: e.target.value })
                            }
                            placeholder="0"
                          />
                        </Field>
                        <Field label="單位">
                          <div className="flex min-h-11 flex-wrap items-center gap-2">
                            {units.length ? (
                              units.map((item) => (
                                <button
                                  key={item.unitId}
                                  type="button"
                                  onClick={() =>
                                    update({ purchaseUnitId: item.unitId })
                                  }
                                  className={`h-10 rounded-md border px-4 text-sm ${row.purchaseUnitId === item.unitId ? "filter-active border-white text-white" : "border-zinc-700 text-zinc-300"}`}
                                >
                                  {item.label}
                                </button>
                              ))
                            ) : (
                              <span className="text-sm text-zinc-500">
                                請先選擇品項
                              </span>
                            )}
                          </div>
                        </Field>
                        <div className="md:col-span-2 grid gap-3 sm:grid-cols-2">
                          <div className="rounded-md border border-zinc-800 p-4">
                            <div className="text-[11px] text-zinc-500">
                              換算後
                            </div>
                            <div className="mt-1 text-lg text-white">
                              {product && unit && Number(row.quantity) > 0
                                ? `${qty(convertedQuantity)} ${product.unit}`
                                : "—"}
                            </div>
                          </div>
                          <div className="rounded-md border border-zinc-800 p-4">
                            <div className="text-[11px] text-zinc-500">
                              本筆進貨金額
                            </div>
                            <div className="mt-1 text-lg font-semibold text-white">
                              {formatMoney(amount, 2)}
                            </div>
                          </div>
                        </div>
                      </>
                    ) : (
                      <Field label="金額" wide>
                        <input
                          className={`${inputClass} text-xl font-semibold`}
                          type="number"
                          min="0"
                          value={row.amount}
                          onChange={(e) => update({ amount: e.target.value })}
                          placeholder="0"
                        />
                      </Field>
                    )}
                    <Field label="備註" wide>
                      <textarea
                        className={`${inputClass} h-auto min-h-28 py-3`}
                        value={row.note}
                        onChange={(e) => update({ note: e.target.value })}
                        placeholder="選填"
                      />
                    </Field>
                  </div>
                </div>
              );
            })}
            {!editingId && (
              <div className="flex justify-center">
                <PrimaryButton
                  onClick={() =>
                    setAdditionalForms((rows) => [
                      ...rows,
                      {
                        ...blank(),
                        purchaseDate: form.purchaseDate,
                        storeId: form.storeId,
                        category: form.category,
                        supplierName: form.supplierName,
                      },
                    ])
                  }
                >
                  <Plus size={16} />
                  新增另一個品項
                </PrimaryButton>
              </div>
            )}
          </div>
          <div className="flex items-center justify-between border-t border-zinc-800 px-6 py-5">
            <span className="text-sm text-white">{message}</span>
            <div className="flex gap-2">
              {editingId && (
                <SecondaryButton
                  onClick={() => {
                    setEditingId(null);
                    setForm(blank());
                    setMessage("");
                  }}
                >
                  <X size={16} />
                  取消
                </SecondaryButton>
              )}
              <PrimaryButton disabled={saving} onClick={() => void save()}>
                <Save size={16} />
                {saving ? "儲存中…" : editingId ? "儲存修改" : "儲存"}
              </PrimaryButton>
            </div>
          </div>
        </Panel>
      ) : (
        <Panel className="mt-5">
          <div className="grid gap-3 border-b border-zinc-800 p-5 lg:grid-cols-[1fr_170px_170px_150px]">
            <div className="relative">
              <Search
                size={16}
                className="absolute left-4 top-1/2 -translate-y-1/2 text-zinc-500"
              />
              <input
                className={`${inputClass} pl-11`}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="搜尋供應商、品項、門市、備註..."
              />
            </div>
            <input
              className={inputClass}
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
            />
            <select
              className={inputClass}
              value={storeFilter}
              onChange={(e) => setStoreFilter(e.target.value)}
            >
              <option value="">所有門市</option>
              {stores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <select
              className={inputClass}
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              <option value="">所有分類</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {categoryLabel(c)}
                </option>
              ))}
            </select>
          </div>
          <div className="overflow-x-auto">
            {filtered.length === 0 ? (
              <EmptyState text="目前沒有進貨紀錄" />
            ) : (
              <table className="w-full min-w-[1180px] table-fixed text-sm">
                <thead className="bg-[#050505] text-left text-xs text-zinc-500">
                  <tr>
                    <th className="w-28 px-4 py-4">日期</th>
                    <th className="w-32 px-4 py-4">門市</th>
                    <th className="w-28 px-4 py-4">分類</th>
                    <th className="w-72 px-4 py-4">品項 / 供應商</th>
                    <th className="px-5 py-4 text-right">進貨數量</th>
                    <th className="px-5 py-4 text-right">換算後</th>
                    <th className="px-5 py-4 text-right">金額</th>
                    <th className="px-5 py-4">備註</th>
                    <th className="px-5 py-4 text-right">操作</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((r) => (
                    <tr
                      key={r.id}
                      className="border-t border-zinc-800 hover:bg-white/[0.02]"
                    >
                      <td className="whitespace-nowrap px-4 py-4 text-zinc-300">
                        {r.purchaseDate}
                      </td>
                      <td className="whitespace-nowrap px-4 py-4 text-zinc-200">
                        {storeName(r.storeId)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-4">
                        <span className="inline-flex items-center gap-2 text-zinc-300">
                          <PackagePlus size={14} className="text-white" />
                          {categoryLabel(r.category)}
                        </span>
                      </td>
                      <td className="break-words px-4 py-4 text-zinc-200">
                        {r.productName ? (
                          <>
                            <div>
                              {r.productCode}｜{r.productName}
                            </div>
                            <div className="mt-1 text-xs text-zinc-600">
                              {r.supplierName}
                            </div>
                          </>
                        ) : (
                          r.supplierName
                        )}
                      </td>
                      <td className="px-5 py-4 text-right text-zinc-300">
                        {r.quantity == null
                          ? "—"
                          : `${qty(r.quantity)} ${r.unit ?? ""}`}
                      </td>
                      <td className="px-5 py-4 text-right text-zinc-300">
                        {r.convertedQuantity == null
                          ? "—"
                          : `${qty(r.convertedQuantity)} ${r.costUnit ?? ""}`}
                      </td>
                      <td className="px-5 py-4 text-right font-medium text-white">
                        {formatMoney(r.amount, 2)}
                      </td>
                      <td className="px-5 py-4 text-zinc-500">
                        {r.note || "—"}
                      </td>
                      <td className="px-5 py-4 text-right">
                        {permissions.update && (
                          <button
                            onClick={() => edit(r)}
                            className="mr-1 rounded-lg p-2 text-zinc-500 hover:bg-zinc-800 hover:text-white"
                          >
                            <Edit3 size={15} />
                          </button>
                        )}
                        {permissions.delete && (
                          <button
                            onClick={() => remove(r)}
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
      )}
    </div>
  );
}
