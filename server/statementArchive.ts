// Index once before trimming the archive. Preserve every match so an
// ambiguous fiscal close can never become unique at the page boundary.
export function groupByClose<T>(rows: T[], date: (row: T) => string) {
  const index = new Map<string, T[]>()
  for (const row of rows) {
    const key = date(row)
    const group = index.get(key)
    if (group) group.push(row)
    else index.set(key, [row])
  }
  return index
}
