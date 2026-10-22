import { useEffect, useMemo, useState } from "react";
import { Edit3, Plus, Save, Trash2, X } from "lucide-react";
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
import { getProducts, getStores } from "../data/settings";
import { useModulePermissions } from "../context/PermissionContext";
import {
  createWasteRecord,
  deleteWasteRecord,
  getWasteRecords,
  updateWasteRecord,
  type WasteForm,
} from "../data/waste";
import {
  currentMonthLocal,
  formatMoney,
  todayLocalISO,
  type Product,
  type Store,
  type WasteRecord,
} from "../types/domain";

const blank = (): WasteForm => ({
  wasteDate: todayLocalISO(),
  storeId: "",
  productId: "",
  quantity: "",
  reason: "報廢",
  note: "",
});
export default function WastePage() {
  const permissions = useModulePermissions("waste");
  const [stores, setStores] = useState<Store[]>([]),
    [products, setProducts] = useState<Product[]>([]),
    [records, setRecords] = useState<WasteRecord[]>([]),
    [forms, setForms] = useState<WasteForm[]>([blank()]),
    [editingId, setEditingId] = useState<string | null>(null),
    [tab, setTab] = useState(permissions.create ? "add" : "records"),
    [message, setMessage] = useSystemNoticeState(),
    [month, setMonth] = useState(currentMonthLocal()),
    [storeFilter, setStoreFilter] = useState(""),
    [saving, setSaving] = useState(false);
  const form = forms[0];
  const load = async () => {
    setStores(await getStores());
    setProducts(await getProducts());
    setRecords(await getWasteRecords());
  };
  useEffect(() => {
    void load();
  }, []);
  const patchForm = (index: number, patch: Partial<WasteForm>) =>
    setForms((rows) =>
      rows.map((row, i) => (i === index ? { ...row, ...patch } : row)),
    );
  const formError = (row: WasteForm) =>
    !row.wasteDate
      ? "請選擇日期"
      : !row.storeId
        ? "請選擇門市"
        : !row.productId
          ? "請選擇品項"
          : !(Number(row.quantity) > 0)
            ? "請填寫大於 0 的數量"
            : "";
  const addDraft = () =>
    setForms((rows) => [
      ...rows,
      { ...blank(), wasteDate: rows[0].wasteDate, storeId: rows[0].storeId },
    ]);
  const save = async () => {
    if (saving) return;
    try {
      if (editingId && !permissions.update)
        throw new Error("你沒有修改報廢紀錄的權限");
      if (!editingId && !permissions.create)
        throw new Error("你沒有新增報廢紀錄的權限");
      const invalidIndex = forms.findIndex((row) => formError(row));
      if (invalidIndex >= 0)
        throw new Error(
          `第 ${invalidIndex + 1} 筆：${formError(forms[invalidIndex])}`,
        );
      setSaving(true);
      if (editingId) await updateWasteRecord(editingId, form);
      else for (const row of forms) await createWasteRecord(row);
      const count = editingId ? 1 : forms.length;
      await load();
      setForms([blank()]);
      setEditingId(null);
      setMessage(`已儲存 ${count} 筆`);
      setTab("records");
    } catch (e) {
      setMessage(errorMessage(e, "儲存失敗"));
    } finally {
      setSaving(false);
    }
  };
  const edit = (r: WasteRecord) => {
    if (!permissions.update) return;
    setEditingId(r.id);
    setForms([
      {
        wasteDate: r.wasteDate,
        storeId: r.storeId,
        productId: r.productId,
        quantity: String(r.quantity),
        reason: r.reason ?? "報廢",
        note: r.note,
      },
    ]);
    setMessage("");
    setTab("add");
  };
  const remove = async (r: WasteRecord) => {
    if (!permissions.delete || !window.confirm("確定刪除這筆報廢紀錄？"))
      return;
    try {
      await deleteWasteRecord(r.id);
      await load();
      setMessage("報廢紀錄已刪除");
    } catch (e) {
      setMessage(errorMessage(e, "刪除失敗"));
    }
  };
  const storeName = (id: string) => stores.find((s) => s.id === id)?.name ?? id;
  const filtered = useMemo(
      () =>
        records.filter(
          (r) =>
            (!month || r.wasteDate.startsWith(month)) &&
            (!storeFilter || r.storeId === storeFilter),
        ),
      [records, month, storeFilter],
    ),
    totalAmount = filtered.reduce((s, r) => s + r.totalCost, 0),
    totalQuantity = filtered.reduce((s, r) => s + r.quantity, 0);
  return (
    <div>
      <PageHead
        eyebrow="WASTE"
        title="報廢"
        text="選擇公司品項並填數量，系統依目前參考成本自動計算；每筆會保存成本快照。"
      />
      <Tabs
        active={tab}
        onChange={setTab}
        items={[
          ...(permissions.create || permissions.update
            ? [{ id: "add", label: editingId ? "修改報廢" : "新增報廢" }]
            : []),
          { id: "records", label: "報廢查詢" },
        ]}
      />
      {tab === "add" ? (
        <div className="mt-5 grid gap-5 xl:grid-cols-[1fr_320px]">
          <Panel title={editingId ? "修改報廢紀錄" : "新增報廢紀錄"}>
            <div className="space-y-4 p-4 sm:p-6">
              {forms.map((row, index) => {
                const product = products.find((p) => p.id === row.productId);
                return (
                  <div
                    key={index}
                    className="rounded-lg border border-zinc-800 bg-transparent p-4"
                  >
                    <div className="mb-4 flex items-center justify-between">
                      <span className="text-sm font-medium text-white">
                        {editingId ? "修改資料" : `第 ${index + 1} 筆`}
                      </span>
                      {!editingId && forms.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setForms((rows) =>
                              rows.filter((_, i) => i !== index),
                            )
                          }
                          className="rounded-md border border-red-500/40 px-3 py-2 text-red-400"
                        >
                          移除
                        </button>
                      )}
                    </div>
                    <div className="grid gap-5 md:grid-cols-2">
                      <Field label="日期">
                        <input
                          className={inputClass}
                          type="date"
                          value={row.wasteDate}
                          onChange={(e) =>
                            patchForm(index, { wasteDate: e.target.value })
                          }
                        />
                      </Field>
                      <Field label="門市">
                        <select
                          className={inputClass}
                          value={row.storeId}
                          onChange={(e) =>
                            patchForm(index, { storeId: e.target.value })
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
                      <Field label="品項" wide>
                        <select
                          className={inputClass}
                          value={row.productId}
                          onChange={(e) =>
                            patchForm(index, { productId: e.target.value })
                          }
                        >
                          <option value="">請選擇品項</option>
                          {products.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.code}｜{p.name}｜{p.unit}｜成本{" "}
                              {p.referenceCost}
                            </option>
                          ))}
                        </select>
                      </Field>
                      <Field label="用途">
                        <select className={inputClass} value={row.reason} onChange={(e) => patchForm(index, { reason: e.target.value as WasteForm["reason"] })}>
                          <option value="報廢">報廢</option>
                          <option value="員工餐">員工餐</option>
                          <option value="檢體">檢體</option>
                          <option value="瑕疵品">瑕疵品</option>
                          <option value="測試用">測試用</option>
                        </select>
                      </Field>
                      <Field
                        label={`數量${product ? `（${product.unit}）` : ""}`}
                      >
                        <input
                          className={inputClass}
                          type="number"
                          min="0"
                          step="0.001"
                          value={row.quantity}
                          onChange={(e) =>
                            patchForm(index, { quantity: e.target.value })
                          }
                          placeholder="0"
                        />
                      </Field>
                      <Field label="備註">
                        <input
                          className={inputClass}
                          value={row.note}
                          onChange={(e) =>
                            patchForm(index, { note: e.target.value })
                          }
                          placeholder="選填"
                        />
                      </Field>
                    </div>
                  </div>
                );
              })}
            </div>
            {!editingId && (
              <div className="flex justify-center px-5 pb-5">
                <PrimaryButton onClick={addDraft}>
                  <Plus size={16} />
                  新增另一個品項
                </PrimaryButton>
              </div>
            )}
            <div className="flex flex-col items-center gap-3 border-t border-zinc-800 px-6 py-5 sm:flex-row sm:justify-between">
              <span className="text-sm text-white">{message}</span>
              <div className="flex gap-2">
                {editingId && (
                  <SecondaryButton
                    disabled={saving}
                    onClick={() => {
                      setEditingId(null);
                      setForms([blank()]);
                      setMessage("");
                    }}
                  >
                    <X size={16} />
                    取消
                  </SecondaryButton>
                )}
                <PrimaryButton
                  disabled={saving}
                  onClick={() => void save()}
                >
                  <Save size={16} />
                  {saving
                    ? "儲存中…"
                    : editingId
                      ? "儲存修改"
                      : `儲存 ${forms.length} 筆`}
                </PrimaryButton>
              </div>
            </div>
          </Panel>
          <Panel
            title="報廢成本（分析用）"
            subtitle="不會再次加入總支出。"
            className="h-fit"
          >
            <div className="space-y-3 p-5">
              {forms.map((row, index) => {
                const p = products.find(
                    (product) => product.id === row.productId,
                  ),
                  amount =
                    (Number(row.quantity) || 0) * (p?.referenceCost ?? 0);
                return (
                  <div
                    key={index}
                    className="border-b border-zinc-800 pb-3 last:border-0"
                  >
                    <div className="text-xs text-zinc-500">
                      第 {index + 1} 筆 · {p?.name ?? "尚未選擇品項"}
                    </div>
                    <div className="mt-1 text-xl font-semibold text-white">
                      {formatMoney(amount, 2)}
                    </div>
                  </div>
                );
              })}
            </div>
          </Panel>
        </div>
      ) : (
        <Panel
          className="mt-5"
          title={`用途成本合計 ${formatMoney(totalAmount)}｜數量 ${totalQuantity.toLocaleString()}`}
        >
          <div className="grid gap-3 border-b border-zinc-800 p-5 md:grid-cols-2">
            <input
              className={`${inputClass} max-w-52`}
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
            />
            <select
              className={`${inputClass} max-w-60`}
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
          </div>
          <div className="overflow-x-auto">
            {filtered.length === 0 ? (
              <EmptyState text="目前沒有報廢紀錄" />
            ) : (
              <table className="w-full min-w-[900px] text-sm">
                <thead className="bg-[#050505] text-left text-xs text-zinc-500">
                  <tr>
                    <th className="px-5 py-4">日期</th>
                    <th className="px-5 py-4">門市</th>
                    <th className="px-5 py-4">品項</th>
                    <th className="px-5 py-4">用途</th>
                    <th className="px-5 py-4 text-right">數量</th>
                    <th className="px-5 py-4 text-right">成本快照</th>
                    <th className="px-5 py-4 text-right">報廢金額</th>
                    <th className="px-5 py-4">備註</th>
                    <th className="px-5 py-4 text-right">操作</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((r) => (
                    <tr key={r.id} className="border-t border-zinc-800">
                      <td className="px-5 py-4">{r.wasteDate}</td>
                      <td className="px-5 py-4">{storeName(r.storeId)}</td>
                      <td className="px-5 py-4">{r.productName}</td>
                      <td className="px-5 py-4">{r.reason ?? "報廢"}</td>
                      <td className="px-5 py-4 text-right">
                        {r.quantity} {r.unit}
                      </td>
                      <td className="px-5 py-4 text-right">
                        {formatMoney(r.unitCost, 2)}
                      </td>
                      <td className="px-5 py-4 text-right font-medium text-white">
                        {formatMoney(r.totalCost)}
                      </td>
                      <td className="px-5 py-4 text-zinc-500">
                        {r.note || "—"}
                      </td>
                      <td className="px-5 py-4 text-right">
                        {permissions.update && (
                          <button
                            type="button"
                            onClick={() => edit(r)}
                            className="mr-1 rounded-lg p-2 text-zinc-500"
                          >
                            <Edit3 size={15} />
                          </button>
                        )}
                        {permissions.delete && (
                          <button
                            type="button"
                            onClick={() => void remove(r)}
                            className="rounded-lg p-2 text-red-400"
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
