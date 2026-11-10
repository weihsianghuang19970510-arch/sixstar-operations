import { supabase, supabaseConfigured } from "../lib/supabase"
import { readJSON, writeJSON } from "./storage"

export interface ProductQuantity {
  businessRecordId: string
  storeId: string
  businessDate: string
  productId: string
  productCode: string
  productName: string
  unit: string
  quantity: number
  stockDeductionPerMeal: number | null
}
const KEY = "sixstar_operations_business_product_quantities_v1"

export async function getBusinessProductQuantities(
  businessRecordId: string | null,
): Promise<ProductQuantity[]> {
  if (!businessRecordId) return []
  if (supabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from("business_product_quantities")
      .select(
        "business_record_id,store_id,business_date,product_id,product_code_snapshot,product_name_snapshot,unit_name_snapshot,quantity,stock_deduction_per_meal_snapshot",
      )
      .eq("business_record_id", businessRecordId)
    if (error) throw error
    return (data ?? []).map((row) => ({
      businessRecordId: row.business_record_id,
      storeId: row.store_id,
      businessDate: row.business_date,
      productId: row.product_id,
      productCode: row.product_code_snapshot,
      productName: row.product_name_snapshot,
      unit: row.unit_name_snapshot,
      quantity: Number(row.quantity),
      stockDeductionPerMeal:
        row.stock_deduction_per_meal_snapshot == null
          ? null
          : Number(row.stock_deduction_per_meal_snapshot),
    }))
  }
  return readJSON<ProductQuantity[]>(KEY, []).filter(
    (row) => row.businessRecordId === businessRecordId,
  )
}

export async function getProductQuantitiesForRecords(ids: string[]): Promise<ProductQuantity[]> {
  if (!ids.length) return []
  if (supabaseConfigured && supabase) {
    const client = supabase
    const batches = await Promise.all(
      Array.from({ length: Math.ceil(ids.length / 150) }, (_, index) =>
        client
          .from("business_product_quantities")
          .select(
            "business_record_id,store_id,business_date,product_id,product_code_snapshot,product_name_snapshot,unit_name_snapshot,quantity,stock_deduction_per_meal_snapshot",
          )
          .in("business_record_id", ids.slice(index * 150, (index + 1) * 150)),
      ),
    )
    for (const batch of batches) if (batch.error) throw batch.error
    return batches.flatMap((batch) =>
      (batch.data ?? []).map((row) => ({
        businessRecordId: row.business_record_id,
        storeId: row.store_id,
        businessDate: row.business_date,
        productId: row.product_id,
        productCode: row.product_code_snapshot,
        productName: row.product_name_snapshot,
        unit: row.unit_name_snapshot,
        quantity: Number(row.quantity),
        stockDeductionPerMeal:
          row.stock_deduction_per_meal_snapshot == null
            ? null
            : Number(row.stock_deduction_per_meal_snapshot),
      })),
    )
  }
  const set = new Set(ids)
  return readJSON<ProductQuantity[]>(KEY, []).filter((row) => set.has(row.businessRecordId))
}

export function saveLocalBusinessProductQuantities(
  businessRecordId: string,
  storeId: string,
  businessDate: string,
  counts: Record<string, string>,
  products: Array<{
    id: string
    code: string
    name: string
    unit: string
    stockDeductionPerMeal?: number | null
  }>,
): void {
  const previous = readJSON<ProductQuantity[]>(KEY, []).filter(
    (row) => row.businessRecordId !== businessRecordId,
  )
  const rows = Object.entries(counts)
    .filter(([, value]) => Number(value) > 0)
    .map(([productId, value]) => {
      const product = products.find((item) => item.id === productId)
      return {
        businessRecordId,
        storeId,
        businessDate,
        productId,
        productCode: product?.code ?? productId,
        productName: product?.name ?? productId,
        unit: product?.unit ?? "",
        quantity: Number(value),
        stockDeductionPerMeal: product?.stockDeductionPerMeal ?? null,
      }
    })
  writeJSON(KEY, [...previous, ...rows])
}

export function deleteLocalBusinessProductQuantities(businessRecordId: string): void {
  writeJSON(
    KEY,
    readJSON<ProductQuantity[]>(KEY, []).filter((row) => row.businessRecordId !== businessRecordId),
  )
}
