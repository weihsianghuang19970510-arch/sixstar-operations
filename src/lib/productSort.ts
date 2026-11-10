const productCodeCollator = new Intl.Collator("zh-TW", { numeric: true, sensitivity: "base" })

export function compareProductCodes(
  a: { code: string; name: string },
  b: { code: string; name: string },
): number {
  return (
    productCodeCollator.compare(a.code.trim(), b.code.trim()) ||
    a.name.localeCompare(b.name, "zh-TW")
  )
}
