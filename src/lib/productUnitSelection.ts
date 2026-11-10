export type CostUnitChoice = { id: string; name: string; code: string; is_active?: boolean }

// The visible unit is authoritative. A previously loaded ID may belong to the old unit.
export function selectCostUnitId(
  product: { unit: string; costUnitId?: string },
  units: CostUnitChoice[],
): string | null {
  const selected = units.find(
    (unit) =>
      unit.is_active !== false && (unit.name === product.unit || unit.code === product.unit),
  )
  return selected?.id ?? null
}

export function calculatePackagingFactors(input: {
  unitsPerBox: number
  unitsPerPack: number
  unitsPerServing: number
  baseIsBox: boolean
  baseIsPack: boolean
}): { boxFactor: number; packFactor: number } {
  const { unitsPerBox, unitsPerPack, unitsPerServing, baseIsBox, baseIsPack } = input
  const packFactor = baseIsBox
    ? unitsPerBox > 0
      ? 1 / unitsPerBox
      : 0
    : baseIsPack
      ? 1
      : unitsPerServing > 0
        ? unitsPerPack / unitsPerServing
        : unitsPerPack
  const boxFactor = baseIsBox
    ? 1
    : baseIsPack
      ? unitsPerBox
      : unitsPerServing > 0
        ? (unitsPerBox * unitsPerPack) / unitsPerServing
        : unitsPerBox * unitsPerPack
  return { boxFactor, packFactor }
}
