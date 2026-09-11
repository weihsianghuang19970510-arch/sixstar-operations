import { useEffect, useMemo, useState } from "react";
import { Edit3, Plus, Save, Search, Trash2, X } from "lucide-react";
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
import { getSettings, getStores } from "../data/settings";
import { useModulePermissions } from "../context/PermissionContext";
import {
  createVariableCost,
  deleteVariableCost,
  getVariableCosts,
  updateVariableCost,
  type VariableCostForm,
} from "../data/variableCosts";
import {
  currentMonthLocal,
  formatMoney,
  todayLocalISO,
  type Store,
  type SystemSettings,
  type VariableCostRecord,
} from "../types/domain";

const blank = (): VariableCostForm => ({
  costDate: todayLocalISO(),
  storeId: "",
  categoryId: "stationery",
  description: "",
  amount: "",
  note: "",
});

export default function VariableCostsPage() {
  const permissions = useModulePermissions("variableCosts");
  const [stores, setStores] = useState<Store[]>([]),
    [settings, setSettings] = useState<SystemSettings | null>(null),
    [records, setRecords] = useState<VariableCostRecord[]>([]),
    [forms, setForms] = useState<VariableCostForm[]>([blank()]),
    [editingId, setEditingId] = useState<string | null>(null),
    [tab, setTab] = useState(permissions.create ? "add" : "records"),
    [message, setMessage] = useSystemNoticeState(),
    [search, setSearch] = useState(""),
    [month, setMonth] = useState(currentMonthLocal()),
    [storeFilter, setStoreFilter] = useState(""),
    [saving, setSaving] = useState(false);
  const form = forms[0];
  const load = async () => {
    const s = await getSettings();
    setSettings(s);
    setStores(await getStores());
    setRecords(await getVariableCosts());
    const first = s.variableCostCategories.find((c) => c.active);
    if (first)
      setForms((rows) =>
        rows.map((row) =>
          s.variableCostCategories.some(
            (c) => c.id === row.categoryId && c.active,
          )
            ? row
            : { ...row, categoryId: first.id },
        ),
      );
  };
  useEffect(() => {
    void load();
  }, []);
  const patchForm = (index: number, patch: Partial<VariableCostForm>) =>
    setForms((rows) =>
      rows.map((row, i) => (i === index ? { ...row, ...patch } : row)),
    );
  const formError = (row: VariableCostForm) =>
    !row.costDate
      ? "請選擇日期"
      : !row.storeId
        ? "請選擇門市"
        : !row.categoryId
          ? "請選擇分類"
          : !row.description.trim()
            ? "請填寫支出內容"
            : !(Number(row.amount) > 0)
              ? "請填寫大於 0 的金額"
              : "";
  const addDraft = () =>
    setForms((rows) => [
      ...rows,
      {
        ...blank(),
        costDate: rows[0].costDate,
        storeId: rows[0].storeId,
        categoryId: rows[0].categoryId,
      },
    ]);
  const save = async () => {
    if (saving) return;
    try {
      if (editingId && !permissions.update)
        throw new Error("你沒有修改變動成本的權限");
      if (!editingId && !permissions.create)
        throw new Error("你沒有新增變動成本的權限");
      const invalidIndex = forms.findIndex((row) => formError(row));
      if (invalidIndex >= 0)
        throw new Error(
          `第 ${invalidIndex + 1} 筆：${formError(forms[invalidIndex])}`,
        );
      setSaving(true);
      if (editingId) await updateVariableCost(editingId, form);
      else for (const row of forms) await createVariableCost(row);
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
  const edit = (r: VariableCostRecord) => {
    if (!permissions.update) return;
    setEditingId(r.id);
    setForms([
      {
        costDate: r.costDate,
        storeId: r.storeId,
        categoryId: r.categoryId,
        description: r.description,
        amount: String(r.amount),
        note: r.note,
      },
    ]);
    setMessage("");
    setTab("add");
  };
  const remove = async (r: VariableCostRecord) => {
    if (!permissions.delete || !window.confirm("確定刪除這筆變動成本？"))
      return;
    try {
      await deleteVariableCost(r.id);
      await load();
      setMessage("變動成本已刪除");
    } catch (e) {
      setMessage(errorMessage(e, "刪除失敗"));
    }
  };
  const storeName = (id: string) => stores.find((s) => s.id === id)?.name ?? id,
    catName = (id: string) =>
      settings?.variableCostCategories.find((c) => c.id === id)?.name ?? id;
  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();
    return records.filter(
      (r) =>
        (!month || r.costDate.startsWith(month)) &&
        (!storeFilter || r.storeId === storeFilter) &&
        (!q ||
          r.description.toLowerCase().includes(q) ||
          r.note.toLowerCase().includes(q) ||
          storeName(r.storeId).toLowerCase().includes(q) ||
          catName(r.categoryId).toLowerCase().includes(q)),
    );
  }, [records, month, storeFilter, search, stores, settings]);
  const total = filtered.reduce((sum, row) => sum + row.amount, 0);
  return (
    <div>
      <PageHead
        eyebrow="VARIABLE COSTS"
        title="變動成本"
        text="記錄文具、五金、耗材、維修、交通等當日零星支出；會直接計入該日支出與損益。"
      />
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
          title={editingId ? "修改變動成本" : "新增變動成本"}
        >
          <div className="space-y-4 p-4 sm:p-6">
            {forms.map((row, index) => (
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
                        setForms((rows) => rows.filter((_, i) => i !== index))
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
                      value={row.costDate}
                      onChange={(e) =>
                        patchForm(index, { costDate: e.target.value })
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
                  <Field label="分類">
                    <select
                      className={inputClass}
                      value={row.categoryId}
                      onChange={(e) =>
                        patchForm(index, { categoryId: e.target.value })
                      }
                    >
                      {settings?.variableCostCategories
                        .filter((c) => c.active)
                        .map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                    </select>
                  </Field>
                  <Field label="支出內容">
                    <input
                      className={inputClass}
                      value={row.description}
                      onChange={(e) =>
                        patchForm(index, { description: e.target.value })
                      }
                      placeholder="例如：A4影印紙、燈管、螺絲..."
                    />
                  </Field>
                  <Field label="金額" wide>
                    <input
                      className={`${inputClass} text-xl font-semibold`}
                      type="number"
                      min="0"
                      value={row.amount}
                      onChange={(e) =>
                        patchForm(index, { amount: e.target.value })
                      }
                      placeholder="0"
                    />
                  </Field>
                  <Field label="備註" wide>
                    <textarea
                      className={`${inputClass} h-auto min-h-28 py-3`}
                      value={row.note}
                      onChange={(e) =>
                        patchForm(index, { note: e.target.value })
                      }
                      placeholder="選填"
                    />
                  </Field>
                </div>
              </div>
            ))}
          </div>
          {!editingId && (
            <div className="flex justify-center px-5 pb-5">
              <PrimaryButton onClick={addDraft}>
                <Plus size={16} />
                新增另一筆成本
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
      ) : (
        <Panel className="mt-5" title={`查詢合計 ${formatMoney(total)}`}>
          <div className="grid gap-3 border-b border-zinc-800 p-5 md:grid-cols-[1fr_180px_180px]">
            <div className="relative">
              <Search
                size={16}
                className="absolute left-4 top-1/2 -translate-y-1/2 text-zinc-500"
              />
              <input
                className={`${inputClass} pl-11`}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="搜尋分類、內容、門市、備註..."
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
          </div>
          <div className="overflow-x-auto">
            {filtered.length === 0 ? (
              <EmptyState text="目前沒有變動成本紀錄" />
            ) : (
              <table className="w-full min-w-[850px] text-sm">
                <thead className="bg-[#050505] text-left text-xs text-zinc-500">
                  <tr>
                    <th className="px-5 py-4">日期</th>
                    <th className="px-5 py-4">門市</th>
                    <th className="px-5 py-4">分類</th>
                    <th className="px-5 py-4">內容</th>
                    <th className="px-5 py-4 text-right">金額</th>
                    <th className="px-5 py-4">備註</th>
                    <th className="px-5 py-4 text-right">操作</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((r) => (
                    <tr key={r.id} className="border-t border-zinc-800">
                      <td className="px-5 py-4">{r.costDate}</td>
                      <td className="px-5 py-4">{storeName(r.storeId)}</td>
                      <td className="px-5 py-4">{catName(r.categoryId)}</td>
                      <td className="px-5 py-4">{r.description}</td>
                      <td className="px-5 py-4 text-right font-medium text-white">
                        {formatMoney(r.amount)}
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
