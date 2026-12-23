// A single PostgREST response may contain only the first 1,000 rows.
// Each caller supplies a deterministic order ending in a unique key.
export async function readPages<T>(
  fetchPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[]> {
  const rows: T[] = []
  const size = 500
  for (;;) {
    const { data, error } = await fetchPage(rows.length, rows.length + size - 1)
    if (error) throw error
    if (!data?.length) break
    rows.push(...data)
    if (data.length < size) break
  }
  return rows
}
