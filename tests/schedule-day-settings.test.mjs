import assert from "node:assert/strict"
import fs from "node:fs/promises"
import ts from "typescript"

const asModule = (code) => `data:text/javascript;base64,${Buffer.from(code).toString("base64")}`
const source = await fs.readFile(
  new URL("../src/data/scheduleDaySettings.ts", import.meta.url),
  "utf8",
)
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText
const supabase = asModule("export const supabase = null; export const supabaseConfigured = false;")
const storage = asModule(`let rows = [];
export const readJSON = (_key, fallback) => rows.length ? structuredClone(rows) : fallback;
export const writeJSON = (_key, value) => { rows = structuredClone(value) };
export const subscribeStorage = () => () => {};`)
const moduleCode = compiled
  .replace('"../lib/supabase"', JSON.stringify(supabase))
  .replace('"./storage"', JSON.stringify(storage))
const { getScheduleDaySettings, saveScheduleDaySetting } = await import(asModule(moduleCode))

assert.deepEqual(await getScheduleDaySettings("store-a", "2026-10"), [])
await saveScheduleDaySetting({
  storeId: "store-a",
  workDate: "2026-10-03",
  isClosed: true,
  mealTime: " 11:00–13:30 ",
})
await saveScheduleDaySetting({
  storeId: "store-a",
  workDate: "2026-10-05",
  isClosed: false,
  mealTime: "17:00–19:00",
})
await saveScheduleDaySetting({
  storeId: "store-b",
  workDate: "2026-10-03",
  isClosed: false,
  mealTime: "",
})
assert.equal((await getScheduleDaySettings("store-a", "2026-10")).length, 2)
assert.equal((await getScheduleDaySettings("store-a", "2026-10"))[0].mealTime, "11:00–13:30")
await saveScheduleDaySetting(
  { storeId: "store-a", workDate: "2026-10-03", isClosed: false, mealTime: "" },
  true,
)
assert.equal((await getScheduleDaySettings("store-a", "2026-10"))[0].isClosed, false)
assert.equal((await getScheduleDaySettings("store-b", "2026-10"))[0].isClosed, false)
assert.deepEqual(await getScheduleDaySettings("store-a", "2026-11"), [])
await assert.rejects(
  () =>
    saveScheduleDaySetting({
      storeId: "store-a",
      workDate: "2026-10-02",
      isClosed: false,
      mealTime: "x".repeat(121),
    }),
  /120/,
)
console.log(
  "PASS: day settings store/month isolation, manual closure, meal-time update and validation",
)
