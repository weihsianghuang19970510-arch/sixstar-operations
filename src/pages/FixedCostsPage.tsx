import { useEffect, useMemo, useState } from "react"
import { Edit3, Save, Trash2, X } from "lucide-react"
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
import {
  deleteFixedCost,
  getFixedCosts,
  saveFixedCost,
  totalFixedCost,
  type FixedCostForm,
} from "../data/fixedCosts"
import { getStores } from "../data/settings"
import { useModulePermissions } from "../context/PermissionContext"
import { currentMonthLocal, formatMoney, type FixedCostRecord, type Store } from "../types/domain"

const blank = (): FixedCostForm => ({
  month: currentMonthLocal(),
  storeId: "",
  rent: "",
  water: "",
  electricity: "",
  gas: "",
  internet: "",
  telephone: "",
  other: "",
  otherDescription: "",
  note: "",
})

export default function FixedCostsPage() {
  const permissions = useModulePermissions("fixedCosts")
  const [stores, setStores] = useState<Store[]>([])
  const [records, setRecords] = useState<FixedCostRecord[]>([])
  const [form, setForm] = useState<FixedCostForm>(blank())
  const [editingId, setEditingId] = useState<string | null>(null)
  const [tab, setTab] = useState(permissions.create ? "add" : "records")
  const [message, setMessage] = useSystemNoticeState()
  const [month, setMonth] = useState(currentMonthLocal())
  const [storeFilter, setStoreFilter] = useState("")
  const load = async () => {
    setStores(await getStores())
    setRecords(await getFixedCosts())
  }
  useEffect(() => {
    void load()
  }, [])
  const storeName = (id: string) => stores.find((store) => store.id === id)?.name ?? id
  const filtered = useMemo(
    () =>
      records.filter(
        (record) =>
          (!month || record.month === month) && (!storeFilter || record.storeId === storeFilter),
      ),
    [records, month, storeFilter],
  )
  const estimated = [
    form.rent,
    form.water,
    form.electricity,
    form.gas,
    form.internet,
    form.telephone,
    form.other,
  ].reduce((sum, value) => sum + (Number(value) || 0), 0)
  const [year, monthNumber] = form.month.split("-").map(Number)
  const daysThisMonth = year && monthNumber ? new Date(year, monthNumber, 0).getDate() : 30
  const estimatedDaily = estimated / daysThisMonth
  const save = async () => {
    try {
      if (editingId && !permissions.update) throw new Error("你沒有修改固定成本的權限")
      if (!editingId && !permissions.create) throw new Error("你沒有新增固定成本的權限")
      await saveFixedCost(form, editingId ?? undefined)
      await load()
      setForm(blank())
      setEditingId(null)
      setMessage("已儲存；同店同月再次儲存會更新原紀錄")
      setTab("records")
    } catch (error) {
      setMessage(errorMessage(error, "儲存失敗"))
    }
  }
  const edit = (record: FixedCostRecord) => {
    if (!permissions.update) return
    setEditingId(record.id)
    setForm({
      month: record.month,
      storeId: record.storeId,
      rent: String(record.rent),
      water: String(record.water),
      electricity: String(record.electricity),
      gas: String(record.gas),
      internet: String(record.internet),
      telephone: String(record.telephone),
      other: String(record.other),
      otherDescription: record.otherDescription,
      note: record.note,
    })
    setTab("add")
  }
  const remove = async (record: FixedCostRecord) => {
    if (!permissions.delete) return
    if (!window.confirm("確定刪除這筆固定成本？")) return
    try {
      await deleteFixedCost(record.id)
      await load()
      setMessage("固定成本已刪除")
    } catch (error) {
      setMessage(errorMessage(error, "刪除失敗"))
    }
  }
  return (
    <div>
      <PageHead
        eyebrow="FIXED COSTS"
        title="固定成本"
        text="每店每月一筆：房租、水費、電費、瓦斯費、網路費、電話費與其他固定成本。"
      />
      <Tabs
        active={tab}
        onChange={setTab}
        items={[
          ...(permissions.create || permissions.update
            ? [{ id: "add", label: editingId ? "修改成本" : "新增成本" }]
            : []),
          { id: "records", label: "成本查詢" },
        ]}
      />
      {tab === "add" ? (
        <div className="mt-5 grid gap-5 xl:grid-cols-[1fr_320px]">
          <Panel title={editingId ? "修改固定成本" : "新增固定成本"}>
            <div className="grid gap-5 p-6 md:grid-cols-2">
              <Field label="月份">
                <input
                  className={inputClass}
                  type="month"
                  value={form.month}
                  onChange={(e) => setForm({ ...form, month: e.target.value })}
                />
              </Field>
              <Field label="門市">
                <select
                  className={inputClass}
                  value={form.storeId}
                  onChange={(e) => setForm({ ...form, storeId: e.target.value })}
                >
                  <option value="">請選擇門市</option>
                  {stores.map((store) => (
                    <option key={store.id} value={store.id}>
                      {store.name}
                    </option>
                  ))}
                </select>
              </Field>
              {[
                ["房租", "rent"],
                ["水費", "water"],
                ["電費", "electricity"],
                ["瓦斯費", "gas"],
                ["網路費", "internet"],
                ["電話費", "telephone"],
                ["其他固定成本", "other"],
              ].map(([label, key]) => (
                <Field key={key} label={label}>
                  <input
                    className={inputClass}
                    type="number"
                    min="0"
                    value={form[key as keyof FixedCostForm]}
                    onChange={(e) => setForm({ ...form, [key]: e.target.value })}
                  />
                </Field>
              ))}
              <Field label="其他固定成本說明">
                <input
                  className={inputClass}
                  value={form.otherDescription}
                  onChange={(e) => setForm({ ...form, otherDescription: e.target.value })}
                  placeholder="例如：清潔、設備租金..."
                />
              </Field>
              <Field label="備註" wide>
                <textarea
                  className={`${inputClass} h-auto min-h-24 py-3`}
                  value={form.note}
                  onChange={(e) => setForm({ ...form, note: e.target.value })}
                />
              </Field>
            </div>
            <div className="flex items-center justify-between border-t border-zinc-800 px-6 py-5">
              <span className="text-sm text-white">{message}</span>
              <div className="flex gap-2">
                {editingId && (
                  <SecondaryButton
                    onClick={() => {
                      setEditingId(null)
                      setForm(blank())
                    }}
                  >
                    <X size={16} />
                    取消
                  </SecondaryButton>
                )}
                <PrimaryButton onClick={save}>
                  <Save size={16} />
                  儲存
                </PrimaryButton>
              </div>
            </div>
          </Panel>
          <Panel title="固定成本分攤預覽" className="h-fit">
            <div className="p-5">
              <div className="text-xs text-zinc-500">本月固定成本</div>
              <div className="mt-2 text-3xl font-semibold text-white">{formatMoney(estimated)}</div>
              <div className="mt-5 text-xs text-zinc-500">每日分攤（{daysThisMonth} 天）</div>
              <div className="mt-2 text-2xl font-semibold text-white">
                {formatMoney(estimatedDaily)}
              </div>
              <p className="mt-3 text-xs leading-5 text-zinc-500">
                Dashboard 查單日會只扣當日分攤；查多日則依實際天數累計。
              </p>
            </div>
          </Panel>
        </div>
      ) : (
        <Panel
          className="mt-5"
          title={storeFilter ? `${storeName(storeFilter)}成本` : "各店固定成本"}
        >
          <div className="grid gap-3 border-b border-zinc-800 p-5 sm:grid-cols-2">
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
              {stores.map((store) => (
                <option key={store.id} value={store.id}>
                  {store.name}
                </option>
              ))}
            </select>
          </div>
          <div className="overflow-x-auto">
            {filtered.length === 0 ? (
              <EmptyState text="目前沒有符合條件的固定成本紀錄" />
            ) : (
              <table className="w-full min-w-[1000px] text-sm">
                <thead className="bg-[#050505] text-left text-xs text-zinc-500">
                  <tr>
                    <th className="px-5 py-4">月份</th>
                    <th className="px-5 py-4">門市</th>
                    <th className="px-5 py-4 text-right">房租</th>
                    <th className="px-5 py-4 text-right">水</th>
                    <th className="px-5 py-4 text-right">電</th>
                    <th className="px-5 py-4 text-right">瓦斯</th>
                    <th className="px-5 py-4 text-right">網路/電話</th>
                    <th className="px-5 py-4 text-right">其他</th>
                    <th className="px-5 py-4 text-right">合計</th>
                    <th className="px-5 py-4 text-right">操作</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((record) => (
                    <tr key={record.id} className="border-t border-zinc-800 hover:bg-white/[0.02]">
                      <td className="px-5 py-4 text-zinc-300">{record.month}</td>
                      <td className="px-5 py-4 text-zinc-200">{storeName(record.storeId)}</td>
                      <td className="px-5 py-4 text-right">{formatMoney(record.rent)}</td>
                      <td className="px-5 py-4 text-right">{formatMoney(record.water)}</td>
                      <td className="px-5 py-4 text-right">{formatMoney(record.electricity)}</td>
                      <td className="px-5 py-4 text-right">{formatMoney(record.gas)}</td>
                      <td className="px-5 py-4 text-right">
                        {formatMoney(record.internet + record.telephone)}
                      </td>
                      <td className="px-5 py-4 text-right">{formatMoney(record.other)}</td>
                      <td className="px-5 py-4 text-right font-medium text-white">
                        {formatMoney(totalFixedCost(record))}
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
                            onClick={() => remove(record)}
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
  )
}
